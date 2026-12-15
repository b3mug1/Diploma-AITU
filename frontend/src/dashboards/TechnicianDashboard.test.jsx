// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TechnicianDashboard } from './TechnicianDashboard';
import { listAll, request } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));

const techUser = { id: 20, username: 'tech1', role: 'technician' };

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe('TechnicianDashboard', () => {
  it('renders empty queue state when no repairs are assigned', async () => {
    listAll.mockResolvedValue([]);
    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('Очередь пуста')).toBeTruthy();
  });

  it('starts work on assigned repair and submits resolution for in-progress repair', async () => {
    const user = userEvent.setup();
    const assignedRepair = {
      id: 11,
      locker_id: 3,
      description: 'Не закрывается замок',
      status: 'assigned',
      resolution: null,
      created_at: '2026-11-10T10:00:00Z',
      updated_at: '2026-11-10T10:00:00Z',
    };
    const inProgressRepair = { ...assignedRepair, status: 'in_progress' };
    const resolvedRepair = { ...inProgressRepair, status: 'resolved', resolution: 'Заменён замок' };
    const locker = { id: 3, locker_number: 'A-12', location: 'Block A', status: 'maintenance' };

    listAll
      .mockResolvedValueOnce([assignedRepair])
      .mockResolvedValueOnce([inProgressRepair])
      .mockResolvedValueOnce([resolvedRepair]);
    request
      .mockResolvedValueOnce(locker)
      .mockResolvedValueOnce(inProgressRepair)
      .mockResolvedValueOnce(resolvedRepair);

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('A-12')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Начать работу' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/repairs/11/status', {
        method: 'PATCH',
        body: { status: 'in_progress' },
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Завершить ремонт' }));
    await user.type(screen.getByRole('textbox', { name: 'Что было сделано?' }), 'Заменён замок');
    await user.click(screen.getByRole('button', { name: 'Сохранить результат' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/repairs/11/status', {
        method: 'PATCH',
        body: { status: 'resolved', resolution: 'Заменён замок' },
      }),
    );
    expect(await screen.findByText('Заменён замок')).toBeTruthy();
    expect(request.mock.calls.filter(([path]) => path === '/lockers/3')).toHaveLength(1);
  });

  it('filters the queue by status and searches by locker number or text', async () => {
    const user = userEvent.setup();
    const base = { created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z', resolution: null };
    const repairs = [
      { ...base, id: 1, locker_id: 1, description: 'Сломана дверца', status: 'assigned' },
      { ...base, id: 2, locker_id: 2, description: 'Не закрывается замок', status: 'in_progress' },
      { ...base, id: 3, locker_id: 3, description: 'Проверка', status: 'resolved', resolution: 'Заменён замок' },
    ];
    const lockers = {
      1: { id: 1, locker_number: 'A-01', location: 'Block A', block: 'C1', floor: 1 },
      2: { id: 2, locker_number: 'A-02', location: 'Block A', block: 'C1', floor: 1 },
      3: { id: 3, locker_number: 'A-03', location: 'Block B', block: 'C2', floor: 2 },
    };
    listAll.mockResolvedValueOnce(repairs);
    request.mockImplementation(async (path) => lockers[Number(path.split('/').pop())]);

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    expect(await screen.findByText('A-01')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'В работе' }));
    expect(screen.getByText('A-02')).toBeTruthy();
    expect(screen.queryByText('A-01')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Решены' }));
    expect(screen.getByText('A-03')).toBeTruthy();
    expect(screen.queryByText('A-02')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Все' }));
    const search = screen.getByRole('searchbox', { name: 'Поиск по очереди' });
    await user.type(search, 'A-02');
    expect(screen.getByText('A-02')).toBeTruthy();
    expect(screen.queryByText('A-01')).toBeNull();

    await user.clear(search);
    await user.type(search, 'дверца');
    expect(screen.getByText('A-01')).toBeTruthy();
    expect(screen.queryByText('A-03')).toBeNull();

    await user.clear(search);
    await user.type(search, 'Заменён замок');
    expect(screen.getByText('A-03')).toBeTruthy();
    expect(screen.queryByText('A-01')).toBeNull();
  });

  it('groups the queue by locker location and shows the reopening comment', async () => {
    const base = { created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z', resolution: null, status: 'assigned', reopen_comment: null };
    listAll.mockResolvedValueOnce([
      { ...base, id: 1, locker_id: 1, description: 'Замок', reopen_comment: 'Проблема осталась: замок не закрывается' },
      { ...base, id: 2, locker_id: 2, description: 'Петля' },
    ]);
    request.mockImplementation(async (path) => (
      path.endsWith('/1')
        ? { id: 1, locker_number: 'A-01', location: 'Block A', block: 'C1', floor: 1 }
        : { id: 2, locker_number: 'B-02', location: null, block: 'C2', floor: 2 }
    ));

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    expect(await screen.findByText('A-01')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Корпус C1/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Корпус C2/ })).toBeTruthy();
    expect(screen.getByText('Студент вернул заявку: проблема осталась')).toBeTruthy();
    expect(screen.getByText('Проблема осталась: замок не закрывается')).toBeTruthy();
  });

  it('explains an empty result when filters match nothing', async () => {
    const user = userEvent.setup();
    listAll.mockResolvedValueOnce([{ id: 1, locker_id: 1, description: 'Замок', status: 'assigned', resolution: null, created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z' }]);
    request.mockResolvedValue({ id: 1, locker_number: 'A-01', location: 'Block A' });

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.type(screen.getByRole('searchbox', { name: 'Поиск по очереди' }), 'нет такой заявки');
    expect(screen.getByText('Заявок не найдено')).toBeTruthy();
    expect(screen.getByText('Измените фильтр или поисковый запрос.')).toBeTruthy();
  });
});
