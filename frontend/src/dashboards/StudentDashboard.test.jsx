// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StudentDashboard } from './StudentDashboard';
import { listAll, request } from '../api/api';

vi.mock('../api/api', () => ({ listAll: vi.fn(), request: vi.fn(), unreadNotificationCount: vi.fn().mockResolvedValue(0) }));

const studentUser = { id: 10, username: 'student1', role: 'student' };

beforeEach(() => {
  vi.resetAllMocks();
  // jsdom exposes HTMLDialogElement without implementing these browser methods.
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});
afterEach(cleanup);

const repair = {
  id: 42,
  locker_id: 5,
  description: 'Synthetic broken hinge',
  status: 'open',
  created_at: '2026-11-10T10:00:00Z',
};
const resolvedRepair = {
  ...repair,
  status: 'resolved',
  feedback_until: new Date(Date.now() + 86400000).toISOString(),
};
const profile = { username: 'student1', student_code: 'SYN-001', full_name: 'Synthetic Student' };

function setup(repairs = [], send = vi.fn()) {
  listAll.mockImplementation(async (path) => path === '/repairs' ? repairs : []);
  request.mockImplementation(async (path, options) => {
    if (path === '/lockers/5') return { id: 5, locker_number: 'C1-105', location: 'Block C1' };
    if (path === '/profile') return profile;
    return send(path, options);
  });
  render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);
  return userEvent.setup();
}

describe('StudentDashboard', () => {
  it('renders empty state when student has no assignments or repairs', async () => {
    listAll.mockResolvedValue([]);
    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);

    expect(await screen.findByText('Назначений пока нет')).toBeTruthy();
    expect(screen.getByText('Для отправки заявки нужен активный шкафчик.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Мои заявки' }));
    expect(await screen.findByText('Заявок пока нет')).toBeTruthy();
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
    expect(screen.queryByRole('textbox', { name: 'Описание проблемы' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Заполнить заявку' }));
    expect(screen.getByRole('combobox', { name: 'Шкафчик' }).value).toBe('5');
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
    expect(screen.queryByRole('textbox', { name: 'Описание проблемы' })).toBeNull();
    expect(screen.getByText('По всем активным шкафчикам уже есть открытые заявки.')).toBeTruthy();
    expect(request.mock.calls.filter(([path]) => path === '/lockers/5')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Мои заявки/ }));
    expect(await screen.findByText('Сломана петля дверцы')).toBeTruthy();
  });

  it('keeps the repair dialog open and shows the server error inside it', async () => {
    const user = userEvent.setup();
    const assignment = { id: 1, locker_id: 5, started_at: '2026-11-01T10:00:00Z', ended_at: null };
    listAll.mockResolvedValueOnce([assignment]).mockResolvedValueOnce([]);
    request
      .mockResolvedValueOnce({ id: 5, locker_number: 'C1-105', location: 'Block C1, Floor 1', status: 'occupied' })
      .mockRejectedValueOnce(new Error('Locker already has an active repair request.'));

    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('C1-105');
    await user.click(screen.getByRole('button', { name: 'Заполнить заявку' }));
    await user.type(screen.getByRole('textbox', { name: 'Описание проблемы' }), 'Сломана петля дверцы');
    await user.click(screen.getByRole('button', { name: 'Отправить заявку' }));

    expect((await screen.findByRole('alert')).textContent).toContain('По этому шкафчику уже есть активная заявка.');
    expect(screen.getByRole('textbox', { name: 'Описание проблемы' }).value).toBe('Сломана петля дверцы');
  });

  it('cancels an open request only after confirmation', async () => {
    const user = setup([repair], vi.fn().mockResolvedValue({
      ...repair, status: 'cancelled', resolution: 'Cancelled by the student.',
    }));
    await user.click(screen.getByRole('button', { name: 'Мои заявки' }));
    const cancel = await screen.findByRole('button', { name: 'Отменить заявку' });
    await user.click(cancel);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Закрыть' }));
    expect(request).not.toHaveBeenCalledWith('/repairs/42/cancel', expect.anything());
    await user.click(cancel);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отменить заявку' }));
    expect(request).toHaveBeenCalledWith('/repairs/42/cancel', { method: 'POST' });
    expect(await screen.findByText('Отменена студентом.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Отменить заявку' })).toBeNull();
  });

  it('confirms a resolved repair and hides feedback on an expired one', async () => {
    const expired = { ...resolvedRepair, id: 43, feedback_until: '2000-01-01T00:00:00Z' };
    const user = setup([resolvedRepair, expired], vi.fn().mockResolvedValue({
      ...resolvedRepair, confirmed_at: new Date().toISOString(), feedback_until: null,
    }));
    await user.click(screen.getByRole('button', { name: 'Мои заявки' }));
    expect(await screen.findByText(/Ответьте до/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Исправлено' }));
    expect(request).toHaveBeenCalledWith('/repairs/42/feedback', { method: 'POST', body: { fixed: true } });
    expect(await screen.findByText('Вы подтвердили ремонт')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Исправлено' })).toBeNull();
  });

  it('shows the time left to confirm a repair in hours when under a day', async () => {
    const soon = { ...resolvedRepair, feedback_until: new Date(Date.now() + 5 * 3600000).toISOString() };
    const user = setup([soon]);
    await user.click(screen.getByRole('button', { name: 'Мои заявки' }));
    expect(await screen.findByText(/Осталось 5 ч\./)).toBeTruthy();
  });

  it('requires a comment before reopening a repair and shows the saved comment', async () => {
    const comment = 'The door still jams';
    const user = setup([resolvedRepair], vi.fn().mockResolvedValue({
      ...repair, status: 'assigned', reopen_comment: comment,
    }));
    await user.click(screen.getByRole('button', { name: 'Мои заявки' }));
    await user.click(await screen.findByRole('button', { name: 'Проблема осталась' }));
    const dialog = within(screen.getByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'Отправить' });
    expect(submit.disabled).toBe(true);
    const textarea = dialog.getByRole('textbox', { name: 'Что осталось неисправным?' });
    await user.type(textarea, '   ab ');
    expect(submit.disabled).toBe(true);
    await user.clear(textarea);
    await user.type(textarea, comment);
    await user.click(submit);
    expect(request).toHaveBeenCalledWith('/repairs/42/feedback', {
      method: 'POST', body: { fixed: false, comment },
    });
    expect(await screen.findByText(comment)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Проблема осталась' })).toBeNull();
  });

  it('loads the read-only profile, sends a correction and explains a 429 response', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(Object.assign(new Error('Too Many Requests'), { status: 429 }));
    const user = setup([], send);
    await user.click(screen.getByRole('button', { name: 'Профиль' }));
    expect(await screen.findByText(profile.full_name)).toBeTruthy();
    expect(screen.getByText(profile.student_code)).toBeTruthy();
    expect(screen.getByText(profile.username)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();

    async function correct(message) {
      await user.click(screen.getByRole('button', { name: 'Запросить исправление данных' }));
      const dialog = within(screen.getByRole('dialog'));
      await user.type(dialog.getByRole('textbox', { name: 'Что нужно исправить?' }), message);
      await user.click(dialog.getByRole('button', { name: 'Отправить' }));
      return dialog;
    }
    await correct('Please  correct my name');
    expect(send).toHaveBeenCalledWith('/profile/correction', {
      method: 'POST', body: { message: 'Please correct my name' },
    });
    expect(await screen.findByText('Запрос отправлен администраторам.')).toBeTruthy();
    const dialog = await correct('Please correct it again');
    expect((await dialog.findByRole('alert')).textContent).toMatch(/через 10 минут/);
    expect(dialog.getByRole('textbox').value).toBe('Please correct it again');
  });

  it('shows a profile loading error with a retry, and the static guide independently', async () => {
    const user = setup();
    request.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(profile);
    await user.click(screen.getByRole('button', { name: 'Профиль' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Offline');
    await user.click(screen.getByRole('button', { name: 'Обновить' }));
    expect(await screen.findByText(profile.full_name)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Памятка' }));
    expect(screen.getByRole('heading', { name: 'Потеряли ключ?' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Забыли PIN?' })).toBeTruthy();
  });

  it('opens the repair form for the scanned locker and refuses someone else\'s locker', async () => {
    const user = userEvent.setup();
    const assignment = { id: 1, locker_id: 5, started_at: '2026-11-01T10:00:00Z', ended_at: null };
    listAll.mockImplementation(async (path) => path === '/assignments' || path.startsWith('/assignments') ? [assignment] : []);
    request.mockImplementation(async (path) => (path === '/lockers/5' ? { id: 5, locker_number: 'C1-105', location: 'Block C1', status: 'occupied' } : {}));
    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('C1-105');

    await user.click(screen.getByRole('button', { name: 'Сканировать QR-код' }));
    await user.type(screen.getByPlaceholderText('C1-101'), 'Z9-999');
    await user.click(screen.getByRole('button', { name: 'Найти' }));
    expect(await screen.findByText('Шкафчик «Z9-999» не закреплён за вами')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Сканировать QR-код' }));
    await user.type(screen.getByPlaceholderText('C1-101'), 'c1-105');
    await user.click(screen.getByRole('button', { name: 'Найти' }));
    const form = await screen.findByRole('dialog', { name: 'Сообщить о неисправности' });
    expect(within(form).getByRole('combobox').value).toBe('5');
  });

  it('shows until when the locker is assigned', async () => {
    const assignment = { id: 1, locker_id: 5, started_at: '2026-11-01T10:00:00Z', ended_at: null, due_date: '2027-06-30' };
    listAll.mockImplementation(async (path) => (path.startsWith('/assignments') ? [assignment] : []));
    request.mockImplementation(async (path) => (path === '/lockers/5' ? { id: 5, locker_number: 'C1-105', location: 'Block C1', status: 'occupied' } : {}));
    render(<StudentDashboard user={studentUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('C1-105');
    expect(screen.getByText('Срок до')).toBeTruthy();
    expect(screen.getByText(/30 июн\. 2027/)).toBeTruthy();
  });

  it('asks to confirm a finished repair right on the home screen', async () => {
    const user = setup([resolvedRepair], vi.fn().mockResolvedValue({
      ...resolvedRepair, confirmed_at: new Date().toISOString(), feedback_until: null,
    }));
    const panel = await screen.findByRole('region', { name: 'Требует внимания' });
    expect(within(panel).getByText(/выполнен: подтвердите результат/)).toBeTruthy();
    expect(within(panel).getByText(/Осталось/)).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Исправлено' }));
    expect(request).toHaveBeenCalledWith('/repairs/42/feedback', { method: 'POST', body: { fixed: true } });
    expect(await screen.findByText('Срочных дел нет. Всё в порядке.')).toBeTruthy();
  });
});
