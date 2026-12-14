import React, { useEffect, useState } from 'react';
import { request, setToken } from '../api/api';
import { Icon } from '../ui/Icon';
import { LockerDoor } from '../ui/locker';
import { useReveal } from '../ui/motion';

const heroDoors = [
  ['101', 'available'], ['102', 'occupied'], ['103', 'occupied'], ['104', 'maintenance'],
  ['105', 'occupied'], ['106', 'available', true], ['107', 'occupied'], ['108', 'available'],
];

const roleNames = {
  admin: 'Администратор',
  student: 'Студент',
  technician: 'Техник',
};

export function AuthGate({ children }) {
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const page = useReveal(Boolean(user));

  useEffect(() => {
    const expired = () => {
      setToken(null);
      setUser(null);
      setError('Сессия истекла. Войдите снова.');
    };
    window.addEventListener('session-expired', expired);
    const passwordChanged = () => {
      setToken(null);
      setUser(null);
      setError('Пароль изменён. Войдите снова.');
    };
    window.addEventListener('password-changed', passwordChanged);
    return () => {
      window.removeEventListener('session-expired', expired);
      window.removeEventListener('password-changed', passwordChanged);
    };
  }, []);

  async function login(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.currentTarget));
    // Same rule as the Login schema on the backend, which answers 422 without a readable reason.
    if (!/^[a-zA-Z0-9_.-]+$/.test(body.username)) {
      setError('Введите имя пользователя, не email. Разрешены латинские буквы, цифры, точка, дефис и подчёркивание.');
      setBusy(false);
      return;
    }
    try {
      const session = await request('/auth/login', { method: 'POST', body });
      setToken(session.access_token);
      setUser(await request('/auth/me'));
    } catch (e) {
      setToken(null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await request('/auth/logout', { method: 'POST' });
    } catch {
      // Clear the local session even if the server is temporarily unavailable.
    } finally {
      setToken(null);
      setUser(null);
      setBusy(false);
    }
  }

  if (user) return children({ user, onLogout: logout, loggingOut: busy });

  return (
    <main className="login-page" ref={page}>
      <section className="login-hero">
        <h2 data-reveal>Шкафчики кампуса<br />в одном месте</h2>
        <p data-reveal>Назначения, ремонт и уведомления для студентов и сотрудников Astana IT University.</p>
        <div className="hero-wall">
          {heroDoors.map(([number, status, open]) => <div data-reveal key={number}><LockerDoor number={number} status={status} open={open} type={Number(number) % 2 ? 'large_single_pin' : 'small_single_key'} /></div>)}
        </div>
      </section>
      <section className="login-card" data-reveal>
        <a className="brand login-brand" href="/"><span className="brand-mark"><Icon name="lock" size={20} /></span>AITU Lockers</a>
        <h1>Вход в систему</h1>
        <p>Войдите под своей учётной записью студента, администратора или техника.</p>
        <form onSubmit={login}>
          <label>Имя пользователя<input name="username" autoComplete="username" required maxLength={64} /></label>
          <label>Пароль<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</button>
        </form>
      </section>
    </main>
  );
}
