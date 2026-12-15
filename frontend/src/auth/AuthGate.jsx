import React, { useEffect, useState } from 'react';
import { hasToken, request, setToken } from '../api/api';
import { Icon } from '../ui/Icon';
import { useReveal } from '../ui/motion';
import { serverText, t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { Aurora } from './Aurora';

const DARK_THEME = '#05070d';

/** A locker door with a keyhole. */
function BrandSymbol() {
  return (
    <svg className="signin-symbol" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6.5" fill="#1b6ef3" />
      <rect x="6.25" y="4" width="11.5" height="16" rx="2.4" fill="#fff" />
      <path d="M9.5 7.25h5 M9.5 9.25h5" stroke="#1b6ef3" strokeWidth="1" strokeLinecap="round" />
      <path d="M12 11.6a1.75 1.75 0 0 1 .95 3.2l.5 2.4h-2.9l.5-2.4a1.75 1.75 0 0 1 .95-3.2" fill="#1b6ef3" />
    </svg>
  );
}

// No answer, a timeout or a gateway error: the browser's own text would not help the user.
function loginError(error) {
  const unreachable = error instanceof TypeError || error.name === 'TimeoutError' || error.status >= 500;
  return unreachable ? t('Сервер недоступен. Проверьте подключение и попробуйте ещё раз.') : error.message;
}

export function AuthGate({ children }) {
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [passwordShown, setPasswordShown] = useState(false);
  const [checking, setChecking] = useState(() => hasToken());
  const signedIn = Boolean(user);
  const page = useReveal(signedIn);

  // A new id remounts the message, so screen readers announce a repeated error too.
  function showError(text, field) {
    setError((previous) => ({ id: (previous?.id ?? 0) + 1, text, field }));
  }

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (signedIn || !meta) return undefined;
    const previous = meta.content;
    meta.content = DARK_THEME;
    return () => { meta.content = previous; };
  }, [signedIn]);

  useEffect(() => {
    const expired = () => {
      setToken(null);
      setUser(null);
      showError(t('Сессия истекла. Войдите снова.'));
    };
    window.addEventListener('session-expired', expired);
    const passwordChanged = () => {
      setToken(null);
      setUser(null);
      showError(t('Пароль изменён. Войдите снова.'));
    };
    window.addEventListener('password-changed', passwordChanged);
    return () => {
      window.removeEventListener('session-expired', expired);
      window.removeEventListener('password-changed', passwordChanged);
    };
  }, []);

  useEffect(() => {
    if (!hasToken()) return undefined;
    let active = true;
    request('/auth/me')
      .then((profile) => { if (active) setUser(profile); })
      .catch(() => { if (active) setToken(null); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  async function login(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    // Same rule as the Login schema on the backend, which answers 422 without a readable reason.
    if (!/^[a-zA-Z0-9_.-]+$/.test(body.username)) {
      showError(t('Введите имя пользователя, не email. Разрешены латинские буквы, цифры, точка, дефис и подчёркивание.'), 'username');
      form.elements.username.focus();
      return;
    }
    setBusy(true);
    try {
      const session = await request('/auth/login', { method: 'POST', body });
      setToken(session.access_token);
      setUser(await request('/auth/me'));
      setError(null);
      setPasswordShown(false);
    } catch (e) {
      setToken(null);
      showError(loginError(e));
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

  if (checking) {
    return (
      <main className="signin" aria-busy="true">
        <Aurora />
        <section className="signin-panel">
          <p className="signin-brand"><BrandSymbol />Lockera</p>
          <p role="status">{t('Загружаем…')}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="signin" ref={page}>
      <Aurora />
      <div className="signin-top"><LanguageSwitch /></div>
      <section className="signin-panel">
        <p className="signin-brand" data-reveal><BrandSymbol />Lockera</p>
        <h1 data-reveal>{t('Вход в систему')}</h1>
        <form onSubmit={login} data-reveal>
          <div className="signin-field">
            <label htmlFor="signin-username">{t('Имя пользователя')}</label>
            <input id="signin-username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              required maxLength={64} aria-invalid={error?.field === 'username' || undefined} aria-describedby={error?.field === 'username' ? 'signin-error' : undefined} />
          </div>
          <div className="signin-field">
            <label htmlFor="signin-password">{t('Пароль')}</label>
            <div className="signin-password">
              <input id="signin-password" name="password" type={passwordShown ? 'text' : 'password'} autoComplete="current-password"
                autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={128} />
              <button type="button" aria-label={passwordShown ? t('Скрыть пароль') : t('Показать пароль')} onClick={() => setPasswordShown((shown) => !shown)}>
                <Icon name={passwordShown ? 'eyeOff' : 'eye'} size={20} />
              </button>
            </div>
          </div>
          <div className={`signin-feedback${error ? ' is-open' : ''}`}>
            <div>{error && <p key={error.id} id="signin-error" role="alert"><Icon name="alert" size={18} /><span>{serverText(error.text)}</span></p>}</div>
          </div>
          <button className="signin-submit" disabled={busy}>{busy ? t('Входим…') : t('Войти')}</button>
        </form>
        <p className="signin-help" data-reveal>{t('Нет аккаунта или забыли пароль? Обратитесь к администратору.')}</p>
      </section>
    </main>
  );
}
