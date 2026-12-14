// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudentDashboard } from './StudentDashboard';
import { listAll, request } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));

const studentUser = { id: 10, username: 'student1', role: 'student' };

beforeEach(() => { vi.resetAllMocks(); });
afterEach(cleanup);

describe('StudentDashboard', () => {
  it('renders empty state when student has no assignments or repairs', async () => {
    listAll.mockResolvedValue([]);
    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('Назначений пока нет')).toBeTruthy();
    expect(screen.getByText('Для отправки заявки нужен активный шкафчик.')).toBeTruthy();
  });

  it('shows active assignments, submits a repair request, and displays requests tab', async () => {
    const user = userEvent.setup();
    const assignment = { id: 1, locker_id: 5, started_at: '2026-11-01T10:00:00Z', ended_at: null };
    const locker = { id: 5, locker_number: 'C1-105', location: 'Block C1, Floor 1', status: 'occupied' };
    const createdRepair = {
      id: 42,
      locker_id: 5,
      description: 'Сломана петля дверцы',
      status: 'open',
      resolution: null,
      created_at: '2026-11-10T10:00:00Z',
    };

    listAll
      .mockResolvedValueOnce([assignment])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([assignment])
      .mockResolvedValueOnce([createdRepair]);
    request
      .mockResolvedValueOnce(locker)
      .mockResolvedValueOnce(createdRepair);

    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('C1-105')).toBeTruthy();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Шкафчик' }), '5');
    await user.type(screen.getByRole('textbox', { name: 'Описание проблемы' }), 'Сломана петля дверцы');
    await user.click(screen.getByRole('button', { name: 'Отправить заявку' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/repairs', {
        method: 'POST',
        body: { locker_id: 5, description: 'Сломана петля дверцы' },
      }),
    );
    expect(await screen.findByText('Заявка отправлена.')).toBeTruthy();
    expect(screen.getByText('По всем активным шкафчикам уже есть открытые заявки.')).toBeTruthy();
    expect(request.mock.calls.filter(([path]) => path === '/lockers/5')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Мои заявки/ }));
    expect(await screen.findByText('Сломана петля дверцы')).toBeTruthy();
  });
});
