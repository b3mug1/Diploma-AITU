// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ request: vi.fn(), setToken: vi.fn(), hasToken: vi.fn(() => false), listAll: vi.fn() }));
vi.mock('../api/api', () => api);

import { AuthGate } from './AuthGate';
import { ChangePasswordDialog } from './ChangePasswordDialog';

beforeEach(() => { api.hasToken.mockReturnValue(false); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('AuthGate logs in and renders authenticated children', async () => {
  api.request
    .mockResolvedValueOnce({ access_token: 'session-token' })
    .mockResolvedValueOnce({ id: 1, username: 'admin', role: 'admin' });
  render(<AuthGate>{({ user }) => <p>Welcome {user.username}</p>}</AuthGate>);

  fireEvent.change(screen.getByLabelText('Имя пользователя'), { target: { value: 'admin' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'Test-password-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

  await waitFor(() => expect(screen.getByText('Welcome admin')).toBeTruthy());
  expect(api.setToken).toHaveBeenCalledWith('session-token');
});

it('AuthGate clears a failed login', async () => {
  api.request.mockRejectedValueOnce(new Error('Неверные данные'));
  render(<AuthGate>{() => <p>private</p>}</AuthGate>);
  fireEvent.change(screen.getByLabelText('Имя пользователя'), { target: { value: 'bad' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'bad-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Неверные данные'));
  expect(api.setToken).toHaveBeenCalledWith(null);
});

it('AuthGate explains which usernames are allowed instead of sending an email', () => {
  render(<AuthGate>{() => <p>private</p>}</AuthGate>);
  fireEvent.change(screen.getByLabelText('Имя пользователя'), { target: { value: 'admin@example.test' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'Test-password-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

  expect(screen.getByRole('alert').textContent).toContain('не email');
  expect(api.request).not.toHaveBeenCalled();
});

it('AuthGate shows and hides the password without submitting the form', () => {
  render(<AuthGate>{() => <p>private</p>}</AuthGate>);
  const password = screen.getByLabelText('Пароль');
  expect(password.type).toBe('password');
  fireEvent.click(screen.getByRole('button', { name: 'Показать пароль' }));
  expect(password.type).toBe('text');
  fireEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }));
  expect(password.type).toBe('password');
  expect(api.request).not.toHaveBeenCalled();
});

it('AuthGate restores a saved session after reload and clears it when it expires', async () => {
  api.hasToken.mockReturnValue(true);
  api.request.mockResolvedValueOnce({ id: 1, username: 'admin', role: 'admin' });
  render(<AuthGate>{({ user }) => <p>Welcome {user.username}</p>}</AuthGate>);

  await waitFor(() => expect(screen.getByText('Welcome admin')).toBeTruthy());
  expect(api.request).toHaveBeenCalledWith('/auth/me');

  fireEvent(window, new Event('session-expired'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Сессия истекла'));
  expect(api.setToken).toHaveBeenCalledWith(null);
});

it('AuthGate signs out and clears the saved session', async () => {
  api.hasToken.mockReturnValue(true);
  api.request
    .mockResolvedValueOnce({ id: 1, username: 'admin', role: 'admin' })
    .mockResolvedValueOnce({});
  window.history.replaceState(null, '', '/users');
  render(<AuthGate>{({ user, onLogout }) => <><p>Welcome {user.username}</p><button onClick={onLogout}>Sign out for test</button></>}</AuthGate>);
  await waitFor(() => expect(screen.getByText('Welcome admin')).toBeTruthy());

  fireEvent.click(screen.getByRole('button', { name: 'Sign out for test' }));

  await waitFor(() => expect(screen.getByRole('heading', { name: 'Вход в систему' })).toBeTruthy());
  expect(api.setToken).toHaveBeenCalledWith(null);
  // The next person to sign in may have another role.
  expect(window.location.pathname).toBe('/');
});

it('AuthGate clears the saved session after a password change', async () => {
  api.hasToken.mockReturnValue(true);
  api.request.mockResolvedValueOnce({ id: 1, username: 'admin', role: 'admin' });
  render(<AuthGate>{({ user }) => <p>Welcome {user.username}</p>}</AuthGate>);
  await waitFor(() => expect(screen.getByText('Welcome admin')).toBeTruthy());

  fireEvent(window, new Event('password-changed'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Пароль изменён'));
  expect(api.setToken).toHaveBeenCalledWith(null);
});

it('AuthGate keeps the username after an error and explains an unreachable server', async () => {
  api.request.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  render(<AuthGate>{() => <p>private</p>}</AuthGate>);
  fireEvent.change(screen.getByLabelText('Имя пользователя'), { target: { value: 'student' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'Test-password-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Сервер недоступен'));
  expect(screen.getByLabelText('Имя пользователя').value).toBe('student');
  expect(screen.getByRole('button', { name: 'Войти' }).disabled).toBe(false);
});

it('ChangePasswordDialog validates matching passwords and dispatches password-changed', async () => {
  const onClose = vi.fn();
  api.request.mockResolvedValueOnce({});
  const eventSpy = vi.fn();
  window.addEventListener('password-changed', eventSpy);
  try {
    render(<ChangePasswordDialog onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Текущий пароль'), { target: { value: 'Old-password-123' } });
    fireEvent.change(screen.getByLabelText('Новый пароль'), { target: { value: 'New-password-123' } });
    fireEvent.change(screen.getByLabelText('Повторите новый пароль'), { target: { value: 'New-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
    await waitFor(() => expect(api.request).toHaveBeenCalledWith('/auth/change-password', expect.objectContaining({ method: 'POST' })));
    expect(eventSpy).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('password-changed', eventSpy);
  }
});

it('ChangePasswordDialog rejects mismatched passwords', () => {
  render(<ChangePasswordDialog onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Текущий пароль'), { target: { value: 'Old-password-123' } });
  fireEvent.change(screen.getByLabelText('Новый пароль'), { target: { value: 'New-password-123' } });
  fireEvent.change(screen.getByLabelText('Повторите новый пароль'), { target: { value: 'Different-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(screen.getByRole('alert').textContent).toContain('не совпадают');
});
