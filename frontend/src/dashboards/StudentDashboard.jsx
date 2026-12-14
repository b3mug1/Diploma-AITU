import React, { useEffect, useMemo, useState } from 'react';
import { listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, StatusBadge } from '../layout/DashboardShell';
import { LockerDoor, lockerTypeName, RepairProgress } from '../ui/locker';
import { useReveal, useSkeleton } from '../ui/motion';
import { Icon } from '../ui/Icon';
import { CardsSkeleton, TableSkeleton } from '../ui/Skeleton';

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
      setError(`Не удалось загрузить личные данные. ${e.message}`);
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
      setNotice(refreshed ? 'Заявка отправлена.' : 'Заявка отправлена, но список не обновился. Нажмите «Обновить».');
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
  const navigation = [{ id: 'home', label: 'Мой шкафчик', icon: 'lockers' }, { id: 'requests', label: 'Мои заявки', icon: 'repairs' }];
  const [tab, setTab] = useState('home');
  const page = useReveal(`${tab}-${skeleton}`);

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      title={tab === 'home' ? 'Мой шкафчик' : 'Мои заявки'}
      subtitle="Просматривайте свои назначения и сообщайте о неисправностях."
      navigation={navigation} activeTab={tab} onTabChange={setTab}
    >
      <Feedback error={error} notice={notice} />
      <div ref={page}>
      <div className="content-toolbar"><span>{loading ? 'Загружаем…' : 'Информация доступна только в вашей учётной записи.'}</span><button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />Обновить</button></div>

      {skeleton && <><CardsSkeleton count={2} height={260} /><TableSkeleton rows={3} /></>}

      {!skeleton && tab === 'home' && <>
        {activeAssignments.length > 0 && <div className="locker-hero">
          {activeAssignments.map((item) => {
            const locker = lockers[item.locker_id];
            return <article className="locker-card" key={item.id} data-reveal>
              <LockerDoor number={locker?.locker_number || `#${item.locker_id}`} type={locker?.locker_type} status={lockersWithOpenReports.has(item.locker_id) ? 'maintenance' : 'occupied'} />
              <div className="locker-info">
                <p>Ваш шкафчик</p>
                <h2>{locker?.locker_number || `#${item.locker_id}`}</h2>
                <dl>
                  <div><dt>Расположение</dt><dd>{locker?.location || 'Не указано'}</dd></div>
                  {locker?.block && <div><dt>Корпус и этаж</dt><dd>{locker.block}, {locker.floor}</dd></div>}
                  <div><dt>Тип</dt><dd>{lockerTypeName(locker?.locker_type)}</dd></div>
                  <div><dt>Назначен</dt><dd>{formatDate(item.started_at)}</dd></div>
                </dl>
              </div>
            </article>;
          })}
        </div>}
        {assignments.length === 0 && <section className="registry" data-reveal><EmptyState title="Назначений пока нет" detail="Администратор назначит шкафчик, когда запись будет готова." /></section>}
        {pastAssignments.length > 0 && <section className="registry" data-reveal>
          <div className="registry-head"><div><h2>История</h2><p>Завершённые назначения шкафчиков.</p></div></div>
          <div className="table-wrap"><table><thead><tr><th>Шкафчик</th><th>Расположение</th><th>Назначен</th><th>Завершён</th></tr></thead><tbody>
            {pastAssignments.map((item) => <tr key={item.id}><td><b>{lockers[item.locker_id]?.locker_number || `#${item.locker_id}`}</b></td><td>{lockers[item.locker_id]?.location || 'Не указано'}</td><td>{formatDate(item.started_at)}</td><td>{formatDate(item.ended_at)}</td></tr>)}
          </tbody></table></div>
        </section>}
        <section className="registry section-gap" data-reveal>
          <div className="registry-head"><div><h2>Сообщить о неисправности</h2><p>Заявку можно отправить для активного назначенного шкафчика.</p></div></div>
          {reportableAssignments.length ? <form className="workflow-form" onSubmit={submitRepair}>
            <label>Шкафчик<select name="locker_id" required defaultValue=""><option value="" disabled>Выберите шкафчик</option>{reportableAssignments.map((assignment) => <option key={assignment.id} value={assignment.locker_id}>{lockers[assignment.locker_id]?.locker_number || `#${assignment.locker_id}`} · {lockers[assignment.locker_id]?.location || 'Расположение не указано'}</option>)}</select></label>
            <label>Описание проблемы<textarea name="description" required minLength={5} maxLength={2000} rows={4} placeholder="Опишите, что случилось со шкафчиком" /></label>
            <button className="submit" disabled={busy}>{busy ? 'Отправляем…' : 'Отправить заявку'}</button>
          </form> : <div className="empty-inline">{activeAssignments.length ? 'По всем активным шкафчикам уже есть открытые заявки.' : 'Для отправки заявки нужен активный шкафчик.'}</div>}
        </section>
      </>}

      {!skeleton && tab === 'requests' && <section className="card-grid">
        {repairs.map((item) => <article className="workflow-card" key={item.id} data-reveal>
          <div className="workflow-card-top"><div><span className="eyebrow">ЗАЯВКА #{item.id}</span><h2>{lockers[item.locker_id]?.locker_number || `Шкафчик #${item.locker_id}`}</h2></div><StatusBadge status={item.status} /></div>
          <p className="workflow-description">{item.description}</p>
          <RepairProgress status={item.status} />
          <dl className="detail-list"><div><dt>Расположение</dt><dd>{lockers[item.locker_id]?.location || 'Не указано'}</dd></div><div><dt>Создана</dt><dd>{formatDate(item.created_at)}</dd></div><div><dt>Результат</dt><dd>{item.resolution || 'Пока не указан'}</dd></div></dl>
        </article>)}
        {!loading && repairs.length === 0 && <EmptyState title="Заявок пока нет" detail="Отправленные заявки появятся здесь." />}
      </section>}
      </div>
    </DashboardShell>
  );
}
