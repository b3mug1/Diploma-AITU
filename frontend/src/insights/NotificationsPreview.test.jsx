// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ request: vi.fn(), listAll: vi.fn(async () => []), setToken: vi.fn(), unreadNotificationCount: vi.fn(async () => 1) }));
vi.mock('../api/api', () => api);

import { DashboardShell } from '../layout/DashboardShell';

afterEach(cleanup);

it('the bell shows the latest notifications and leads to their page', async () => {
  api.request.mockResolvedValue([{ id: 1, title: 'Synthetic title', message: 'Synthetic message', created_at: '2026-11-10T10:00:00Z', read_at: null }]);
  render(<DashboardShell user={{ id: 1, username: 'demo', role: 'student' }} title="Мой шкафчик" activeTab="home"
    navigation={[{ id: 'home', label: 'Мой шкафчик', icon: 'lockers' }]} />);
  const bell = screen.getByRole('button', { name: /Открыть уведомления/ });

  fireEvent.click(bell);
  expect(await screen.findByText('Synthetic message')).toBeTruthy();
  expect(api.request).toHaveBeenCalledWith('/notifications?limit=5');
  expect(window.location.pathname).toBe('/');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(bell);
  fireEvent.click(screen.getByRole('button', { name: 'Все уведомления' }));
  expect(window.location.pathname).toBe('/notifications');
  expect(screen.queryByRole('dialog')).toBeNull();
});
