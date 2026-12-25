// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminDashboard } from './AdminDashboard';
import { exportCsv, importCsv, listAll, request } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), importCsv: vi.fn(), exportCsv: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));

const adminUser = { id: 1, username: 'admin', role: 'admin' };

function mockInitialLists({
  lockers = [{ id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' }],
  students = [{ id: 2, student_code: 'SYN-01', full_name: 'Student One' }],
  assignments = [],
  repairs = [],
  users = [adminUser],
} = {}) {
  // Each call adds the next server state per list, so a test does not depend on
  // which lists the dashboard decides to reload.
  Object.entries({
    '/lockers': lockers,
    '/students': students,
    '/assignments?active_only=false': assignments,
    '/repairs': repairs,
    '/users': users,
  }).forEach(([path, rows]) => (serverStates[path] ||= []).push(rows));
  listAll.mockImplementation(async (path) => {
    const states = serverStates[path];
    return states.length > 1 ? states.shift() : states[0];
  });
}

const loadedPaths = () => listAll.mock.calls.map(([path]) => path);

let serverStates = {};
beforeEach(() => { vi.resetAllMocks(); serverStates = {}; });
afterEach(cleanup);

describe('AdminDashboard', () => {
  it.each([
    ['locker status', { repairs: [] }, async (user) => {
      await user.selectOptions(screen.getByRole('combobox', { name: 'Статус A-01' }), 'maintenance');
    }, ['/lockers']],
    ['ending an assignment', {
      assignments: [{ id: 7, student_id: 2, locker_id: 1, started_at: '2026-11-01T10:00:00Z', ended_at: null }],
    }, async (user) => {
      await user.click(screen.getByRole('button', { name: /Назначения/ }));
      await user.click(screen.getByRole('button', { name: 'Завершить' }));
    }, ['/assignments?active_only=false', '/lockers']],
  ])('reloads only the lists changed by %s', async (_name, lists, act, expected) => {
    const user = userEvent.setup();
    mockInitialLists(lists);
    request.mockResolvedValue({});

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');
    listAll.mockClear();
    await act(user);

    expect(await screen.findByText('Изменения сохранены.')).toBeTruthy();
    expect(loadedPaths().sort()).toEqual(expected);
  });

  it('filters lockers by status and searches across tabs', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 2, locker_number: 'B-02', location: 'Floor 2', status: 'occupied' },
      ],
    });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('A-01')).toBeTruthy();
    expect(screen.getByText('B-02')).toBeTruthy();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Фильтр по статусу' }), 'occupied');
    expect(screen.queryByText('A-01')).toBeNull();
    expect(screen.getByText('B-02')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Студенты/ }));
    expect(await screen.findByText('Student One')).toBeTruthy();
  });

  it('creates a new locker via modal and refreshes registry', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 3, locker_number: 'C-03', location: 'Floor 3', status: 'available' },
      ],
    });
    request.mockResolvedValueOnce({ id: 3, locker_number: 'C-03', location: 'Floor 3', status: 'available' });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.click(screen.getByRole('button', { name: '+ Добавить шкафчик' }));
    await user.type(screen.getByRole('textbox', { name: 'Номер шкафчика' }), 'C-03');
    await user.type(screen.getByRole('textbox', { name: 'Расположение' }), 'Floor 3');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/lockers', {
        method: 'POST',
        body: { locker_number: 'C-03', location: 'Floor 3' },
      }),
    );
    expect(await screen.findByText('C-03')).toBeTruthy();
  });

  it('changes locker status from the registry table', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    mockInitialLists({
      lockers: [{ id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'maintenance' }],
    });
    request.mockResolvedValueOnce({ id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'maintenance' });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус A-01' }), 'maintenance');

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/lockers/1/status', {
        method: 'PATCH',
        body: { status: 'maintenance' },
      }),
    );
  });

  it('proposes a priority allocation and confirms only the chosen students', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      students: [
        { id: 2, student_code: 'SYN-01', full_name: 'Student One', benefit_category: 'orphan', gpa: null, is_activist: false },
        { id: 3, student_code: 'SYN-02', full_name: 'Student Two', benefit_category: null, gpa: 3.9, is_activist: false },
      ],
    });
    const proposal = {
      gpa_threshold: 3.67, free_places: 2, waiting_students: 2, unplaced_students: 0,
      proposals: [
        { student_id: 2, student_code: 'SYN-01', full_name: 'Student One', priority: 1, reason: 'benefit', locker_id: 1, locker_number: 'A-01' },
        { student_id: 3, student_code: 'SYN-02', full_name: 'Student Two', priority: 2, reason: 'gpa', locker_id: 5, locker_number: 'A-05' },
      ],
    };
    request.mockImplementation(async (path) => (path.startsWith('/allocations/preview') ? proposal : []));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Назначения/ }));
    await user.click(await screen.findByRole('button', { name: /Распределить по приоритету/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Распределение шкафчиков' });
    expect(await within(dialog).findByText('1. Льготник')).toBeTruthy();
    expect(within(dialog).getByText('2. Высокий GPA')).toBeTruthy();
    expect(request).toHaveBeenCalledWith('/allocations/preview?gpa_threshold=3.67');

    await user.click(within(dialog).getByRole('checkbox', { name: 'Включить Student Two' }));
    await user.click(within(dialog).getByRole('button', { name: 'Назначить выбранных (1)' }));

    await waitFor(() => expect(request).toHaveBeenCalledWith('/allocations/confirm', {
      method: 'POST',
      body: { items: [{ student_id: 2, locker_id: 1 }] },
    }));
    expect((await screen.findByRole('status')).textContent).toContain('Назначено студентов: 1.');
  });

  it('shows the priority data of each student', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      students: [{ id: 2, student_code: 'SYN-01', full_name: 'Student One', benefit_category: 'disability', gpa: 3.5, is_activist: true }],
    });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Студенты/ }));

    expect(await screen.findByText('Инвалидность · GPA 3.50 · Активный студент')).toBeTruthy();
  });

  it('edits a student through a modal and refreshes the registry', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    mockInitialLists({ students: [{ id: 2, student_code: 'SYN-02', full_name: 'Student Two' }] });
    request.mockResolvedValueOnce({ id: 2, student_code: 'SYN-02', full_name: 'Student Two' });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Студенты/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Изменить' }));
    const name = screen.getByRole('textbox', { name: 'ФИО студента' });
    await user.clear(name);
    await user.type(name, 'Student Two');
    const code = screen.getByRole('textbox', { name: 'Код студента' });
    await user.clear(code);
    await user.type(code, 'SYN-02');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/students/2', {
        method: 'PATCH',
        body: { full_name: 'Student Two', student_code: 'SYN-02', benefit_category: null, gpa: null, is_activist: false },
      }),
    );
    expect(await screen.findByText('Student Two')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Изменения сохранены');
  });

  it('edits locker details including block, floor, and type', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      lockers: [{ id: 1, locker_number: 'A-01', location: 'Floor 1', block: 'C1', floor: 1, locker_type: 'medium_shared_key', status: 'available' }],
    });
    mockInitialLists({
      lockers: [{ id: 1, locker_number: 'A-01', location: 'Floor 2', block: 'C1', floor: 1, locker_type: 'large_single_pin', status: 'available' }],
    });
    request.mockResolvedValueOnce({ id: 1, locker_number: 'A-01', location: 'Floor 2' });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.click(screen.getByRole('button', { name: 'Изменить' }));
    const location = screen.getByRole('textbox', { name: 'Расположение' });
    await user.clear(location);
    await user.type(location, 'Floor 2');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Тип шкафчика' }), 'large_single_pin');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/lockers/1', {
        method: 'PATCH',
        body: { locker_number: 'A-01', location: 'Floor 2', block: 'C1', floor: 1, locker_type: 'large_single_pin' },
      }),
    );
  });

  it('imports students from a CSV file and reports the created count', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    mockInitialLists();
    importCsv.mockResolvedValueOnce({ created: 2 });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Студенты/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Импорт CSV' }));
    await user.upload(
      screen.getByLabelText('CSV-файл'),
      new File(['student_code,full_name\nSYN-02,Student Two\n'], 'students.csv', { type: 'text/csv' }),
    );
    await user.click(screen.getByRole('button', { name: 'Импортировать' }));

    await waitFor(() => expect(importCsv).toHaveBeenCalledWith('students', 'student_code,full_name\nSYN-02,Student Two\n'));
    expect(await screen.findByText(/Импортировано записей: 2/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows row-level CSV import errors and keeps the dialog open', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    importCsv.mockRejectedValueOnce(Object.assign(new Error('Import rejected; no rows saved.'), {
      detail: { message: 'Import rejected; no rows saved.', errors: [{ row: 3, field: 'student_code', message: 'Identifier already exists in registry.' }] },
    }));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Студенты/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Импорт CSV' }));
    await user.upload(
      screen.getByLabelText('CSV-файл'),
      new File(['student_code,full_name\nSYN-01,Student One\n'], 'students.csv', { type: 'text/csv' }),
    );
    await user.click(screen.getByRole('button', { name: 'Импортировать' }));

    expect(await screen.findByText('Такой номер или код уже есть в реестре.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    const row = screen.getByText('Такой номер или код уже есть в реестре.').closest('tr');
    expect(row.textContent).toContain('3');
    expect(row.textContent).toContain('student_code');
    expect(screen.queryByText(/Импортировано записей/)).toBeNull();
  });

  it('transfers an active assignment to an available locker after confirmation', async () => {
    const user = userEvent.setup();
    const students = [{ id: 2, student_code: 'SYN-01', full_name: 'Student One' }];
    const activeAssignment = { id: 10, student_id: 2, locker_id: 1, started_at: '2026-01-01T08:00:00Z', ended_at: null };
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'occupied' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'available' },
      ],
      students,
      assignments: [activeAssignment],
    });
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'occupied' },
      ],
      students,
      assignments: [
        { ...activeAssignment, ended_at: '2026-01-02T09:00:00Z' },
        { id: 11, student_id: 2, locker_id: 2, started_at: '2026-01-02T09:00:00Z', ended_at: null },
      ],
    });
    request.mockResolvedValueOnce({ id: 11, student_id: 2, locker_id: 2, started_at: '2026-01-02T09:00:00Z', ended_at: null });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Назначения/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Передать' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('A-01');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Новый свободный шкафчик' }), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить перенос' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/assignments/10/transfer', {
        method: 'POST',
        body: { target_locker_id: 2 },
      }),
    );
    expect(await screen.findByText(/Назначение перенесено/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cancels the transfer confirmation without changing data', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'occupied' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'available' },
      ],
      assignments: [{ id: 10, student_id: 2, locker_id: 1, started_at: '2026-01-01T08:00:00Z', ended_at: null }],
    });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Назначения/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Передать' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('shows a transfer conflict error and keeps the confirmation open', async () => {
    const user = userEvent.setup();
    const lockers = [
      { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'occupied' },
      { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'available' },
    ];
    const assignments = [{ id: 10, student_id: 2, locker_id: 1, started_at: '2026-01-01T08:00:00Z', ended_at: null }];
    mockInitialLists({ lockers, assignments });
    mockInitialLists({ lockers: [lockers[0], { ...lockers[1], status: 'occupied' }], assignments });
    request.mockRejectedValueOnce(Object.assign(new Error('Target locker is not available.'), { status: 409 }));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Назначения/ }));
    await screen.findByText('Student One');

    await user.click(screen.getByRole('button', { name: 'Передать' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Новый свободный шкафчик' }), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить перенос' }));

    expect(await within(dialog).findByText('Новый шкафчик недоступен для назначения.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(/Назначение перенесено/)).toBeNull();
  });

  it('terminates the selected assignments in one bulk request', async () => {
    const user = userEvent.setup();
    const assignments = [
      { id: 10, student_id: 2, locker_id: 1, started_at: '2026-01-01T08:00:00Z', ended_at: null },
      { id: 11, student_id: 2, locker_id: 2, started_at: '2026-01-01T08:00:00Z', ended_at: null },
    ];
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'occupied' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'available' },
      ],
      assignments,
    });
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'available' },
      ],
      assignments: assignments.map((item) => ({ ...item, ended_at: '2026-01-02T09:00:00Z' })),
    });
    request.mockResolvedValueOnce(assignments.map((item) => ({ ...item, ended_at: '2026-01-02T09:00:00Z' })));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: /Назначения/ }));
    await screen.findAllByText('Student One');

    await user.click(screen.getByRole('checkbox', { name: 'Выбрать назначение #10' }));
    await user.click(screen.getByRole('checkbox', { name: 'Выбрать назначение #11' }));
    await user.click(screen.getByRole('button', { name: 'Завершить выбранные (2)' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Будут завершены выбранные назначения: 2');
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить завершение' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/assignments/end-bulk', {
        method: 'POST',
        body: { assignment_ids: [10, 11] },
      }),
    );
    expect(await screen.findByText(/Завершено назначений: 2/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('exports lockers, students, and assignments as CSV from their tabs', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    exportCsv.mockResolvedValue('export.csv');

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    expect(exportCsv).toHaveBeenLastCalledWith('/lockers/export');
    expect(await screen.findByText('Файл экспорта сохранён.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Студенты/ }));
    await screen.findByText('Student One');
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    expect(exportCsv).toHaveBeenLastCalledWith('/students/export');

    await user.click(screen.getByRole('button', { name: /Назначения/ }));
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    expect(exportCsv).toHaveBeenLastCalledWith('/assignments/export?active_only=false');
  });

  it('shows an export error in the dashboard feedback', async () => {
    const user = userEvent.setup();
    mockInitialLists();
    exportCsv.mockRejectedValueOnce(new Error('Export failed'));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Export failed');
  });

  it('assigns an available locker from the map with a student search', async () => {
    const user = userEvent.setup();
    const students = [
      { id: 2, student_code: 'SYN-01', full_name: 'Student One' },
      { id: 3, student_code: 'SYN-02', full_name: 'Student Two' },
    ];
    mockInitialLists({ students });
    mockInitialLists({
      lockers: [{ id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'occupied' }],
      students,
      assignments: [{ id: 9, student_id: 3, locker_id: 1, started_at: '2026-01-02T09:00:00Z', ended_at: null }],
    });
    request.mockResolvedValueOnce({ id: 9, student_id: 3, locker_id: 1, started_at: '2026-01-02T09:00:00Z', ended_at: null });

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.click(screen.getByRole('button', { name: 'Карта' }));
    await user.click(screen.getByRole('button', { name: 'Шкафчик A-01' }));
    await user.click(screen.getByRole('button', { name: 'Назначить' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('A-01');
    await user.type(within(dialog).getByRole('searchbox', { name: 'Поиск студента' }), 'SYN-02');
    expect(within(dialog).queryByRole('option', { name: /Student One/ })).toBeNull();
    expect(within(dialog).getByRole('option', { name: /Student Two/ })).toBeTruthy();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Студент' }), '3');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/assignments', {
        method: 'POST',
        body: { student_id: 3, locker_id: 1 },
      }),
    );
  });

  it('clears a stale error when opening repair and password dialogs', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      repairs: [{ id: 5, locker_id: 1, description: 'Не закрывается замок', reporter_id: 1, technician_id: null, status: 'open', created_at: '2026-01-01T08:00:00Z', updated_at: '2026-01-01T08:00:00Z' }],
      users: [adminUser, { id: 20, username: 'tech1', role: 'technician', is_active: true }],
    });
    request.mockRejectedValueOnce(new Error('Status failed'));

    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус A-01' }), 'maintenance');
    expect((await screen.findByRole('alert')).textContent).toContain('Status failed');

    await user.click(screen.getByRole('button', { name: /Ремонт/ }));
    await user.click(await screen.findByRole('button', { name: 'Назначить' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: /Учётные записи/ }));
    await user.click(await screen.findByRole('button', { name: 'Сбросить пароль' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts work that needs the admin at the top of the first screen', async () => {
    const user = userEvent.setup();
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'maintenance' },
      ],
      assignments: [{ id: 7, student_id: 2, locker_id: 1, started_at: '2026-01-01T10:00:00Z', ended_at: null, due_date: '2026-01-31' }],
      repairs: [
        { id: 3, locker_id: 2, reporter_id: 1, description: 'Old', status: 'resolved', created_at: '2026-11-01T10:00:00Z' },
        { id: 4, locker_id: 2, reporter_id: 1, description: 'New one', status: 'open', created_at: '2026-11-02T10:00:00Z' },
      ],
    });
    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    const panel = await screen.findByRole('region', { name: 'Требует внимания' });
    expect(within(panel).getByText('Заявки без техника')).toBeTruthy();
    expect(within(panel).getByText('Просроченные назначения')).toBeTruthy();
    expect(within(panel).getByText('Шкафчики на ремонте')).toBeTruthy();
    expect(within(panel).queryByText('Студенты вернули заявки')).toBeNull();

    await user.click(within(panel).getByRole('button', { name: 'Назначить' }));
    expect(window.location.pathname).toBe('/repairs');
    const rows = await screen.findAllByRole('row');
    expect(within(rows[1]).getByText('#4')).toBeTruthy();
  });

  it('brings the filtered registry into view from the attention panel', async () => {
    const user = userEvent.setup();
    const scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this.className); };
    onTestFinished(() => { delete Element.prototype.scrollIntoView; });
    mockInitialLists({
      lockers: [
        { id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' },
        { id: 2, locker_number: 'A-02', location: 'Floor 1', status: 'maintenance' },
      ],
    });
    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    const panel = await screen.findByRole('region', { name: 'Требует внимания' });
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'A-01');
    expect(scrolled).toEqual([]);

    await user.click(within(panel).getByRole('button', { name: 'Показать' }));
    // A leftover search must not hide the lockers the panel has just counted.
    expect(screen.getByText('A-02')).toBeTruthy();
    expect(screen.queryByText('A-01')).toBeNull();
    expect(scrolled).toEqual(['registry']);

    await user.click(within(panel).getByRole('button', { name: 'Показать' }));
    expect(scrolled).toEqual(['registry', 'registry']);
  });

  it('says all is well when nothing needs the admin', async () => {
    mockInitialLists();
    render(<AdminDashboard user={adminUser} onLogout={vi.fn()} loggingOut={false} />);
    expect(await screen.findByText('Срочных дел нет. Всё в порядке.')).toBeTruthy();
  });
});
