import React, { useEffect, useMemo, useRef, useState } from 'react';
import { listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, formatDay, StatusBadge } from '../layout/DashboardShell';
import { LockerDoor, lockerTypeName, RepairProgress } from '../ui/locker';
import { useReveal, useSkeleton } from '../ui/motion';
import { Icon } from '../ui/Icon';
import { CardsSkeleton, TableSkeleton } from '../ui/Skeleton';
import { serverText, t } from '../i18n/i18n';
import { useRouteTab } from '../routing';
import { AttentionPanel } from '../ui/AttentionPanel';

const sectionIds = ['home', 'requests', 'profile', 'guide'];

export function StudentDashboard({ user, onLogout, loggingOut }) {
  const [assignments, setAssignments] = useState([]);
  const [repairs, setRepairs] = useState([]);
  const [lockers, setLockers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [dialogError, setDialogError] = useState('');
  const [tab, setTab] = useRouteTab(sectionIds, 'home');
  const [now, setNow] = useState(Date.now);
  const skeleton = useSkeleton(loading);

  // After a write, pass the lockers already on screen so only new ones are requested.
  async function load(known = {}) {
    setLoading(true);
    setError('');
    try {
      const [assignmentRows, repairRows] = await Promise.all([
        listAll('/assignments?active_only=false'),
        listAll('/repairs'),
      ]);
      const ids = [...new Set([...assignmentRows.map((item) => item.locker_id), ...repairRows.map((item) => item.locker_id)])];
      const lockerRows = await Promise.all(ids.filter((id) => !known[id]).map((id) => request(`/lockers/${id}`)));
      setAssignments(assignmentRows);
      setRepairs(repairRows);
      setLockers({ ...known, ...Object.fromEntries(lockerRows.map((item) => [item.id, item])) });
      setLoadFailed(false);
      return true;
    } catch (e) {
      setLoadFailed(true);
      setError(`${t('Не удалось загрузить личные данные.')} ${serverText(e.message)}`);
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    let timer;
    function updateClock() {
      const current = Date.now();
      setNow(current);
      const next = repairs.reduce((earliest, item) => {
        const deadline = Date.parse(item.feedback_until);
        return deadline > current ? Math.min(earliest, deadline) : earliest;
      }, Infinity);
      if (Number.isFinite(next)) timer = setTimeout(updateClock, Math.min(next - current, 60000));
    }
    updateClock();
    return () => clearTimeout(timer);
  }, [repairs]);

  async function loadProfile() {
    setProfileLoading(true);
    setProfileError('');
    try {
      setProfile(await request('/profile'));
    } catch (e) {
      setProfileError(e.message);
    } finally {
      setProfileLoading(false);
    }
  }

  // The tab can also change by the address bar or the browser's back button.
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current !== tab) setNotice('');
    shownTab.current = tab;
    if (tab === 'profile' && !profile && !profileLoading) loadProfile();
  }, [tab]);

  function changeTab(next) {
    setTab(next);
  }

  function openDialog(next) {
    setDialogError('');
    setDialog(next);
  }

  async function submitStudentAction(type, id, value) {
    const correction = type === 'correction';
    const cancel = type === 'cancel';
    const path = correction ? '/profile/correction' : `/repairs/${id}/${cancel ? 'cancel' : 'feedback'}`;
    const options = { method: 'POST' };
    if (correction) options.body = { message: value };
    else if (!cancel) options.body = type === 'fixed' ? { fixed: true } : { fixed: false, comment: value };

    setBusy(true);
    setError('');
    setDialogError('');
    setNotice('');
    try {
      const updated = await request(path, options);
      if (!correction) setRepairs((items) => items.map((item) => item.id === id ? updated : item));
      if (correction) setNotice(t('Запрос отправлен администраторам.'));
      if (cancel) setNotice(t('Заявка отменена.'));
      if (type === 'reopen') setNotice(t('Заявка снова открыта.'));
      setDialog(null);
    } catch (e) {
      const message = correction && e.status === 429
        ? 'A correction request was just sent. Try again in 10 minutes.'
        : e.message;
      if (type === 'fixed') setError(message);
      else setDialogError(message);
    } finally {
      setBusy(false);
    }
  }

  async function submitRepair(values) {
    setBusy(true);
    setError('');
    setDialogError('');
    setNotice('');
    try {
      await request('/repairs', {
        method: 'POST',
        body: { locker_id: Number(values.locker_id), description: values.description.trim() },
      });
      setDialog(null);
      const refreshed = await load(lockers);
      setNotice(refreshed ? t('Заявка отправлена.') : t('Заявка отправлена, но список не обновился. Нажмите «Обновить».'));
    } catch (e) {
      setDialogError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const activeAssignments = assignments.filter((item) => !item.ended_at);
  const pastAssignments = assignments.filter((item) => item.ended_at);
  const lockersWithOpenReports = useMemo(
    () => new Set(repairs.filter((item) => ['open', 'assigned', 'in_progress'].includes(item.status)).map((item) => item.locker_id)),
    [repairs],
  );
  const awaitingFeedback = repairs.filter((item) => item.status === 'resolved' && !item.confirmed_at && Date.parse(item.feedback_until) > now);
  const overdueAssignments = activeAssignments.filter((item) => item.due_date && new Date(`${item.due_date}T23:59:59`) < new Date(now));
  const reportableAssignments = activeAssignments.filter((item) => !lockersWithOpenReports.has(item.locker_id));
  function scanCode(code) {
    setTab('home');
    const mine = activeAssignments.find((item) => lockers[item.locker_id]?.locker_number?.toLowerCase() === code.toLowerCase());
    setError('');
    setNotice('');
    if (!mine) { setError(t('Шкафчик «{code}» не закреплён за вами', { code })); return; }
    if (lockersWithOpenReports.has(mine.locker_id)) { setNotice(t('По шкафчику {code} уже есть открытая заявка', { code })); return; }
    openDialog({ type: 'report', lockerId: mine.locker_id });
  }

  const navigation = [
    { id: 'home', label: t('Мой шкафчик'), icon: 'lockers' },
    { id: 'requests', label: t('Мои заявки'), icon: 'repairs' },
    { id: 'profile', label: t('Профиль'), icon: 'person' },
    { id: 'guide', label: t('Памятка'), icon: 'guide' },
  ];
  const workflowTab = tab === 'home' || tab === 'requests';
  const page = useReveal(`${tab}-${skeleton}`);

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      title={navigation.find((item) => item.id === tab).label}
      greeting={tab === 'home'}
      subtitle={workflowTab && (loading ? t('Загружаем ваши данные…') : t('Активных шкафчиков: {lockers}. Открытых заявок: {repairs}.', { lockers: activeAssignments.length, repairs: lockersWithOpenReports.size }))}
      navigation={navigation} activeTab={tab} onTabChange={changeTab}
      onScanCode={scanCode} scanReady={!loading}
    >
      <Feedback error={tab === 'profile' ? profileError : workflowTab ? error : ''} notice={notice} />
      <div ref={page}>
      {workflowTab && <div className="content-toolbar"><span>{loading ? t('Загружаем…') : t('Информация доступна только в вашей учётной записи.')}</span><button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />{t('Обновить')}</button></div>}

      {workflowTab && skeleton && <><CardsSkeleton count={2} height={260} /><TableSkeleton rows={3} /></>}

      {!skeleton && !loading && (!loadFailed || assignments.length > 0) && tab === 'home' && <>
        <AttentionPanel busy={busy} items={[
          ...awaitingFeedback.map((item) => ({
            id: `feedback-${item.id}`, tone: 'warn', count: 1, hideCount: true,
            title: t('Ремонт шкафчика {number} выполнен: подтвердите результат', { number: lockers[item.locker_id]?.locker_number || `#${item.locker_id}` }),
            detail: `${t('Ответьте до {date}.', { date: formatDate(item.feedback_until) })} ${t('Осталось {time}.', { time: remainingText(Date.parse(item.feedback_until) - now) })}`,
            actions: [
              { label: t('Исправлено'), primary: true, onClick: () => submitStudentAction('fixed', item.id) },
              { label: t('Проблема осталась'), onClick: () => openDialog({ type: 'reopen', id: item.id }) },
            ],
          })),
          { id: 'overdue', tone: 'bad', count: overdueAssignments.length, hideCount: overdueAssignments.length === 1,
            title: t('Срок пользования шкафчиком истёк'), detail: t('Обратитесь к администратору.') },
        ]} />
        {activeAssignments.length > 0 && <div className="locker-hero">
          {activeAssignments.map((item) => {
            const locker = lockers[item.locker_id];
            const number = locker?.locker_number || `#${item.locker_id}`;
            const broken = lockersWithOpenReports.has(item.locker_id);
            return <article className="locker-card" key={item.id} data-reveal>
              <div className="locker-strip"><Icon name={broken ? 'repairs' : 'check'} size={16} /><span>{broken ? t('По шкафчику есть открытая заявка') : t('Шкафчик закреплён за вами')}</span>
                {broken && <button type="button" onClick={() => setTab('requests')}>{t('Смотреть')}<Icon name="arrow" size={15} /></button>}</div>
              <div className="locker-body">
                <div className="locker-tile"><LockerDoor number={number} type={locker?.locker_type} status={broken ? 'maintenance' : 'available'} /></div>
                <div className="locker-info">
                  <span className="chip">{lockerTypeName(locker?.locker_type)}</span>
                  <h2>{number}</h2>
                  <p>{locker?.location || t('Расположение не указано')}</p>
                </div>
                <dl>
                  {locker?.block && <div><dt>{t('Здание')}</dt><dd>{locker.block}</dd></div>}
                  {(locker?.floor ?? null) !== null && <div><dt>{t('Этаж')}</dt><dd>{locker.floor}</dd></div>}
                  <div><dt>{t('Назначен')}</dt><dd>{formatDate(item.started_at)}</dd></div>
                  {item.due_date && <div><dt>{t('Срок до')}</dt><dd>{formatDay(item.due_date)}</dd></div>}
                </dl>
              </div>
            </article>;
          })}
          {reportableAssignments.length > 0 && <article className="banner" data-reveal>
            <div><p>{t('Что-то сломалось?')}</p><h2>{t('Сообщите о неисправности')}</h2><span>{t('Техник увидит заявку, а вы — ход ремонта.')}</span>
              <button type="button" onClick={() => { setDialogError(''); setDialog({ type: 'report' }); }}>{t('Заполнить заявку')}</button></div>
            <div className="banner-art" aria-hidden="true"><LockerDoor number="2" status="available" type="medium_shared_pin" /><LockerDoor number="3" status="maintenance" type="medium_shared_pin" /></div>
          </article>}
        </div>}
        {assignments.length === 0 && <section className="registry" data-reveal><EmptyState title={t('Назначений пока нет')} detail={t('Администратор назначит шкафчик, когда запись будет готова.')} /></section>}
        {pastAssignments.length > 0 && <section className="registry" data-reveal>
          <div className="registry-head"><div><h2>{t('История')}</h2><p>{t('Завершённые назначения шкафчиков.')}</p></div></div>
          <div className="table-wrap"><table><thead><tr><th>{t('Шкафчик')}</th><th>{t('Расположение')}</th><th>{t('Назначен')}</th><th>{t('Завершён')}</th></tr></thead><tbody>
            {pastAssignments.map((item) => <tr key={item.id}><td><b>{lockers[item.locker_id]?.locker_number || `#${item.locker_id}`}</b></td><td>{lockers[item.locker_id]?.location || t('Не указано')}</td><td>{formatDate(item.started_at)}</td><td>{formatDate(item.ended_at)}</td></tr>)}
          </tbody></table></div>
        </section>}
        {reportableAssignments.length === 0 && <section className="registry section-gap" data-reveal>
          <div className="registry-head"><div><h2>{t('Сообщить о неисправности')}</h2><p>{t('Заявку можно отправить для активного назначенного шкафчика.')}</p></div></div>
          <div className="empty-inline">{activeAssignments.length ? t('По всем активным шкафчикам уже есть открытые заявки.') : t('Для отправки заявки нужен активный шкафчик.')}</div>
        </section>}
      </>}

      {!skeleton && !loading && tab === 'requests' && <section className="card-grid">
        {repairs.map((item) => <article className="workflow-card" key={item.id} data-reveal>
          <div className="workflow-card-top"><div><span className="eyebrow">{t('ЗАЯВКА #{id}', { id: item.id })}</span><h2>{lockers[item.locker_id]?.locker_number || t('Шкафчик #{id}', { id: item.locker_id })}</h2></div><StatusBadge status={item.status} /></div>
          <p className="workflow-description">{item.description}</p>
          <RepairProgress status={item.status} created={formatDate(item.created_at)} updated={item.updated_at && formatDate(item.updated_at)} />
          <dl className="detail-list">
            <div><dt>{t('Расположение')}</dt><dd>{lockers[item.locker_id]?.location || t('Не указано')}</dd></div>
            <div><dt>{t('Создана')}</dt><dd>{formatDate(item.created_at)}</dd></div>
            <div><dt>{t('Результат')}</dt><dd>{serverText(item.resolution) || t('Пока не указан')}</dd></div>
            {item.reopen_comment && <div><dt>{t('Комментарий при возврате')}</dt><dd>{item.reopen_comment}</dd></div>}
          </dl>
          {['open', 'assigned'].includes(item.status) && <div className="student-actions">
            <button type="button" className="secondary danger-text" disabled={busy} onClick={() => openDialog({ type: 'cancel', id: item.id })}>{t('Отменить заявку')}</button>
          </div>}
          {item.confirmed_at && <p className="student-actions">{t('Вы подтвердили ремонт')}</p>}
          {item.status === 'resolved' && !item.confirmed_at && Date.parse(item.feedback_until) > now && <div className="student-action-panel">
            <p><strong>{t('Ремонт выполнен: подтвердите результат')}</strong></p>
            <p>{t('Ответьте до {date}.', { date: formatDate(item.feedback_until) })} {t('Осталось {time}.', { time: remainingText(Date.parse(item.feedback_until) - now) })}</p>
            <div className="student-actions">
              <button type="button" disabled={busy} onClick={() => submitStudentAction('fixed', item.id)}>{t('Исправлено')}</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => openDialog({ type: 'reopen', id: item.id })}>{t('Проблема осталась')}</button>
            </div>
          </div>}
        </article>)}
        {!loadFailed && repairs.length === 0 && <EmptyState title={t('Заявок пока нет')} detail={t('Отправленные заявки появятся здесь.')} />}
      </section>}
      {tab === 'profile' && <>
        {profileLoading && <p role="status">{t('Загружаем…')}</p>}
        {!profileLoading && profileError && <button type="button" className="secondary" onClick={loadProfile}>{t('Обновить')}</button>}
        {!profileLoading && !profileError && (profile ? <section className="workflow-card">
          <dl className="detail-list">
            <div><dt>{t('ФИО студента')}</dt><dd>{profile.full_name}</dd></div>
            <div><dt>{t('Код студента')}</dt><dd>{profile.student_code}</dd></div>
            <div><dt>{t('Имя пользователя')}</dt><dd>{profile.username}</dd></div>
          </dl>
          <div className="student-actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => openDialog({ type: 'correction' })}>{t('Запросить исправление данных')}</button>
          </div>
        </section> : <EmptyState title={t('Данные профиля отсутствуют')} />)}
      </>}
      {tab === 'guide' && <section className="card-grid">
        <article className="workflow-card" data-reveal>
          <h2>{t('Потеряли ключ?')}</h2>
          <p>{t('Обратитесь к администратору и сообщите номер шкафчика. Не пытайтесь открыть шкафчик силой.')}</p>
        </article>
        <article className="workflow-card" data-reveal>
          <h2>{t('Забыли PIN?')}</h2>
          <p>{t('Обратитесь к администратору. PIN не хранится и не отображается в системе. Храните PIN в безопасном месте и никому его не сообщайте.')}</p>
        </article>
      </section>}
      </div>
      {dialog?.type === 'report' && <ReportRepairDialog
        assignments={reportableAssignments} lockers={lockers} initialLockerId={dialog.lockerId} busy={busy} error={dialogError}
        onClose={() => setDialog(null)} onSubmit={submitRepair}
      />}
      {dialog && dialog.type !== 'report' && <StudentActionDialog
        type={dialog.type} busy={busy} error={dialogError}
        onClose={() => setDialog(null)}
        onSubmit={(value) => submitStudentAction(dialog.type, dialog.id, value)}
      />}
    </DashboardShell>
  );
}

// Rounds up so the student never sees "0 h" while time is still left.
function remainingText(ms) {
  const hours = Math.max(1, Math.ceil(ms / 3600000));
  if (hours >= 24) return t('{days} дн.', { days: Math.ceil(hours / 24) });
  return t('{hours} ч.', { hours });
}

function StudentActionDialog({ type, busy, error, onClose, onSubmit }) {
  const modal = useRef(null);
  const [value, setValue] = useState('');
  const cancel = type === 'cancel';
  const correction = type === 'correction';
  const normalized = correction ? value.trim().replace(/\s+/g, ' ') : value.trim();
  const title = cancel ? t('Отменить заявку?')
    : correction ? t('Запросить исправление данных') : t('Проблема осталась');

  useEffect(() => {
    const node = modal.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog className="modal student-dialog" ref={modal} aria-labelledby="student-action-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="modal-head"><h2 id="student-action-title">{title}</h2></div>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!busy && (cancel || [...normalized].length >= 5)) onSubmit(normalized);
      }}>
        {cancel ? <p className="form-hint">{t('Заявка будет закрыта, и техник её не получит.')}</p> : <>
          {correction && <p className="form-hint">{t('Администраторы получат ваше сообщение.')}</p>}
          <label>
            {correction ? t('Что нужно исправить?') : t('Что осталось неисправным?')}
            <textarea value={value} onChange={(event) => setValue(event.target.value)}
              required minLength={5} maxLength={correction ? 300 : 1000} rows={4} disabled={busy}
              aria-describedby="student-action-hint" />
          </label>
          <p className="form-hint" id="student-action-hint">{t('Минимум 5 символов.')}</p>
        </>}
        <Feedback error={error} />
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t('Закрыть')}</button>
          <button className="submit" disabled={busy || (!cancel && [...normalized].length < 5)}>
            {busy ? t('Отправляем…') : cancel ? t('Отменить заявку') : t('Отправить')}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ReportRepairDialog({ assignments, lockers, initialLockerId, busy, error, onClose, onSubmit }) {
  const modal = useRef(null);

  useEffect(() => {
    const node = modal.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog className="modal student-dialog" ref={modal} aria-labelledby="report-repair-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="modal-head"><h2 id="report-repair-title">{t('Сообщить о неисправности')}</h2></div>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSubmit(Object.fromEntries(new FormData(event.currentTarget)));
      }}>
        <label>{t('Шкафчик')}
          <select name="locker_id" required disabled={busy} defaultValue={initialLockerId ? String(initialLockerId) : assignments.length === 1 ? String(assignments[0].locker_id) : ''}>
            <option value="" disabled>{t('Выберите шкафчик')}</option>
            {assignments.map((assignment) => <option key={assignment.id} value={assignment.locker_id}>{lockers[assignment.locker_id]?.locker_number || `#${assignment.locker_id}`} · {lockers[assignment.locker_id]?.location || t('Расположение не указано')}</option>)}
          </select>
        </label>
        <label>{t('Описание проблемы')}
          <textarea name="description" required minLength={5} maxLength={2000} rows={4} disabled={busy} placeholder={t('Опишите, что случилось со шкафчиком')} />
        </label>
        <Feedback error={error} />
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t('Закрыть')}</button>
          <button className="submit" disabled={busy}>{busy ? t('Отправляем…') : t('Отправить заявку')}</button>
        </div>
      </form>
    </dialog>
  );
}
