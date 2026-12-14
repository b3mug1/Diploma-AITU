import React, { useEffect, useMemo, useRef, useState } from 'react';
import { listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, StatusBadge } from '../layout/DashboardShell';
import { LockerDoor, lockerTypeName, RepairProgress } from '../ui/locker';
import { motionEnabled, useReveal, useSkeleton } from '../ui/motion';
import { Icon } from '../ui/Icon';
import { CardsSkeleton, TableSkeleton } from '../ui/Skeleton';
import { serverText, t } from '../i18n/i18n';

export function StudentDashboard({ user, onLogout, loggingOut }) {
  const [assignments, setAssignments] = useState([]);
  const [repairs, setRepairs] = useState([]);
  const [lockers, setLockers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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
      return true;
    } catch (e) {
      setError(`${t('Не удалось загрузить личные данные.')} ${serverText(e.message)}`);
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function submitRepair(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request('/repairs', {
        method: 'POST',
        body: { locker_id: Number(values.locker_id), description: values.description.trim() },
      });
      form.reset();
      const refreshed = await load(lockers);
      setNotice(refreshed ? t('Заявка отправлена.') : t('Заявка отправлена, но список не обновился. Нажмите «Обновить».'));
    } catch (e) {
      setError(e.message);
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
  const reportableAssignments = activeAssignments.filter((item) => !lockersWithOpenReports.has(item.locker_id));
  const navigation = [{ id: 'home', label: t('Мой шкафчик'), icon: 'lockers' }, { id: 'requests', label: t('Мои заявки'), icon: 'repairs' }];
  const [tab, setTab] = useState('home');
  const page = useReveal(`${tab}-${skeleton}`);
  const report = useRef(null);

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      title={tab === 'home' ? t('Мой шкафчик') : t('Мои заявки')}
      greeting={tab === 'home'}
      subtitle={loading ? t('Загружаем ваши данные…') : t('Активных шкафчиков: {lockers}. Открытых заявок: {repairs}.', { lockers: activeAssignments.length, repairs: lockersWithOpenReports.size })}
      navigation={navigation} activeTab={tab} onTabChange={setTab}
    >
      <Feedback error={error} notice={notice} />
      <div ref={page}>
      <div className="content-toolbar"><span>{loading ? t('Загружаем…') : t('Информация доступна только в вашей учётной записи.')}</span><button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />{t('Обновить')}</button></div>

      {skeleton && <><CardsSkeleton count={2} height={260} /><TableSkeleton rows={3} /></>}

      {!skeleton && tab === 'home' && <>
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
                  {locker?.block && <div><dt>{t('Корпус')}</dt><dd>{locker.block}</dd></div>}
                  {locker?.floor && <div><dt>{t('Этаж')}</dt><dd>{locker.floor}</dd></div>}
                  <div><dt>{t('Назначен')}</dt><dd>{formatDate(item.started_at)}</dd></div>
                </dl>
              </div>
            </article>;
          })}
          {reportableAssignments.length > 0 && <article className="banner" data-reveal>
            <div><p>{t('Что-то сломалось?')}</p><h2>{t('Сообщите о неисправности')}</h2><span>{t('Техник увидит заявку, а вы — ход ремонта.')}</span>
              <button type="button" onClick={() => report.current?.scrollIntoView({ behavior: motionEnabled() ? 'smooth' : 'auto' })}>{t('Заполнить заявку')}</button></div>
            <div className="banner-art" aria-hidden="true"><LockerDoor number="2" status="available" type="medium_shared_pin" /><LockerDoor number="3" status="maintenance" type="medium_shared_pin" open /></div>
          </article>}
        </div>}
        {assignments.length === 0 && <section className="registry" data-reveal><EmptyState title={t('Назначений пока нет')} detail={t('Администратор назначит шкафчик, когда запись будет готова.')} /></section>}
        {pastAssignments.length > 0 && <section className="registry" data-reveal>
          <div className="registry-head"><div><h2>{t('История')}</h2><p>{t('Завершённые назначения шкафчиков.')}</p></div></div>
          <div className="table-wrap"><table><thead><tr><th>{t('Шкафчик')}</th><th>{t('Расположение')}</th><th>{t('Назначен')}</th><th>{t('Завершён')}</th></tr></thead><tbody>
            {pastAssignments.map((item) => <tr key={item.id}><td><b>{lockers[item.locker_id]?.locker_number || `#${item.locker_id}`}</b></td><td>{lockers[item.locker_id]?.location || t('Не указано')}</td><td>{formatDate(item.started_at)}</td><td>{formatDate(item.ended_at)}</td></tr>)}
          </tbody></table></div>
        </section>}
        <section className="registry section-gap" ref={report} data-reveal>
          <div className="registry-head"><div><h2>{t('Сообщить о неисправности')}</h2><p>{t('Заявку можно отправить для активного назначенного шкафчика.')}</p></div></div>
          {reportableAssignments.length ? <form className="workflow-form" onSubmit={submitRepair}>
            <label>{t('Шкафчик')}<select name="locker_id" required defaultValue=""><option value="" disabled>{t('Выберите шкафчик')}</option>{reportableAssignments.map((assignment) => <option key={assignment.id} value={assignment.locker_id}>{lockers[assignment.locker_id]?.locker_number || `#${assignment.locker_id}`} · {lockers[assignment.locker_id]?.location || t('Расположение не указано')}</option>)}</select></label>
            <label>{t('Описание проблемы')}<textarea name="description" required minLength={5} maxLength={2000} rows={4} placeholder={t('Опишите, что случилось со шкафчиком')} /></label>
            <button className="submit" disabled={busy}>{busy ? t('Отправляем…') : t('Отправить заявку')}</button>
          </form> : <div className="empty-inline">{activeAssignments.length ? t('По всем активным шкафчикам уже есть открытые заявки.') : t('Для отправки заявки нужен активный шкафчик.')}</div>}
        </section>
      </>}

      {!skeleton && tab === 'requests' && <section className="card-grid">
        {repairs.map((item) => <article className="workflow-card" key={item.id} data-reveal>
          <div className="workflow-card-top"><div><span className="eyebrow">{t('ЗАЯВКА #{id}', { id: item.id })}</span><h2>{lockers[item.locker_id]?.locker_number || t('Шкафчик #{id}', { id: item.locker_id })}</h2></div><StatusBadge status={item.status} /></div>
          <p className="workflow-description">{item.description}</p>
          <RepairProgress status={item.status} created={formatDate(item.created_at)} updated={item.updated_at && formatDate(item.updated_at)} />
          <dl className="detail-list"><div><dt>{t('Расположение')}</dt><dd>{lockers[item.locker_id]?.location || t('Не указано')}</dd></div><div><dt>{t('Создана')}</dt><dd>{formatDate(item.created_at)}</dd></div><div><dt>{t('Результат')}</dt><dd>{item.resolution || t('Пока не указан')}</dd></div></dl>
        </article>)}
        {!loading && repairs.length === 0 && <EmptyState title={t('Заявок пока нет')} detail={t('Отправленные заявки появятся здесь.')} />}
      </section>}
      </div>
    </DashboardShell>
  );
}
