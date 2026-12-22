// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ request: vi.fn(), listAll: vi.fn(), setToken: vi.fn() }));
vi.mock('../api/api', () => api);

import { NotificationsPanel } from './NotificationsPanel';

afterEach(cleanup);

it('shows notifications fifteen to a page', async () => {
  api.listAll.mockResolvedValue(Array.from({ length: 20 }, (_, n) => ({ id: n + 1, title: `Title ${n + 1}`, message: 'Synthetic', created_at: '2026-11-10T10:00:00Z', read_at: null })));
  render(<NotificationsPanel />);
  expect(await screen.findByText('Title 15')).toBeTruthy();
  expect(screen.queryByText('Title 16')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '2' }));
  expect(screen.getByText('Title 16')).toBeTruthy();
  expect(screen.queryByText('Title 15')).toBeNull();
});
