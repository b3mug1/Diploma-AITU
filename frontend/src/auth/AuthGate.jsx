import React, { useEffect, useState } from 'react';
import { hasToken, request, setToken } from '../api/api';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { useReveal } from '../ui/motion';
import { serverText, t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { CampusScene } from './CampusScene';
import { navigate } from '../routing';

const SIGNIN_THEME = '#565895';

function SignInPanel({ children, pageRef, checking = false }) {
  return (
    <main className="signin" ref={pageRef} aria-busy={checking || undefined}>
      <CampusScene />
      <section className="signin-panel" data-reveal>
        <div className="signin-top">
          <p className="signin-brand"><Logo size={40} />Lockera</p>
          {!checking && <LanguageSwitch />}
        </div>
        {children}
      </section>
    </main>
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
    meta.content = SIGNIN_THEME;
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
      // The next person may have another role: their sections are not this one's.
      navigate('/', { replace: true });
    }
  }

  if (user) return children({ user, onLogout: logout, loggingOut: busy });

  if (checking) {
    return (
      <SignInPanel checking>
        <p role="status">{t('Загружаем…')}</p>
      </SignInPanel>
    );
  }

  return (
    <SignInPanel pageRef={page}>
      <h1>
        {t('Вход в систему')}
        <svg className="signin-stars" viewBox="0 0 42 40" aria-hidden="true">
          <path fill="#ffbb32" d="M16 6C18 17 20 19 30 22C20 24 18 27 16 38C14 27 11 24 2 22C11 19 14 17 16 6Z" />
          <path fill="#ff8057" d="M33 1Q34 8 41 9Q34 10 33 18Q32 10 25 9Q32 8 33 1Z" />
        </svg>
      </h1>
      <p className="signin-subtitle">{t('Управление шкафчиками в учебных заведениях')}</p>
      <form onSubmit={login}>
        <div className="signin-field">
          <label htmlFor="signin-username">{t('Имя пользователя')}</label>
          <div className="signin-input">
            <Icon name="person" size={20} />
            <input id="signin-username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              placeholder={t('Введите имя пользователя')} required maxLength={64}
              aria-invalid={error?.field === 'username' || undefined} aria-describedby={error?.field === 'username' ? 'signin-error' : undefined} />
          </div>
        </div>
        <div className="signin-field">
          <label htmlFor="signin-password">{t('Пароль')}</label>
          <div className="signin-input signin-password">
            <Icon name="lock" size={20} />
            <input id="signin-password" name="password" type={passwordShown ? 'text' : 'password'} autoComplete="current-password"
              placeholder={t('Введите пароль')} autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={128} />
            <button type="button" aria-label={passwordShown ? t('Скрыть пароль') : t('Показать пароль')} onClick={() => setPasswordShown((shown) => !shown)}>
              <Icon name={passwordShown ? 'eyeOff' : 'eye'} size={20} />
            </button>
          </div>
        </div>
        <div className={`signin-feedback${error ? ' is-open' : ''}`}>
          <div>{error && <p key={error.id} id="signin-error" role="alert"><Icon name="alert" size={18} /><span>{serverText(error.text)}</span></p>}</div>
        </div>
        <button className="signin-submit" disabled={busy}>
          {busy ? t('Входим…') : t('Войти')}
          {!busy && <Icon name="arrowRight" size={21} />}
        </button>
      </form>
      <p className="signin-help">{t('Нет аккаунта или забыли пароль? Обратитесь к администратору.')}</p>
    </SignInPanel>
  );
}
