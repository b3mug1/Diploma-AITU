import React from 'react';
import { t } from '../i18n/i18n';
import { navigate } from '../routing';
import { Logo } from './Logo';

/** Shown for an address the app has no page for. */
export function NotFound({ standalone = false }) {
  const body = <section className="not-found" aria-labelledby={standalone ? 'not-found-title' : undefined}>
    {standalone && <Logo className="not-found-logo" size={56} />}
    <strong className="not-found-code" aria-hidden="true">404</strong>
    {/* Inside a dashboard the page heading already says it. */}
    {standalone && <h1 id="not-found-title">{t('Страница не найдена')}</h1>}
    <p>{t('Такого адреса нет. Проверьте ссылку или вернитесь на главную.')}</p>
    <a className="submit" href="/" onClick={(event) => { event.preventDefault(); navigate('/'); }}>{t('На главную')}</a>
  </section>;
  return standalone ? <main className="not-found-page">{body}</main> : body;
}
