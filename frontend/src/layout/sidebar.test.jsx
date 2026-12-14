// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../api/api', () => ({ request: vi.fn(), listAll: vi.fn(), setToken: vi.fn(), unreadNotificationCount: vi.fn(async () => 0) }));

import { DashboardShell } from './DashboardShell';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const shell = () => render(
  <DashboardShell user={{ id: 1, username: 'demo', role: 'student' }} title="Мой шкафчик" activeTab="home"
    navigation={[{ id: 'home', label: 'Мой шкафчик', icon: 'lockers' }]} />,
);

it('collapses the side menu to icons, keeps section names for screen readers and restores the choice', () => {
  const first = shell();
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть меню' }));
  expect(first.container.querySelector('.app').classList.contains('is-collapsed')).toBe(true);
  expect(screen.getByRole('button', { name: 'Мой шкафчик' }).title).toBe('Мой шкафчик');
  first.unmount();

  const second = shell();
  fireEvent.click(screen.getByRole('button', { name: 'Развернуть меню' }));
  expect(second.container.querySelector('.app').classList.contains('is-collapsed')).toBe(false);
});
