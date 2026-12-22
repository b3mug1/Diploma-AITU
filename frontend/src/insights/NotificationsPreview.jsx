import React from 'react';
import { request } from '../api/api';
import { formatDate } from '../layout/DashboardShell';
import { useInsightResource } from './useInsightResource';
import { serverText, t } from '../i18n/i18n';

const PREVIEW_SIZE = 5;

/** The latest notifications, cut short, under the bell. Reading them happens on their page. */
export function NotificationsPreview({ onShowAll }) {
  const { data, loading, error, reload } = useInsightResource(() => request(`/notifications?limit=${PREVIEW_SIZE}`));
  const rows = data || [];
  return <div className="bell-menu" role="dialog" aria-label={t('Уведомления')}>
    <h2>{t('Уведомления')}</h2>
    {loading && <p className="bell-note" role="status">{t('Загружаем…')}</p>}
    {error && <p className="bell-note" role="alert">{serverText(error)} <button type="button" className="secondary" onClick={reload}>{t('Обновить')}</button></p>}
    {!loading && !error && rows.length === 0 && <p className="bell-note">{t('Уведомлений пока нет')}</p>}
    {rows.length > 0 && <ul>
      {rows.map((item) => <li key={item.id}>
        <button type="button" className={`bell-item ${item.read_at ? '' : 'is-unread'}`} onClick={onShowAll}>
          <b>{serverText(item.title)}</b>
          <span>{serverText(item.message)}</span>
          <time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
        </button>
      </li>)}
    </ul>}
    <button type="button" className="submit bell-all" onClick={onShowAll}>{t('Все уведомления')}</button>
  </div>;
}
