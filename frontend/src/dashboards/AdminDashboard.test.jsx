// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminDashboard } from './AdminDashboard';
import { importCsv, listAll, request } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), importCsv: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));

const adminUser = { id: 1, username: 'admin', role: 'admin' };

function mockInitialLists({
  lockers = [{ id: 1, locker_number: 'A-01', location: 'Floor 1', status: 'available' }],
  students = [{ id: 2, student_code: 'SYN-01', full_name: 'Student One' }],
  assignments = [],
  repairs = [],
  users = [adminUser],
} = {}) {
  listAll
    .mockResolvedValueOnce(lockers)
    .mockResolvedValueOnce(students)
    .mockResolvedValueOnce(assignments)
    .mockResolvedValueOnce(repairs)
    .mockResolvedValueOnce(users);
}

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe('AdminDashboard', () => {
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
        body: { full_name: 'Student Two', student_code: 'SYN-02' },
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

    expect(await screen.findByText('Identifier already exists in registry.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    const row = screen.getByText('Identifier already exists in registry.').closest('tr');
    expect(row.textContent).toContain('3');
    expect(row.textContent).toContain('student_code');
    expect(screen.queryByText(/Импортировано записей/)).toBeNull();
  });
});
