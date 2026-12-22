import React, { useEffect, useRef, useState } from 'react';
import { listAll, request } from '../api/api';
import { formatDate } from '../layout/DashboardShell';
import { InsightFrame } from './InsightFrame';
import { useInsightResource } from './useInsightResource';
import { serverText, t } from '../i18n/i18n';
import { PAGE_SIZE, Pagination } from '../ui/Pagination';

export function NotificationsPanel() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const resource = useInsightResource(() => listAll(`/notifications?unread_only=${unreadOnly}`), unreadOnly);
  // Keep the server response locally until the next refresh; do not hide a successful write on refresh failure.
  const [readItems, setReadItems] = useState({});
  const rows = (resource.data || []).map(item => readItems[item.id] || item).filter(item => !unreadOnly || !item.read_at);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);

  async function markRead(id) {
    if (busy !== null) return;
    setBusy(id); setError(''); setNotice('');
    try {
      const updated = await request(`/notifications/${id}/read`, { method: 'POST' });
      if (mounted.current) { setReadItems(items => ({ ...items, [id]: updated })); setNotice(t('Уведомление отмечено как прочитанное.')); window.dispatchEvent(new Event('notifications-changed')); }
    } catch (e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setBusy(null); }
  }

  return <>
    {error && <p className="alert" role="alert">{serverText(error)}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <InsightFrame title={t('Уведомления')} subtitle={t('Сообщения вашей учётной записи, сначала новые.')}
    resource={resource} empty={!rows.length} emptyTitle={unreadOnly ? t('Непрочитанных уведомлений нет') : t('Уведомлений пока нет')}
    emptyDetail={t('Уведомления о назначениях и заявках появятся здесь.')}
    tools={<label className="checkbox-label"><input type="checkbox" checked={unreadOnly} onChange={e => { setUnreadOnly(e.target.checked); setPage(1); setError(''); setNotice(''); }} />{t('Только непрочитанные')}</label>}>
    <ul className="notification-list">{rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(item => <li key={item.id} className={item.read_at ? '' : 'notification-unread'}>
      <div className="notification-heading"><h3>{serverText(item.title)}</h3><span className={`badge ${item.read_at ? '' : 'status-available'}`}>{item.read_at ? t('Прочитано') : t('Новое')}</span></div>
      <p>{serverText(item.message)}</p><div className="notification-meta"><time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
        {item.read_at ? <span>{t('Прочитано: {date}', { date: formatDate(item.read_at) })}</span> : <button className="secondary" disabled={busy !== null} onClick={() => markRead(item.id)}>{busy === item.id ? t('Сохраняем…') : t('Отметить прочитанным')}</button>}</div>
    </li>)}</ul>
    <Pagination page={currentPage} total={pageCount} onChange={setPage} />
    </InsightFrame></>;
}
