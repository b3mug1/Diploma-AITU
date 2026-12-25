// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TechnicianDashboard, adminContactHref, studentReaction } from './TechnicianDashboard';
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
    expect(screen.getByRole('heading', { name: /C1 · 1 этаж/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /C2 · 2 этаж/ })).toBeTruthy();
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

  it('fills the result with a quick template in one tap and still lets it be edited', async () => {
    const user = userEvent.setup();
    const repair = { id: 5, locker_id: 1, description: 'Дверца', status: 'in_progress', resolution: null, created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z' };
    listAll.mockResolvedValue([repair]);
    request.mockImplementation(async (path) => (path.startsWith('/lockers/') ? { id: 1, locker_number: 'A-01', location: 'Block A' } : { ...repair, status: 'resolved' }));

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    await user.click(await screen.findByRole('button', { name: 'Завершить ремонт' }));
    const result = screen.getByRole('textbox', { name: 'Что было сделано?' });

    await user.click(screen.getByRole('button', { name: 'Отрегулирована петля' }));
    expect(result.value).toBe('Отрегулирована петля');
    await user.click(screen.getByRole('button', { name: 'Проблему не обнаружил' }));
    expect(result.value).toBe('Проблему не обнаружил');
    await user.click(screen.getByRole('button', { name: 'Заменён замок' }));
    await user.type(result, ' и смазан');
    await user.click(screen.getByRole('button', { name: 'Сохранить результат' }));

    await waitFor(() => expect(request).toHaveBeenCalledWith('/repairs/5/status', { method: 'PATCH', body: { status: 'resolved', resolution: 'Заменён замок и смазан' } }));
  });

  it('shows the admin contact button only when a channel is configured', async () => {
    const repair = { id: 7, locker_id: 1, description: 'Замок', status: 'assigned', resolution: null, created_at: '2026-11-10T10:00:00Z', updated_at: '2026-11-10T10:00:00Z' };
    listAll.mockResolvedValue([repair]);
    request.mockResolvedValue({ id: 1, locker_number: 'A-01', location: 'Block A' });

    const first = render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    await screen.findByText('A-01');
    expect(screen.queryByRole('link', { name: /Позвонить или написать админу/ })).toBeNull();
    first.unmount();

    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} adminContact="+7 (700) 000-00-00" />);
    const link = await screen.findByRole('link', { name: /Позвонить или написать админу/ });
    expect(link.getAttribute('href')).toBe('tel:+77000000000');
  });

  it('builds tel and mailto links and ignores anything else', () => {
    expect(adminContactHref('+7 700 000 00 00')).toBe('tel:+77000000000');
    expect(adminContactHref('admin@example.test', 'Заявка #7')).toBe(`mailto:admin@example.test?subject=${encodeURIComponent('Заявка #7')}`);
    expect(adminContactHref('javascript:alert(1)')).toBeNull();
    expect(adminContactHref('')).toBeNull();
    expect(adminContactHref(undefined)).toBeNull();
  });

  it('classifies how the student reacted', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const resolved = { status: 'resolved', confirmed_at: null, feedback_until: null };
    expect(studentReaction({ ...resolved, confirmed_at: '2026-12-09T10:00:00Z' }, now)).toBe('confirmed');
    expect(studentReaction({ ...resolved, feedback_until: '2026-12-11T10:00:00Z' }, now)).toBe('waiting');
    expect(studentReaction({ ...resolved, feedback_until: '2026-12-01T10:00:00Z' }, now)).toBe('silent');
    expect(studentReaction({ status: 'assigned', reopen_comment: 'Не закрывается' }, now)).toBe('returned');
  });

  describe('«Выполнено» tab', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-10T12:00:00Z')); });
    afterEach(() => { vi.useRealTimers(); });

    const done = (id, extra) => ({ id, locker_id: id, description: `Проблема ${id}`, status: 'resolved', resolution: `Итог ${id}`, created_at: '2026-11-01T10:00:00Z', updated_at: '2026-12-09T10:00:00Z', closed_at: '2026-12-09T10:00:00Z', confirmed_at: null, reopen_comment: null, feedback_until: null, ...extra });

    it('lists finished work with dates, the period filter and the student reaction', async () => {
      const user = userEvent.setup();
      listAll.mockResolvedValue([
        done(1, { confirmed_at: '2026-12-09T15:00:00Z' }),
        done(2, { closed_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' }),
        done(3, { closed_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z' }),
        done(4, { status: 'assigned', resolution: null, closed_at: null, reopen_comment: 'Замок всё ещё не закрывается', updated_at: '2026-12-09T18:00:00Z' }),
        { ...done(5), status: 'in_progress', resolution: null, closed_at: null },
      ]);
      request.mockImplementation(async (path) => ({ id: Number(path.split('/').pop()), locker_number: `A-0${path.split('/').pop()}`, location: 'Block A', block: 'C1', floor: 1 }));

      render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
      await screen.findByText('A-01');
      await user.click(screen.getByRole('button', { name: /Выполнено/ }));

      // Week: the confirmed repair and the one the student sent back; not the 9-day-old or the unfinished one.
      expect(screen.getByText('Студент подтвердил', { selector: '.badge' })).toBeTruthy();
      expect(screen.getByText('Проблема осталась', { selector: '.badge' })).toBeTruthy();
      expect(screen.getByText('Замок всё ещё не закрывается')).toBeTruthy();
      expect(screen.getByText('Итог 1')).toBeTruthy();
      expect(screen.queryByText('Итог 2')).toBeNull();
      expect(screen.queryByText('A-05')).toBeNull();
      expect(screen.getByText('2 записей')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Месяц' }));
      expect(screen.getByText('Итог 2')).toBeTruthy();
      expect(screen.queryByText('Итог 3')).toBeNull();
      expect(screen.getByText('Без ответа студента')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Всё время' }));
      expect(screen.getByText('Итог 3')).toBeTruthy();
    });

    it('explains an empty period', async () => {
      const user = userEvent.setup();
      listAll.mockResolvedValue([done(1, { closed_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z' })]);
      request.mockResolvedValue({ id: 1, locker_number: 'A-01', location: 'Block A' });

      render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
      await screen.findByText('A-01');
      await user.click(screen.getByRole('button', { name: /Выполнено/ }));
      expect(screen.getByText('Выполненных заявок нет')).toBeTruthy();
      expect(screen.getByText('За выбранный период ничего не завершено. Выберите другой период.')).toBeTruthy();
    });
  });

  it('puts requests returned by a student first and counts new ones', async () => {
    const base = { locker_id: 3, resolution: null, updated_at: '2026-11-10T10:00:00Z' };
    listAll.mockResolvedValue([
      { ...base, id: 4, locker_id: 9, description: 'Done earlier', status: 'resolved', created_at: '2026-11-01T09:00:00Z' },
      { ...base, id: 1, description: 'Working on it', status: 'in_progress', created_at: '2026-11-01T10:00:00Z' },
      { ...base, id: 2, description: 'Fresh request', status: 'assigned', created_at: '2026-11-05T10:00:00Z' },
      { ...base, id: 3, description: 'Came back', status: 'assigned', reopen_comment: 'Still broken', created_at: '2026-11-09T10:00:00Z' },
    ]);
    request.mockImplementation(async (path) => (path === '/lockers/9'
      ? { id: 9, locker_number: 'A-01', block: 'A', floor: 1, status: 'available' }
      : { id: 3, locker_number: 'Z-12', block: 'Z', floor: 9, status: 'maintenance' }));
    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);

    const panel = await screen.findByRole('region', { name: 'Требует внимания' });
    expect(panel.textContent).toContain('Студенты вернули заявки');
    expect(panel.textContent).toContain('Новые заявки ждут начала работы');
    const order = [...document.querySelectorAll('.workflow-description')].map((node) => node.textContent);
    // Zone "Z" comes before zone "A": it holds the most urgent request.
    expect(order).toEqual(['Came back', 'Fresh request', 'Working on it', 'Done earlier']);
  });

  it('brings the waiting requests into view from the attention panel', async () => {
    const scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this.className); };
    onTestFinished(() => { delete Element.prototype.scrollIntoView; });
    const base = { locker_id: 3, resolution: null, created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-10T10:00:00Z' };
    listAll.mockResolvedValue([
      { ...base, id: 1, description: 'Working on it', status: 'in_progress' },
      { ...base, id: 2, description: 'Fresh request', status: 'assigned' },
    ]);
    request.mockResolvedValue({ id: 3, locker_number: 'Z-12', block: 'Z', floor: 9, status: 'maintenance' });
    render(<TechnicianDashboard user={techUser} onLogout={vi.fn()} loggingOut={false} />);
    const panel = await screen.findByRole('region', { name: 'Требует внимания' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по очереди' }), { target: { value: 'Working' } });

    fireEvent.click(within(panel).getByRole('button', { name: 'Показать' }));
    expect([...document.querySelectorAll('.workflow-description')].map((node) => node.textContent)).toEqual(['Fresh request']);
    expect(scrolled).toEqual(['queue-filters']);
  });
});
