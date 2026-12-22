// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api/api', () => ({ request: vi.fn(), listAll: vi.fn(), setToken: vi.fn(), unreadNotificationCount: vi.fn(async () => 0) }));

import { DashboardShell } from './layout/DashboardShell';
import { isKnownPath, pathSection, useRouteTab } from './routing';
import { NotFound } from './ui/NotFound';

afterEach(cleanup);

const navigation = [
  { id: 'home', label: 'Мой шкафчик', icon: 'lockers' },
  { id: 'requests', label: 'Мои заявки', icon: 'repairs' },
];

function Student() {
  const [tab, setTab] = useRouteTab(navigation.map((item) => item.id), 'home');
  return <DashboardShell user={{ id: 1, username: 'demo', role: 'student' }} title={tab} activeTab={tab}
    navigation={navigation} onTabChange={setTab}><p>tab:{tab}</p></DashboardShell>;
}

describe('routing', () => {
  it('reads the section from a path, with or without a trailing slash', () => {
    expect(pathSection('/')).toBe('');
    expect(pathSection('/lockers/')).toBe('lockers');
    expect(isKnownPath('/lockers')).toBe(true);
    expect(isKnownPath('/efefe')).toBe(false);
    expect(isKnownPath('/lockers/12')).toBe(false);
    expect(isKnownPath('/l/A-12')).toBe(true); // a locker sticker
    expect(isKnownPath('/l/A-12/extra')).toBe(false);
  });

  it('keeps the open section in the address bar and follows the back button', () => {
    render(<Student />);
    expect(screen.getByText('tab:home')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Мои заявки' }));
    expect(window.location.pathname).toBe('/requests');
    expect(screen.getByText('tab:requests')).toBeTruthy();

    act(() => {
      window.history.pushState(null, '', '/home');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByText('tab:home')).toBeTruthy();
  });

  it('opens a section straight from its address', () => {
    window.history.replaceState(null, '', '/requests/');
    render(<Student />);
    expect(screen.getByText('tab:requests')).toBeTruthy();
  });

  it('shows 404 inside the dashboard for a section of another role', () => {
    window.history.replaceState(null, '', '/users');
    render(<Student />);
    expect(screen.getByRole('heading', { name: 'Страница не найдена', level: 1 })).toBeTruthy();
    expect(screen.queryByText(/^tab:/)).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'На главную' }));
    expect(window.location.pathname).toBe('/');
    expect(screen.getByText('tab:home')).toBeTruthy();
  });

  it('renders a standalone 404 page', () => {
    render(<NotFound standalone />);
    expect(screen.getByText('404')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'На главную' }).getAttribute('href')).toBe('/');
  });
});
