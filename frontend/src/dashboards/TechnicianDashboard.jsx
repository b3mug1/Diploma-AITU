import React, { useEffect, useState } from 'react';
import { listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, StatusBadge } from '../layout/DashboardShell';
import { Donut } from '../ui/Donut';
import { RepairProgress, statusColors } from '../ui/locker';
import { CountUp, useReveal, useScrollIntoView, useSkeleton } from '../ui/motion';
import { Icon } from '../ui/Icon';
import { CardsSkeleton } from '../ui/Skeleton';
import { serverText, t } from '../i18n/i18n';
import { useRouteTab } from '../routing';
import { AttentionPanel } from '../ui/AttentionPanel';

const navigation = [
  { id: 'queue', label: 'Очередь ремонта', icon: 'repairs' },
  { id: 'done', label: 'Выполнено', icon: 'check' },
];
const periods = [
  { id: 'week', label: 'Неделя', days: 7 },
  { id: 'month', label: 'Месяц', days: 30 },
  { id: 'all', label: 'Всё время', days: null },
];
const DAY = 24 * 60 * 60 * 1000;

// Where a technician reaches an administrator. The API has no such contact, so it is set per
// deployment (VITE_ADMIN_CONTACT: a phone number or an email address); without it there is no button.
const ADMIN_CONTACT = String(import.meta.env?.VITE_ADMIN_CONTACT || '').trim();

/** A tel: or mailto: link for a phone number or an email address; null for anything else. */
export function adminContactHref(contact, subject = '') {
  const value = String(contact || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
  if (/^\+?[\d\s()-]{5,24}$/.test(value) && /\d{5,}/.test(value.replace(/\D/g, ''))) return `tel:${value.replace(/[^\d+]/g, '')}`;
  return null;
}

// The date a request left the technician's hands: when it was closed, or last changed if the student sent it back.
function finishedAt(item) { return item.closed_at || item.updated_at; }

/** How the student reacted: confirmed, sent it back, still has time to answer, or never answered. */
export function studentReaction(item, now) {
  if (item.status !== 'resolved') return 'returned';
  if (item.confirmed_at) return 'confirmed';
  if (item.feedback_until && Date.parse(item.feedback_until) > now) return 'waiting';
  return 'silent';
}

function reactionLabel(reaction) {
  return {
    confirmed: t('Студент подтвердил'),
    returned: t('Проблема осталась'),
    waiting: t('Ждём ответа студента'),
    silent: t('Без ответа студента'),
  }[reaction];
}

// One-tap results for the repair dialog; the text can still be edited afterwards.
const resolutionTemplates = [
  { id: 'lock', text: () => t('Заменён замок') },
  { id: 'hinge', text: () => t('Отрегулирована петля') },
  { id: 'none', text: () => t('Проблему не обнаружил') },
];
const queueTabs = [
  { id: 'all', label: 'Все' },
  { id: 'waiting', label: 'Ждут' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'resolved', label: 'Решены' },
];

function lockerZone(locker) {
  if (locker?.block && (locker.floor ?? null) !== null) {
    return `${locker.block} · ${t('{floor} этаж', { floor: locker.floor })}`;
  }
  return locker?.location || t('Расположение не указано');
}

export function TechnicianDashboard({ user, onLogout, loggingOut, adminContact = ADMIN_CONTACT }) {
  const [repairs, setRepairs] = useState([]);
  const [lockers, setLockers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resolving, setResolving] = useState(null);
  const [resolutionText, setResolutionText] = useState('');
  const [tab, setTab] = useRouteTab(navigation.map((item) => item.id), 'queue');
  const [period, setPeriod] = useState('week');
  const [statusTab, setStatusTab] = useState('all');
  const [search, setSearch] = useState('');
  const skeleton = useSkeleton(loading);
  const page = useReveal(`${tab}-${skeleton}`);
  const [queue, revealQueue] = useScrollIntoView();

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

  function startResolving(item) {
    setResolutionText('');
    setResolving(item);
  }

  async function submitResolution(event) {
    event.preventDefault();
    if (!resolving) return;
    await updateStatus(resolving, 'resolved', resolutionText);
  }

  const activeCount = repairs.filter((item) => ['assigned', 'in_progress'].includes(item.status)).length;
  const isReturned = (item) => Boolean(item.reopen_comment) && ['assigned', 'in_progress'].includes(item.status);
  const returnedCount = repairs.filter(isReturned).length;
  const newCount = repairs.filter((item) => item.status === 'assigned' && !isReturned(item)).length;
  // Returned by a student first, then not started, then in progress; open work oldest first.
  const order = { assigned: 1, in_progress: 2, resolved: 3, cancelled: 4 };
  const rank = (item) => (isReturned(item) ? 0 : order[item.status] ?? 5);
  const sortedRepairs = [...repairs].sort((a, b) => {
    const active = rank(a) < 3 && rank(b) < 3;
    return rank(a) - rank(b) || (active ? new Date(a.created_at) - new Date(b.created_at) : new Date(b.created_at) - new Date(a.created_at));
  });

  function scanCode(code) {
    const mine = repairs.some((item) => lockers[item.locker_id]?.locker_number?.toLowerCase() === code.toLowerCase());
    setTab('queue');
    setStatusTab('all');
    setSearch(mine ? code : '');
    setNotice('');
    setError(mine ? '' : t('По шкафчику «{code}» у вас нет заявок', { code }));
  }

  const query = search.trim().toLowerCase();
  const filteredRepairs = sortedRepairs.filter((item) => {
    if (statusTab === 'waiting' && item.status !== 'assigned') return false;
    if (statusTab === 'in_progress' && item.status !== 'in_progress') return false;
    if (statusTab === 'resolved' && item.status !== 'resolved') return false;
    if (!query) return true;
    const locker = lockers[item.locker_id];
    const text = `${locker?.locker_number || ''} ${locker?.location || ''} ${locker?.block || ''} ${locker?.floor || ''} ${item.description || ''} ${item.resolution || ''}`.toLowerCase();
    return text.includes(query);
  });
  const groups = [];
  const groupByName = new Map();
  filteredRepairs.forEach((item) => {
    const name = lockerZone(lockers[item.locker_id]);
    let group = groupByName.get(name);
    if (!group) {
      group = { name, items: [] };
      groupByName.set(name, group);
      groups.push(group);
    }
    group.items.push(item);
  });
  // The zone with the most urgent request first; items are already sorted.
  groups.sort((a, b) => rank(a.items[0]) - rank(b.items[0]) || a.name.localeCompare(b.name));

  // «Выполнено»: repairs the technician finished, plus ones the student sent back after finishing.
  const now = Date.now();
  const periodDays = periods.find((item) => item.id === period)?.days;
  const history = repairs
    .filter((item) => item.status === 'resolved' || (item.reopen_comment && ['assigned', 'in_progress'].includes(item.status)))
    .filter((item) => periodDays === null || now - Date.parse(finishedAt(item)) <= periodDays * DAY)
    .sort((a, b) => Date.parse(finishedAt(b)) - Date.parse(finishedAt(a)));
  const historyCount = (reaction) => history.filter((item) => studentReaction(item, now) === reaction).length;
  const contactHref = (item) => adminContactHref(adminContact, t('Заявка #{id}', { id: item.id }));

  const segments = [
    ['assigned', t('Ждут начала'), statusColors.maintenance],
    ['in_progress', t('В работе'), statusColors.occupied],
    ['resolved', t('Решены'), statusColors.available],
    ['cancelled', t('Отменены'), statusColors.out_of_service],
  ].map(([status, label, color]) => ({ label, color, value: repairs.filter((item) => item.status === status).length }));

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      greeting={tab === 'queue'}
      title={t(navigation.find((item) => item.id === tab).label)}
      subtitle={tab === 'queue' ? t('Просматривайте назначенные заявки и фиксируйте результат ремонта.') : t('Ваши завершённые заявки и реакция студентов.')}
      navigation={navigation} activeTab={tab} onTabChange={setTab}
      onScanCode={scanCode} scanReady={!loading}
    >
      <Feedback error={error} notice={notice} />
      <div ref={page}>
      {tab === 'queue' && <>
      {!skeleton && <AttentionPanel items={[
        { id: 'returned', tone: 'bad', count: returnedCount, title: t('Студенты вернули заявки'), detail: t('После ремонта проблема осталась. Эти заявки в начале очереди.') },
        { id: 'new', tone: 'warn', count: newCount, title: t('Новые заявки ждут начала работы'),
          actions: [{ label: t('Показать'), onClick: () => { setSearch(''); setStatusTab('waiting'); revealQueue(); } }] },
      ]} />}
      <section className="stats technician-stats" aria-label={t('Сводка заявок')}>
        <article data-reveal><div className="stat-label">{t('Всего назначено')}<span className="stat-icon"><Icon name="repairs" /></span></div><strong>{skeleton ? '—' : <CountUp value={repairs.length} />}</strong><small>{t('Заявки в вашей очереди')}</small></article>
        <article data-reveal style={{ '--tone': statusColors.maintenance }}><div className="stat-label">{t('Требуют действия')}<span className="stat-icon"><Icon name="alert" /></span></div><strong>{skeleton ? '—' : <CountUp value={activeCount} />}</strong><small>{t('Назначенные и выполняемые')}</small></article>
      </section>
      <div className="content-toolbar"><span>{loading ? t('Загружаем…') : t('Показаны заявки, назначенные вашей учётной записи.')}</span><button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />{t('Обновить')}</button></div>

      <div className="queue-filters" ref={queue}>
        <div className="segmented" role="group" aria-label={t('Фильтр по статусу')}>
          {queueTabs.map((item) => <button type="button" key={item.id} aria-pressed={statusTab === item.id} onClick={() => setStatusTab(item.id)}>{t(item.label)}</button>)}
        </div>
        <label className="search"><Icon name="search" size={16} /><input type="search" aria-label={t('Поиск по очереди')} placeholder={t('Номер шкафчика или текст заявки')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <span className="count">{t('{n} записей', { n: filteredRepairs.length })}</span>
      </div>

      {skeleton && <CardsSkeleton height={280} />}

      {!skeleton && groups.map((group) => <section className="queue-group" key={group.name} data-reveal>
        <h3 className="queue-group-title"><Icon name="lockers" size={18} />{group.name}<span className="count">{t('{n} записей', { n: group.items.length })}</span></h3>
        <div className="card-grid">
          {group.items.map((item) => <article className="workflow-card" key={item.id} data-reveal>
            <div className="workflow-card-top"><div><span className="eyebrow">{t('ЗАЯВКА #{id}', { id: item.id })}</span><h2>{lockers[item.locker_id]?.locker_number || t('Шкафчик #{id}', { id: item.locker_id })}</h2></div><StatusBadge status={item.status} /></div>
            {item.reopen_comment && <div className="reopen-note"><strong>{t('Студент вернул заявку: проблема осталась')}</strong><p>{item.reopen_comment}</p></div>}
            <p className="workflow-description">{item.description}</p>
            <RepairProgress status={item.status} created={formatDate(item.created_at)} updated={item.updated_at && formatDate(item.updated_at)} />
            <dl className="detail-list"><div><dt>{t('Расположение')}</dt><dd>{lockerZone(lockers[item.locker_id])}</dd></div><div><dt>{t('Получена')}</dt><dd>{formatDate(item.created_at)}</dd></div><div><dt>{t('Последнее изменение')}</dt><dd>{formatDate(item.updated_at)}</dd></div></dl>
            {item.resolution && <div className="resolution-note"><strong>{t('Результат:')}</strong> {item.resolution}</div>}
            {['assigned', 'in_progress'].includes(item.status) && <div className="card-actions">
              {item.status === 'assigned' && <button className="submit" disabled={busy} onClick={() => updateStatus(item, 'in_progress')}>{t('Начать работу')}</button>}
              {item.status === 'in_progress' && <button className="submit" disabled={busy} onClick={() => startResolving(item)}>{t('Завершить ремонт')}</button>}
              {contactHref(item) && <a className="button-link secondary" href={contactHref(item)}><Icon name="send" size={18} />{t('Позвонить или написать админу')}</a>}
            </div>}
          </article>)}
        </div>
      </section>)}
      {!skeleton && repairs.length === 0 && <EmptyState title={t('Очередь пуста')} detail={t('Назначенные вам заявки появятся здесь.')} />}
      {!skeleton && repairs.length > 0 && filteredRepairs.length === 0 && <EmptyState title={t('Заявок не найдено')} detail={t('Измените фильтр или поисковый запрос.')} />}
      {!skeleton && repairs.length > 0 && <div className="charts section-gap"><Donut title={t('Мои заявки по статусам')} caption={t('заявок')} segments={segments} /></div>}
      </>}

      {tab === 'done' && <>
        <section className="stats history-stats" aria-label={t('Сводка выполненных заявок')}>
          <article data-reveal><div className="stat-label">{t('Выполнено за период')}<span className="stat-icon"><Icon name="check" /></span></div><strong>{skeleton ? '—' : <CountUp value={history.length} />}</strong><small>{t('Решённые и возвращённые заявки')}</small></article>
          <article data-reveal style={{ '--tone': statusColors.available }}><div className="stat-label">{t('Студент подтвердил')}<span className="stat-icon"><Icon name="users" /></span></div><strong>{skeleton ? '—' : <CountUp value={historyCount('confirmed')} />}</strong><small>{t('Ремонт принят студентом')}</small></article>
          <article data-reveal style={{ '--tone': statusColors.maintenance }}><div className="stat-label">{t('Проблема осталась')}<span className="stat-icon"><Icon name="alert" /></span></div><strong>{skeleton ? '—' : <CountUp value={historyCount('returned')} />}</strong><small>{t('Студент вернул заявку')}</small></article>
        </section>
        <div className="content-toolbar"><span>{loading ? t('Загружаем…') : t('Ваша работа за выбранный период.')}</span><button className="secondary" disabled={loading || busy} onClick={() => load(lockers)}><Icon name="refresh" size={16} />{t('Обновить')}</button></div>
        <div className="queue-filters">
          <div className="segmented" role="group" aria-label={t('Период')}>
            {periods.map((item) => <button type="button" key={item.id} aria-pressed={period === item.id} onClick={() => setPeriod(item.id)}>{t(item.label)}</button>)}
          </div>
          <span className="count">{t('{n} записей', { n: history.length })}</span>
        </div>
        {skeleton && <CardsSkeleton height={240} />}
        {!skeleton && <div className="card-grid">
          {history.map((item) => {
            const reaction = studentReaction(item, now);
            return <article className="workflow-card history-card" key={item.id} data-reveal>
              <div className="workflow-card-top"><div><span className="eyebrow">{t('ЗАЯВКА #{id}', { id: item.id })}</span><h2>{lockers[item.locker_id]?.locker_number || t('Шкафчик #{id}', { id: item.locker_id })}</h2></div><span className={`badge reaction-${reaction}`}>{reactionLabel(reaction)}</span></div>
              <p className="workflow-description">{item.description}</p>
              <dl className="detail-list">
                <div><dt>{t('Расположение')}</dt><dd>{lockerZone(lockers[item.locker_id])}</dd></div>
                <div><dt>{t('Получена')}</dt><dd>{formatDate(item.created_at)}</dd></div>
                <div><dt>{reaction === 'returned' ? t('Последнее изменение') : t('Завершена')}</dt><dd>{formatDate(finishedAt(item))}</dd></div>
                {reaction === 'confirmed' && <div><dt>{t('Студент подтвердил')}</dt><dd>{formatDate(item.confirmed_at)}</dd></div>}
                {reaction === 'waiting' && <div><dt>{t('Ответ студента до')}</dt><dd>{formatDate(item.feedback_until)}</dd></div>}
              </dl>
              {item.resolution && <div className="resolution-note"><strong>{t('Результат:')}</strong> {item.resolution}</div>}
              {item.reopen_comment && <div className="reopen-note"><strong>{reaction === 'returned' ? t('Студент вернул заявку: проблема осталась') : t('Ранее студент возвращал заявку')}</strong><p>{item.reopen_comment}</p></div>}
              {reaction === 'silent' && <p className="reaction-hint">{t('Студент не ответил — заявка осталась решённой.')}</p>}
            </article>;
          })}
        </div>}
        {!skeleton && history.length === 0 && <EmptyState title={t('Выполненных заявок нет')} detail={repairs.some((item) => item.status === 'resolved') ? t('За выбранный период ничего не завершено. Выберите другой период.') : t('Завершённые вами заявки появятся здесь.')} />}
      </>}

      {resolving && <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setResolving(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="resolution-title" className="modal">
          <div className="modal-head"><h2 id="resolution-title">{t('Результат ремонта · заявка #{id}', { id: resolving.id })}</h2><button className="secondary close-button" disabled={busy} aria-label={t('Закрыть')} onClick={() => setResolving(null)}>×</button></div>
          <form onSubmit={submitResolution}>
            <div className="template-picker" role="group" aria-label={t('Быстрые шаблоны результата')}>
              {resolutionTemplates.map((template) => <button type="button" className="secondary template-chip" key={template.id} disabled={busy} aria-pressed={resolutionText === template.text()} onClick={() => setResolutionText(template.text())}>{template.text()}</button>)}
            </div>
            <label>{t('Что было сделано?')}<textarea name="resolution" required minLength={3} maxLength={2000} rows={5} value={resolutionText} onChange={(e) => setResolutionText(e.target.value)} placeholder={t('Например: заменена петля дверцы')} /></label>
            <button className="submit" disabled={busy}>{busy ? t('Сохраняем…') : t('Сохранить результат')}</button>
          </form>
        </section>
      </div>}
      </div>
    </DashboardShell>
  );
}
