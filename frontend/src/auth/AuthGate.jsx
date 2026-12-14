import React, { useEffect, useState } from 'react';
import { request, setToken } from '../api/api';
import { Icon } from '../ui/Icon';
import { LockerDoor } from '../ui/locker';
import { useReveal } from '../ui/motion';
import { serverText, t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';

const heroDoors = [
  ['101', 'available'], ['102', 'occupied'], ['103', 'occupied'], ['104', 'maintenance'],
  ['105', 'occupied'], ['106', 'available', true], ['107', 'occupied'], ['108', 'available'],
];

export function AuthGate({ children }) {
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const page = useReveal(Boolean(user));

  useEffect(() => {
    const expired = () => {
      setToken(null);
      setUser(null);
      setError(t('Сессия истекла. Войдите снова.'));
    };
    window.addEventListener('session-expired', expired);
    const passwordChanged = () => {
      setToken(null);
      setUser(null);
      setError(t('Пароль изменён. Войдите снова.'));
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
      setError(t('Введите имя пользователя, не email. Разрешены латинские буквы, цифры, точка, дефис и подчёркивание.'));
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
        <h2 data-reveal>{t('Шкафчики кампуса')}<br />{t('в одном месте')}</h2>
        <p data-reveal>{t('Назначения, ремонт и уведомления для студентов и сотрудников Astana IT University.')}</p>
        <div className="hero-wall">
          {heroDoors.map(([number, status, open]) => <div data-reveal key={number}><LockerDoor number={number} status={status} open={open} type={Number(number) % 2 ? 'large_single_pin' : 'small_single_key'} /></div>)}
        </div>
      </section>
      <section className="login-card" data-reveal>
        <div className="login-top">
          <a className="brand login-brand" href="/"><span className="brand-mark"><Icon name="lock" size={20} /></span>AITU Lockers</a>
          <LanguageSwitch />
        </div>
        <h1>{t('Вход в систему')}</h1>
        <p>{t('Войдите под своей учётной записью студента, администратора или техника.')}</p>
        <form onSubmit={login}>
          <label>{t('Имя пользователя')}<input name="username" autoComplete="username" required maxLength={64} /></label>
          <label>{t('Пароль')}<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
          {error && <p className="alert" role="alert">{serverText(error)}</p>}
          <button className="submit" disabled={busy}>{busy ? t('Входим…') : t('Войти')}</button>
        </form>
      </section>
    </main>
  );
}
