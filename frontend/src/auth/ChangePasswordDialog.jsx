import React, { useState } from 'react';
import { request } from '../api/api';
import { serverText, t } from '../i18n/i18n';

export function ChangePasswordDialog({ onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.new_password !== values.confirm_password) {
      setError(t('Новые пароли не совпадают.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await request('/auth/change-password', {
        method: 'POST',
        body: { current_password: values.current_password, new_password: values.new_password },
      });
      window.dispatchEvent(new Event('password-changed'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="change-password-title" className="modal">
        <div className="modal-head">
          <h2 id="change-password-title">{t('Сменить пароль')}</h2>
          <button type="button" className="secondary close-button" aria-label={t('Закрыть')} onClick={onClose}>×</button>
        </div>
        <form onSubmit={submit}>
          <p className="form-hint">{t('После смены пароля войдите снова. Все текущие сеансы будут завершены.')}</p>
          <label>{t('Текущий пароль')}<input name="current_password" type="password" required maxLength={128} autoComplete="current-password" /></label>
          <label>{t('Новый пароль')}<input name="new_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
          <label>{t('Повторите новый пароль')}<input name="confirm_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
          {error && <p className="alert" role="alert">{serverText(error)}</p>}
          <button className="submit" disabled={busy}>{busy ? t('Сохраняем…') : t('Сменить пароль')}</button>
        </form>
      </section>
    </div>
  );
}
