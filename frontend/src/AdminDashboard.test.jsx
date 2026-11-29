// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminDashboard } from './AdminDashboard';
import { listAll, request } from './api';

vi.mock('./api', () => ({ listAll: vi.fn(), request: vi.fn() }));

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
});
