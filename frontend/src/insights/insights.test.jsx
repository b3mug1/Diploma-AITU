// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotificationsPanel } from './NotificationsPanel';
import { AuditPanel } from './AuditPanel';
import { ReportsPanel } from './ReportsPanel';
import { DashboardShell } from '../layout/DashboardShell';
import { listAll, request, unreadNotificationCount } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));
const notification = { id: 7, title: 'Locker assigned', message: 'Locker A-1 is assigned to you.', created_at: '2026-11-08T10:00:00Z', read_at: null };
const report = { generated_at: '2026-11-08T10:00:00Z', lockers_total: 4, students_total: 3, assignments_active: 1, assignments_total: 2, occupancy_rate_percent: 25, lockers_by_status: [{ status: 'occupied', count: 1 }] };

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe('notifications', () => {
  it('shows loading, then the current account notifications', async () => {
    let resolve;
    listAll.mockReturnValue(new Promise(done => { resolve = done; }));
    render(<NotificationsPanel />);
    expect(screen.getByRole('status').textContent).toContain('Загружаем');
    await waitFor(() => expect(listAll).toHaveBeenCalledWith('/notifications?unread_only=false'));
    resolve([notification]);
    expect(await screen.findByText(notification.message)).toBeTruthy();
    expect(screen.getByText('Новое')).toBeTruthy();
  });

  it('filters unread notifications and removes a notification only after a successful read', async () => {
    const user = userEvent.setup();
    listAll.mockResolvedValue([notification]);
    request.mockResolvedValue({ ...notification, read_at: '2026-11-09T10:00:00Z' });
    render(<NotificationsPanel />);
    await screen.findByText('Шкафчик назначен');
    await user.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(listAll).toHaveBeenLastCalledWith('/notifications?unread_only=true'));
    await user.click(await screen.findByRole('button', { name: 'Отметить прочитанным' }));
    expect(request).toHaveBeenCalledWith('/notifications/7/read', { method: 'POST' });
    expect(await screen.findByText('Непрочитанных уведомлений нет')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('отмечено');
  });

  it('announces a successful read so the navigation badge can refresh', async () => {
    listAll.mockResolvedValue([notification]);
    request.mockResolvedValue({ ...notification, read_at: '2026-11-09T10:00:00Z' });
    const listener = vi.fn();
    window.addEventListener('notifications-changed', listener);
    try {
      render(<NotificationsPanel />);
      await userEvent.click(await screen.findByRole('button', { name: 'Отметить прочитанным' }));
      await waitFor(() => expect(listener).toHaveBeenCalledOnce());
    } finally {
      window.removeEventListener('notifications-changed', listener);
    }
  });

  it('keeps a notification unread when marking it fails', async () => {    listAll.mockResolvedValue([notification]);
    request.mockRejectedValue(new Error('Write failed'));
    render(<NotificationsPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Отметить прочитанным' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Write failed');
    expect(screen.getByText('Новое')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Отметить прочитанным' }).disabled).toBe(false);
  });

  it('shows read status and does not offer a second read action', async () => {
    listAll.mockResolvedValue([{ ...notification, read_at: '2026-11-09T10:00:00Z' }]);
    render(<NotificationsPanel />);
    expect(await screen.findByText('Прочитано')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Отметить прочитанным' })).toBeNull();
  });

  it('retries a failed load and shows an empty state', async () => {
    listAll.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([]);
    render(<NotificationsPanel />);
    expect((await screen.findByRole('alert')).textContent).toContain('Offline');
    await userEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByText('Уведомлений пока нет')).toBeTruthy();
  });
});

describe('audit', () => {
  it('shows loading and a retryable permission error without stale rows', async () => {
    listAll.mockRejectedValue(new Error('Administrator access required'));
    render(<AuditPanel />);
    expect(screen.getByRole('status').textContent).toContain('Загружаем');
    expect((await screen.findByRole('alert')).textContent).toContain('Administrator access required');
    expect(screen.queryByRole('table')).toBeNull();
    listAll.mockResolvedValue([]);
    await userEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByText('Событий не найдено')).toBeTruthy();
  });
  it('renders audit fields and applies exact server filters', async () => {
    const user = userEvent.setup();
    listAll.mockResolvedValue([{ id: 1, actor_id: 2, actor_username: 'admin', action: 'locker.created', entity_type: 'locker', entity_id: 6, occurred_at: '2026-11-08T10:00:00Z' }]);
    render(<AuditPanel />);
    expect(await screen.findByText('locker.created')).toBeTruthy();
    expect(screen.getByText('#6')).toBeTruthy();
    await user.type(screen.getByLabelText('Действие (точное совпадение)'), 'assignment.created');
    await user.type(screen.getByLabelText('ID пользователя'), '2');
    await user.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(listAll).toHaveBeenLastCalledWith('/admin/audit-events?action=assignment.created&actor_id=2'));
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(listAll).toHaveBeenLastCalledWith('/admin/audit-events?'));
    expect(screen.getByLabelText('ID пользователя').value).toBe('');
  });

  it('displays an empty state after loading', async () => {
    listAll.mockResolvedValue([]);
    render(<AuditPanel />);
    expect(await screen.findByText('Событий не найдено')).toBeTruthy();
  });

  it('renders field-level before/after changes for updated records', async () => {
    listAll.mockResolvedValue([{
      id: 2, actor_id: 1, actor_username: 'admin', action: 'locker.updated', entity_type: 'locker', entity_id: 6,
      occurred_at: '2026-11-08T10:00:00Z',
      before: { locker_number: 'A-01', location: 'Floor 1', status: 'available' },
      after: { locker_number: 'A-01', location: 'Floor 2', status: 'available' },
    }]);
    render(<AuditPanel />);
    const row = (await screen.findByText('locker.updated')).closest('tr');
    expect(within(row).getByText('location')).toBeTruthy();
    expect(within(row).getByText('Floor 1')).toBeTruthy();
    expect(within(row).getByText('Floor 2')).toBeTruthy();
    expect(within(row).getByText('→')).toBeTruthy();
    expect(within(row).queryByText('locker_number')).toBeNull();
    expect(within(row).queryByText('status')).toBeNull();
  });

  it('marks create events as new records and shows missing snapshots', async () => {
    listAll.mockResolvedValue([
      { id: 3, actor_id: 1, actor_username: 'admin', action: 'student.created', entity_type: 'student', entity_id: 9, occurred_at: '2026-11-08T10:00:00Z', before: null, after: { student_code: 'SYN-09' } },
      { id: 4, actor_id: 1, actor_username: 'admin', action: 'legacy.event', entity_type: 'locker', entity_id: 2, occurred_at: '2026-11-08T10:00:00Z', before: null, after: null },
    ]);
    render(<AuditPanel />);
    const created = (await screen.findByText('student.created')).closest('tr');
    expect(within(created).getByText('Создано')).toBeTruthy();
    expect(within(created).getByText('SYN-09')).toBeTruthy();
    const legacy = screen.getByText('legacy.event').closest('tr');
    expect(within(legacy).getByText('—')).toBeTruthy();
  });

  it('does not let an older filter response replace newer results', async () => {
    let resolveOld;
    listAll.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; })).mockResolvedValue([]);
    render(<AuditPanel />);
    await waitFor(() => expect(listAll).toHaveBeenCalled());
    await userEvent.type(screen.getByLabelText('ID пользователя'), '9');
    await userEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await screen.findByText('Событий не найдено');
    resolveOld([{ id: 1, actor_username: 'old user', action: 'old.action', entity_type: 'locker', entity_id: 1 }]);
    await waitFor(() => expect(screen.queryByText('old.action')).toBeNull());
  });
});

describe('reports', () => {
  const locations = [{ location: 'Building A', total: 4, by_status: { available: 3, occupied: 1, maintenance: 0, out_of_service: 0 } }];
  const repairsReport = {
    generated_at: '2026-11-08T10:00:00Z',
    repairs_by_status: [
      { status: 'open', count: 2 },
      { status: 'assigned', count: 0 },
      { status: 'in_progress', count: 1 },
      { status: 'resolved', count: 3 },
      { status: 'cancelled', count: 0 },
    ],
  };
  const trendsReport = {
    generated_at: '2026-11-08T10:00:00Z',
    months: [{ month: '2026-10', assignments_started: 3, assignments_ended: 0, repairs_opened: 1 }, { month: '2026-11', assignments_started: 2, assignments_ended: 1, repairs_opened: 0 }],
    repairs_resolved: 3,
    average_repair_days: 2.5,
  };
  function mockReports({ summary, locations: locationResult, repairs } = {}) {
    request.mockImplementation((path) => {
      if (path.endsWith('/summary')) return summary ?? Promise.resolve(report);
      if (path.endsWith('/locations')) return locationResult ?? Promise.resolve(locations);
      if (path.endsWith('/repairs')) return repairs ?? Promise.resolve(repairsReport);
      if (path.endsWith('/trends')) return Promise.resolve(trendsReport);
      return Promise.reject(new Error(`Unexpected report path: ${path}`));
    });
  }

  it('shows loading and handles a location report error independently', async () => {
    mockReports({ locations: Promise.reject(new Error('Locations unavailable')) });
    render(<ReportsPanel />);
    expect(screen.getAllByRole('status')).toHaveLength(4);
    expect(await screen.findByText('25%', { selector: 'dd' })).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toContain('Locations unavailable');
  });

  it('renders server summary values, location counts, and the repair report', async () => {
    mockReports();
    render(<ReportsPanel />);
    expect(await screen.findByText('25%', { selector: 'dd' })).toBeTruthy();
    expect(await screen.findByText('Building A', { selector: 'td' })).toBeTruthy();
    expect(request).toHaveBeenCalledWith('/admin/reports/summary');
    expect(request).toHaveBeenCalledWith('/admin/reports/locations');
    expect(request).toHaveBeenCalledWith('/admin/reports/repairs');
    expect(request).toHaveBeenCalledWith('/admin/reports/trends');
    expect(await screen.findByText('2,5 дн.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Динамика за 12 месяцев' })).toBeTruthy();
    expect(screen.getByText('25%', { selector: '.share-value' })).toBeTruthy();
    const locationRow = screen.getByText('Building A', { selector: 'td' }).closest('tr');
    expect(within(locationRow).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Building A', '4', '3', '1', '0', '0']);

    const repairTable = await screen.findByRole('table', { name: 'Заявки по статусам' });
    const openRow = within(repairTable).getByText('Новая').closest('tr');
    expect(within(openRow).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Новая', '2']);
    const resolvedRow = within(repairTable).getByText('Решена').closest('tr');
    expect(within(resolvedRow).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Решена', '3']);
  });

  it('keeps other reports usable if summary fails and retries only summary', async () => {
    mockReports({ summary: Promise.reject(new Error('Summary unavailable')) });
    render(<ReportsPanel />);
    expect((await screen.findByRole('alert')).textContent).toContain('Summary unavailable');
    expect(await screen.findByText('Building A', { selector: 'td' })).toBeTruthy();
    expect(await screen.findByRole('table', { name: 'Заявки по статусам' })).toBeTruthy();
    request.mockResolvedValue(report);
    await userEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByText('25%', { selector: 'dd' })).toBeTruthy();
    expect(request.mock.calls.filter(([path]) => path.endsWith('locations'))).toHaveLength(1);
    expect(request.mock.calls.filter(([path]) => path.endsWith('repairs'))).toHaveLength(1);
  });

  it('shows a repair report error with its own retry', async () => {
    mockReports({ repairs: Promise.reject(new Error('Repairs unavailable')) });
    render(<ReportsPanel />);
    expect((await screen.findByRole('alert')).textContent).toContain('Repairs unavailable');
    expect(await screen.findByText('25%', { selector: 'dd' })).toBeTruthy();
    expect(await screen.findByText('Building A', { selector: 'td' })).toBeTruthy();
    request.mockResolvedValueOnce(repairsReport);
    await userEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByRole('table', { name: 'Заявки по статусам' })).toBeTruthy();
  });

  it('shows empty states for an empty registry', async () => {
    mockReports({
      summary: Promise.resolve({ ...report, lockers_total: 0, students_total: 0, assignments_total: 0 }),
      locations: Promise.resolve([]),
      repairs: Promise.resolve({ generated_at: '2026-11-08T10:00:00Z', repairs_by_status: [] }),
    });
    render(<ReportsPanel />);
    expect(await screen.findByText('Пока нет данных для сводки')).toBeTruthy();
    expect(await screen.findByText('Расположений пока нет')).toBeTruthy();
    expect(await screen.findByText('Заявок пока нет')).toBeTruthy();
  });
});

describe('role navigation', () => {
  const shell = role => <DashboardShell user={{ id: 1, username: 'tester', role }} title="Home" navigation={[{ id: 'home', label: 'Home' }]} activeTab="home"><p>Existing dashboard</p></DashboardShell>;
  it.each(['student', 'technician'])('exposes notifications but no administrative screens to %s', async role => {
    listAll.mockResolvedValue([]);
    render(shell(role));
    expect(screen.queryByRole('button', { name: /История действий/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Отчёты/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Уведомления/ }));
    await screen.findByText('Уведомлений пока нет');
    expect(listAll.mock.calls.every(([path]) => path.startsWith('/notifications'))).toBe(true);
    expect(request).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Home/ }));
    expect(screen.getByText('Existing dashboard')).toBeTruthy();
  });

  it('loads administrative resources only when the administrator selects their screen', async () => {
    listAll.mockResolvedValue([]);
    request.mockImplementation(path => Promise.resolve(path.endsWith('summary') ? report : path.endsWith('trends') ? { months: [], repairs_resolved: 0, average_repair_days: null } : []));
    render(shell('admin'));
    expect(listAll).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /История действий/ }));
    await screen.findByText('Событий не найдено');
    await userEvent.click(screen.getByRole('button', { name: /Отчёты/ }));
    expect(await screen.findByText('25%', { selector: 'dd' })).toBeTruthy();
  });

  it('shows the unread notification count and refreshes it after a read', async () => {
    unreadNotificationCount.mockResolvedValue(2);
    render(shell('student'));
    expect(await screen.findByLabelText('2 непрочитанных уведомлений')).toBeTruthy();

    unreadNotificationCount.mockResolvedValue(0);
    fireEvent(window, new Event('notifications-changed'));
    await waitFor(() => expect(screen.queryByLabelText('2 непрочитанных уведомлений')).toBeNull());
  });
});
