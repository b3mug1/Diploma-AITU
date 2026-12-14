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
});
