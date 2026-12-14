import React, { useEffect, useState } from 'react';
import { listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, StatusBadge } from '../layout/DashboardShell';
import { Donut } from '../ui/Donut';
import { RepairProgress, statusColors } from '../ui/locker';
import { CountUp, useReveal, useSkeleton } from '../ui/motion';
import { Icon } from '../ui/Icon';
import { CardsSkeleton } from '../ui/Skeleton';
import { serverText, t } from '../i18n/i18n';

const navigation = [{ id: 'queue', label: 'Очередь ремонта', icon: 'repairs' }];

export function TechnicianDashboard({ user, onLogout, loggingOut }) {
  const [repairs, setRepairs] = useState([]);
  const [lockers, setLockers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resolving, setResolving] = useState(null);
  const skeleton = useSkeleton(loading);
  const page = useReveal(skeleton);

  // After a write, pass the lockers already on screen so only new ones are requested.
  async function load(known = {}) {
    setLoading(true);
    setError('');
    try {
      const rows = await listAll('/repairs');
      const ids = [...new Set(rows.map((item) => item.locker_id))];
      const lockerRows = await Promise.all(ids.filter((id) => !known[id]).map((id) => request(`/lockers/${id}`)));
      setRepairs(rows);
      setLockers({ ...known, ...Object.fromEntries(lockerRows.map((item) => [item.id, item])) });
      return true;
    } catch (e) {
      setError(`${t('Не удалось загрузить очередь ремонта.')} ${serverText(e.message)}`);
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function updateStatus(repair, status, resolution) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(`/repairs/${repair.id}/status`, {
        method: 'PATCH',
        body: { status, ...(resolution ? { resolution: resolution.trim() } : {}) },
      });
      setResolving(null);
      const refreshed = await load(lockers);
      setNotice(refreshed ? t('Заявка обновлена.') : t('Заявка обновлена, но очередь не загрузилась. Нажмите «Обновить».'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitResolution(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!resolving) return;
    await updateStatus(resolving, 'resolved', values.resolution);
  }

  const activeCount = repairs.filter((item) => ['assigned', 'in_progress'].includes(item.status)).length;
  const sortedRepairs = [...repairs].sort((a, b) => {
    const order = { in_progress: 0, assigned: 1, resolved: 2, cancelled: 3 };
    return (order[a.status] ?? 4) - (order[b.status] ?? 4) || new Date(b.created_at) - new Date(a.created_at);
  });

  const segments = [
    ['assigned', t('Ждут начала'), statusColors.maintenance],
    ['in_progress', t('В работе'), statusColors.occupied],
    ['resolved', t('Решены'), statusColors.available],
    ['cancelled', t('Отменены'), statusColors.out_of_service],
  ].map(([status, label, color]) => ({ label, color, value: repairs.filter((item) => item.status === status).length }));

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      greeting title={t('Очередь ремонта')} subtitle={t('Просматривайте назначенные заявки и фиксируйте результат ремонта.')}
      navigation={navigation} activeTab="queue"
    >
      <Feedback error={error} notice={notice} />
      <div ref={page}>
      <section className="stats technician-stats" aria-label={t('Сводка заявок')}>
        <article data-reveal><div className="stat-label">{t('Всего назначено')}<span className="stat-icon"><Icon name="repairs" /></span></div><strong>{skeleton ? '—' : <CountUp value={repairs.length} />}</strong><small>{t('Заявки в вашей очереди')}</small></article>
        <article data-reveal style={{ '--tone': statusColors.maintenance }}><div className="stat-label">{t('Требуют действия')}<span className="stat-icon"><Icon name="alert" /></span></div><strong>{skeleton ? '—' : <CountUp value={activeCount} />}</strong><small>{t('Назначенные и выполняемые')}</small></article>
      </section>
      <div className="content-toolbar"><span>{loading ? t('Загружаем…') : t('Показаны заявки, назначенные вашей учётной записи.')}</span><button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />{t('Обновить')}</button></div>

      {skeleton && <CardsSkeleton height={280} />}
      {!skeleton && repairs.length > 0 && <div className="charts"><Donut title={t('Мои заявки по статусам')} caption={t('заявок')} segments={segments} /></div>}

      <section className="card-grid">
        {!skeleton && sortedRepairs.map((item) => <article className="workflow-card" key={item.id} data-reveal>
          <div className="workflow-card-top"><div><span className="eyebrow">{t('ЗАЯВКА #{id}', { id: item.id })}</span><h2>{lockers[item.locker_id]?.locker_number || t('Шкафчик #{id}', { id: item.locker_id })}</h2></div><StatusBadge status={item.status} /></div>
          <p className="workflow-description">{item.description}</p>
          <RepairProgress status={item.status} created={formatDate(item.created_at)} updated={item.updated_at && formatDate(item.updated_at)} />
          <dl className="detail-list"><div><dt>{t('Расположение')}</dt><dd>{lockers[item.locker_id]?.location || t('Не указано')}</dd></div><div><dt>{t('Получена')}</dt><dd>{formatDate(item.created_at)}</dd></div><div><dt>{t('Последнее изменение')}</dt><dd>{formatDate(item.updated_at)}</dd></div></dl>
          {item.resolution && <div className="resolution-note"><strong>{t('Результат:')}</strong> {item.resolution}</div>}
          {item.status === 'assigned' && <button className="submit" disabled={busy} onClick={() => updateStatus(item, 'in_progress')}>{t('Начать работу')}</button>}
          {item.status === 'in_progress' && <button className="submit" disabled={busy} onClick={() => setResolving(item)}>{t('Завершить ремонт')}</button>}
        </article>)}
        {!skeleton && repairs.length === 0 && <EmptyState title={t('Очередь пуста')} detail={t('Назначенные вам заявки появятся здесь.')} />}
      </section>

      {resolving && <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setResolving(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="resolution-title" className="modal">
          <div className="modal-head"><h2 id="resolution-title">{t('Результат ремонта · заявка #{id}', { id: resolving.id })}</h2><button className="secondary close-button" disabled={busy} aria-label={t('Закрыть')} onClick={() => setResolving(null)}>×</button></div>
          <form onSubmit={submitResolution}><label>{t('Что было сделано?')}<textarea name="resolution" required minLength={3} maxLength={2000} rows={5} placeholder={t('Например: заменена петля дверцы')} /></label><button className="submit" disabled={busy}>{busy ? t('Сохраняем…') : t('Сохранить результат')}</button></form>
        </section>
      </div>}
      </div>
    </DashboardShell>
  );
}
