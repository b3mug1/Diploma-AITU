import React, { useEffect, useMemo, useRef, useState } from 'react';
import { importCsv, listAll, request } from '../api/api';
import { DashboardShell, EmptyState, Feedback, formatDate, StatusBadge } from '../layout/DashboardShell';
import { Donut } from '../ui/Donut';
import { Icon } from '../ui/Icon';
import { lockerCapacity, statusColors } from '../ui/locker';
import { LockerMap } from '../ui/LockerMap';
import { CountUp, useSkeleton } from '../ui/motion';
import { CardsSkeleton, TableSkeleton } from '../ui/Skeleton';

const tabs = [
  { id: 'lockers', label: 'Шкафчики', icon: 'lockers' },
  { id: 'students', label: 'Студенты', icon: 'students' },
  { id: 'assignments', label: 'Назначения', icon: 'assignments' },
  { id: 'repairs', label: 'Ремонт', icon: 'repairs' },
  { id: 'users', label: 'Учётные записи', icon: 'users' },
];

const roleNames = { admin: 'Администратор', student: 'Студент', technician: 'Техник' };
const lockerBlocks = ['C1', 'C2', 'C3'];
const lockerFloors = [1, 2, 3];
const lockerTypes = [
  { value: 'small_single_key', label: 'Малый, личный, ключ' },
  { value: 'medium_shared_key', label: 'Средний, общий, ключ (до 2 студентов)' },
  { value: 'medium_shared_pin', label: 'Средний, общий, PIN (до 2 студентов)' },
  { value: 'large_single_pin', label: 'Большой, личный, PIN' },
];
const lockerTypeNames = Object.fromEntries(lockerTypes.map((item) => [item.value, item.label]));
const importColumns = {
  students: 'student_code, full_name',
  lockers: 'locker_number, location (необязательно), block, floor, locker_type (три последние — только вместе)',
};
const initialData = { lockers: [], students: [], assignments: [], repairs: [], users: [] };
const listPaths = {
  lockers: '/lockers',
  students: '/students',
  assignments: '/assignments?active_only=false',
  repairs: '/repairs',
  users: '/users',
};
// Lists a write can change, keyed by the first segment of the request path.
const listsChangedBy = {
  lockers: ['lockers'],
  students: ['students'],
  assignments: ['assignments', 'lockers'],
  repairs: ['repairs', 'lockers'],
  users: ['users'],
};

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать CSV-файл.'));
    reader.readAsText(file, 'utf-8');
  });
}

function lockerLocation(location, block, floor, lockerType) {
  const parts = [location || 'Расположение не указано'];
  if (block) parts.push(`Корпус ${block}`);
  if (floor) parts.push(`${floor} этаж`);
  if (lockerType) parts.push(lockerTypeNames[lockerType] || lockerType);
  return parts.join(' · ');
}

export function AdminDashboard({ user, onLogout, loggingOut }) {
  const [tab, setTab] = useState('lockers');
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [lockerFilter, setLockerFilter] = useState('');
  const [dialog, setDialog] = useState(null);
  const [importErrors, setImportErrors] = useState(null);
  const [selected, setSelected] = useState([]);
  const [view, setView] = useState('table');
  const skeleton = useSkeleton(loading);

  function openDialog(next) {
    setImportErrors(null);
    setError('');
    setNotice('');
    setDialog(next);
  }

  const loadedAll = useRef(false);

  async function load({ quiet = false, only } = {}) {
    // A partial reload is only safe on top of a complete first load.
    const keys = only && loadedAll.current ? only : Object.keys(listPaths);
    if (!quiet) {
      setLoading(true);
      setError('');
    }
    try {
      const rows = await Promise.all(keys.map((key) => listAll(listPaths[key])));
      const next = Object.fromEntries(keys.map((key, index) => [key, rows[index]]));
      setData((current) => ({ ...current, ...next }));
      if (next.assignments) {
        setSelected((current) => current.filter((id) => next.assignments.some((item) => item.id === id && !item.ended_at)));
      }
      if (keys.length === Object.keys(listPaths).length) loadedAll.current = true;
      return true;
    } catch (e) {
      if (!quiet) setError(`Не удалось загрузить данные. ${e.message}`);
      return false;
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function save(path, body, method = 'POST', successMessage = 'Изменения сохранены.') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path, { method, body });
      setDialog(null);
      const refreshed = await load({ only: listsChangedBy[path.split('/')[1]] });
      setNotice(refreshed ? successMessage : `${successMessage} Список не обновился — нажмите «Обновить».`);
    } catch (e) {
      setError(e.message);
      // A conflict usually means the registry changed meanwhile; refresh the
      // available lockers so the confirmation dialog shows current data.
      if (e.status === 409) await load({ quiet: true });
    } finally {
      setBusy(false);
    }
  }

  function buildLocker(values, editing = false) {
    const body = {
      locker_number: values.locker_number.trim(),
      location: values.location.trim() || null,
    };
    const details = [values.block, values.floor, values.locker_type];
    const hasDetails = details.some(Boolean);
    if (hasDetails && !details.every(Boolean)) {
      setError('Корпус, этаж и тип шкафчика указываются вместе.');
      return null;
    }
    if (hasDetails) {
      body.block = values.block;
      body.floor = Number(values.floor);
      body.locker_type = values.locker_type;
    } else if (editing) {
      body.block = null;
      body.floor = null;
      body.locker_type = null;
    }
    return body;
  }

  async function submitImport(entity, file) {
    setBusy(true);
    setError('');
    setNotice('');
    setImportErrors(null);
    try {
      const csv = await readFileText(file);
      const result = await importCsv(entity, csv);
      setDialog(null);
      const refreshed = await load({ only: listsChangedBy[entity] });
      setNotice(`Импортировано записей: ${result?.created ?? 0}.${refreshed ? '' : ' Список не обновился — нажмите «Обновить».'}`);
    } catch (e) {
      setImportErrors(Array.isArray(e.detail?.errors) ? e.detail.errors : null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitDialog(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (dialog === 'lockers') {
      const body = buildLocker(values);
      if (body) await save('/lockers', body);
    } else if (dialog === 'students') {
      values.student_code = values.student_code.trim();
      values.full_name = values.full_name.trim();
      await save('/students', values);
    } else if (dialog?.type === 'edit-locker') {
      const body = buildLocker(values, true);
      if (body) await save(`/lockers/${dialog.locker.id}`, body, 'PATCH');
    } else if (dialog?.type === 'edit-student') {
      await save(`/students/${dialog.student.id}`, {
        full_name: values.full_name.trim(),
        student_code: values.student_code.trim(),
      }, 'PATCH');
    } else if (dialog?.type === 'transfer-assignment') {
      if (!values.target_locker_id) {
        setError('Выберите свободный шкафчик для переноса.');
        return;
      }
      await save(
        `/assignments/${dialog.assignment.id}/transfer`,
        { target_locker_id: Number(values.target_locker_id) },
        'POST',
        'Назначение перенесено.',
      );
    } else if (dialog?.type === 'end-bulk') {
      const ids = dialog.assignmentIds;
      if (!ids.length) return;
      await save(
        '/assignments/end-bulk',
        { assignment_ids: ids },
        'POST',
        `Завершено назначений: ${ids.length}.`,
      );
    } else if (dialog?.type === 'import-csv') {
      const file = event.currentTarget.elements?.file?.files?.[0] ?? values.file;
      if (!file || !file.size) {
        setError('Выберите CSV-файл.');
        return;
      }
      await submitImport(dialog.entity, file);
    } else if (dialog === 'assignments') {
      await save('/assignments', { student_id: Number(values.student_id), locker_id: Number(values.locker_id) });
    } else if (dialog === 'users') {
      const body = { username: values.username.trim(), password: values.password, role: values.role };
      if (values.role === 'student') body.student_id = Number(values.student_id);
      await save('/users', body);
    } else if (dialog?.type === 'assign-repair') {
      await save(`/repairs/${dialog.repair.id}/assign`, { technician_id: Number(values.technician_id) });
    } else if (dialog?.type === 'cancel-repair') {
      await save(`/repairs/${dialog.repair.id}/status`, { status: 'cancelled', resolution: values.resolution.trim() }, 'PATCH');
    } else if (dialog?.type === 'reset-password') {
      if (values.new_password !== values.confirm_password) {
        setError('Новые пароли не совпадают.');
        return;
      }
      await save(`/users/${dialog.account.id}/reset-password`, { new_password: values.new_password });
    }
  }

  async function deactivate(account) {
    if (account.id === user.id) return;
    if (!window.confirm(`Отключить учётную запись «${account.username}»?`)) return;
    await save(`/users/${account.id}/deactivate`, undefined);
  }

  function toggleSelected(id) {
    setSelected((current) => (
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    ));
  }

  function toggleSelectedPage() {
    const ids = selectableAssignments.map((item) => item.id);
    setSelected((current) => (
      ids.every((id) => current.includes(id))
        ? current.filter((id) => !ids.includes(id))
        : [...new Set([...current, ...ids])]
    ));
  }

  const lockerById = useMemo(() => Object.fromEntries(data.lockers.map((item) => [item.id, item])), [data.lockers]);
  const studentById = useMemo(() => Object.fromEntries(data.students.map((item) => [item.id, item])), [data.students]);
  const userById = useMemo(() => Object.fromEntries(data.users.map((item) => [item.id, item])), [data.users]);
  const activeAssignments = data.assignments.filter((item) => !item.ended_at);
  const activeRepairs = data.repairs.filter((item) => ['open', 'assigned', 'in_progress'].includes(item.status));
  // Indexed once per render so table rows do not rescan the whole lists.
  const assignmentsByStudent = new Map();
  activeAssignments.forEach((item) => assignmentsByStudent.set(item.student_id, (assignmentsByStudent.get(item.student_id) || 0) + 1));
  const assignedLockerIds = new Set(activeAssignments.map((item) => item.locker_id));
  const repairLockerIds = new Set(activeRepairs.map((item) => item.locker_id));
  const availableLockers = data.lockers.filter((item) => item.status === 'available' && !repairLockerIds.has(item.id));
  const activeTechnicians = data.users.filter((item) => item.role === 'technician' && item.is_active);

  const rows = (data[tab] || []).filter((item) => {
    if (tab === 'lockers' && lockerFilter && item.status !== lockerFilter) return false;
    let text = '';
    if (tab === 'lockers') text = `${item.locker_number} ${item.location || ''}`;
    if (tab === 'students') text = `${item.full_name} ${item.student_code}`;
    if (tab === 'assignments') text = `${studentById[item.student_id]?.full_name || ''} ${lockerById[item.locker_id]?.locker_number || ''}`;
    if (tab === 'repairs') text = `${item.description} ${lockerById[item.locker_id]?.locker_number || ''} ${item.status}`;
    if (tab === 'users') text = `${item.username} ${item.role}`;
    return text.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  });

  const selectableAssignments = tab === 'assignments' ? rows.filter((item) => !item.ended_at) : [];
  const allSelected = selectableAssignments.length > 0 && selectableAssignments.every((item) => selected.includes(item.id));

  const title = tabs.find((item) => item.id === tab)?.label || 'Шкафчики';
  const showMap = tab === 'lockers' && view === 'map';
  const places = data.lockers.reduce((sum, item) => sum + lockerCapacity(item.locker_type), 0);
  const countBy = (list, status) => list.filter((item) => item.status === status).length;
  const lockerSegments = [
    ['available', 'Свободные'], ['occupied', 'Занятые'], ['maintenance', 'В ремонте'], ['out_of_service', 'Недоступные'],
  ].map(([status, label]) => ({ label, value: countBy(data.lockers, status), color: statusColors[status] }));
  const placeSegments = [
    { label: 'Занято мест', value: activeAssignments.length, color: statusColors.occupied },
    { label: 'Свободно мест', value: Math.max(places - activeAssignments.length, 0), color: statusColors.available },
  ];
  const repairSegments = [
    ['Новые и назначенные', ['open', 'assigned'], statusColors.maintenance],
    ['В работе', ['in_progress'], statusColors.occupied],
    ['Решены', ['resolved'], statusColors.available],
    ['Отменены', ['cancelled'], statusColors.out_of_service],
  ].map(([label, statuses, color]) => ({ label, color, value: data.repairs.filter((item) => statuses.includes(item.status)).length }));
  const createLabel = { lockers: 'Добавить шкафчик', students: 'Добавить студента', assignments: 'Назначить шкафчик', users: 'Создать аккаунт' };

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      greeting={tab === 'lockers'}
      title={title} subtitle="Администрирование реестров, назначений и заявок на ремонт."
      navigation={tabs} activeTab={tab} onTabChange={(next) => { setTab(next); setSearch(''); setSelected([]); }}
    >
      <section className="stats" aria-label="Сводка реестра">
        {[
          ['Шкафчиков', data.lockers.length, 'Всего в реестре', 'lockers', '#1b6ef3'],
          ['Свободны', countBy(data.lockers, 'available'), 'Доступны для назначения', 'check', '#12a150'],
          ['Активные назначения', activeAssignments.length, 'Сейчас используются', 'assignments', '#0d0e12'],
          ['Заявки в работе', activeRepairs.length, 'Открытые и назначенные', 'repairs', '#d97706'],
        ].map(([label, value, hint, icon, tone]) => (
          <article key={label} data-reveal style={{ '--tone': tone }}><div className="stat-label">{label}<span className="stat-icon"><Icon name={icon} /></span></div><strong>{skeleton ? '—' : <CountUp value={value} />}</strong><small>{hint}</small></article>
        ))}
      </section>

      {tab === 'lockers' && (skeleton ? <CardsSkeleton /> : data.lockers.length > 0 && <div className="charts">
        <Donut title="Статусы шкафчиков" caption="шкафчиков" segments={lockerSegments} />
        <Donut title="Загрузка мест" caption="мест" segments={placeSegments} />
        <Donut title="Заявки на ремонт" caption="заявок" segments={repairSegments} />
      </div>)}

      <Feedback error={error} notice={notice} />

      <section className="registry" data-reveal>
        <div className="registry-head">
          <div><h2>{title}</h2><p>Данные обновляются из защищённого API.</p></div>
          <div className="head-actions">
            {tab === 'lockers' && <div className="segmented" role="group" aria-label="Вид реестра">
              <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Icon name="table" size={16} />Таблица</button>
              <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}><Icon name="grid" size={16} />Карта</button>
            </div>}
            <button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />Обновить</button>
            {createLabel[tab] && <button disabled={loading || busy} onClick={() => openDialog(tab)}>+ {createLabel[tab]}</button>}
            {(tab === 'lockers' || tab === 'students') && <button className="secondary" disabled={loading || busy} onClick={() => openDialog({ type: 'import-csv', entity: tab })}>Импорт CSV</button>}
            {tab === 'assignments' && <button className="secondary danger-text" disabled={loading || busy || selected.length === 0} onClick={() => openDialog({ type: 'end-bulk', assignmentIds: selected })}>Завершить выбранные{selected.length > 0 ? ` (${selected.length})` : ''}</button>}
          </div>
        </div>
        <div className="toolbar">
          <label className="search"><Icon name="search" size={16} /><input aria-label="Поиск" placeholder="Поиск…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          {tab === 'lockers' && <select aria-label="Фильтр по статусу" value={lockerFilter} onChange={(e) => setLockerFilter(e.target.value)}><option value="">Все статусы</option><option value="available">Свободен</option><option value="occupied">Занят</option><option value="maintenance">На ремонте</option><option value="out_of_service">Недоступен</option></select>}
          <span className="count">{rows.length} записей</span>
        </div>
        {skeleton ? <TableSkeleton /> : showMap ? (rows.length > 0 && <LockerMap lockers={rows} assignments={activeAssignments} studentById={studentById}
          onEdit={(locker) => openDialog({ type: 'edit-locker', locker })} />) : <div className="table-wrap">
          {tab === 'lockers' && <table><thead><tr><th>Шкафчик</th><th>Расположение</th><th>Статус</th><th>Изменить статус</th><th>Действия</th></tr></thead><tbody>
            {rows.map((item) => <tr key={item.id}><td><b>{item.locker_number}</b></td><td>{lockerLocation(item.location, item.block, item.floor, item.locker_type)}</td><td><StatusBadge status={item.status} /></td><td><select aria-label={`Статус ${item.locker_number}`} value={item.status} disabled={busy || loading || assignedLockerIds.has(item.id)} onChange={(e) => save(`/lockers/${item.id}/status`, { status: e.target.value }, 'PATCH')}><option value="available">Свободен</option><option value="occupied">Занят</option><option value="maintenance">На ремонте</option><option value="out_of_service">Недоступен</option></select></td><td className="action-cell"><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'edit-locker', locker: item })}>Изменить</button></td></tr>)}
          </tbody></table>}
          {tab === 'students' && <table><thead><tr><th>Студент</th><th>Код</th><th>Активные шкафчики</th><th>Действия</th></tr></thead><tbody>
            {rows.map((item) => <tr key={item.id}><td><b>{item.full_name}</b></td><td>{item.student_code}</td><td>{assignmentsByStudent.get(item.id) || 0}</td><td className="action-cell"><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'edit-student', student: item })}>Изменить</button></td></tr>)}
          </tbody></table>}
          {tab === 'assignments' && <table><thead><tr><th className="select-cell"><input type="checkbox" aria-label="Выбрать все активные назначения" checked={allSelected} disabled={busy || selectableAssignments.length === 0} onChange={toggleSelectedPage} /></th><th>Шкафчик</th><th>Студент</th><th>Дата начала</th><th>Состояние</th><th></th></tr></thead><tbody>
            {rows.map((item) => <tr key={item.id}><td className="select-cell">{item.ended_at ? '—' : <input type="checkbox" aria-label={`Выбрать назначение #${item.id}`} checked={selected.includes(item.id)} disabled={busy} onChange={() => toggleSelected(item.id)} />}</td><td><b>{lockerById[item.locker_id]?.locker_number || `#${item.locker_id}`}</b></td><td>{studentById[item.student_id]?.full_name || `#${item.student_id}`}</td><td>{formatDate(item.started_at)}</td><td><span className={`badge ${item.ended_at ? '' : 'status-occupied'}`}>{item.ended_at ? 'Завершено' : 'Активно'}</span></td><td className="action-cell">{!item.ended_at && <><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'transfer-assignment', assignment: item })}>Передать</button><button className="text-button danger-text" disabled={busy} onClick={() => save(`/assignments/${item.id}/end`)}>Завершить</button></>}</td></tr>)}
          </tbody></table>}
          {tab === 'repairs' && <table><thead><tr><th>Заявка</th><th>Шкафчик</th><th>Описание</th><th>Заявитель</th><th>Техник</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
            {rows.map((item) => <tr key={item.id}><td>#{item.id}<small className="table-subtext">{formatDate(item.created_at)}</small></td><td>{lockerById[item.locker_id]?.locker_number || `#${item.locker_id}`}</td><td className="description-cell">{item.description}</td><td>{userById[item.reporter_id]?.username || `#${item.reporter_id}`}</td><td>{userById[item.technician_id]?.username || 'Не назначен'}</td><td><StatusBadge status={item.status} /></td><td className="action-cell">{['open', 'assigned'].includes(item.status) && activeTechnicians.length > 0 && <button className="text-button" disabled={busy} onClick={() => setDialog({ type: 'assign-repair', repair: item })}>{item.technician_id ? 'Переназначить' : 'Назначить'}</button>}{['open', 'assigned', 'in_progress'].includes(item.status) && <button className="text-button danger-text" disabled={busy} onClick={() => setDialog({ type: 'cancel-repair', repair: item })}>Закрыть</button>}</td></tr>)}
          </tbody></table>}
          {tab === 'users' && <table><thead><tr><th>Пользователь</th><th>Роль</th><th>Связанный студент</th><th>Статус</th><th></th></tr></thead><tbody>
            {rows.map((item) => <tr key={item.id}><td><b>{item.username}</b></td><td>{roleNames[item.role] || item.role}</td><td>{item.student_id ? studentById[item.student_id]?.full_name || `#${item.student_id}` : '—'}</td><td><span className={`badge ${item.is_active ? 'status-available' : 'status-out_of_service'}`}>{item.is_active ? 'Активна' : 'Отключена'}</span></td><td className="action-cell">{item.id !== user.id && <><button className="text-button" disabled={busy} onClick={() => setDialog({ type: 'reset-password', account: item })}>Сбросить пароль</button>{item.is_active ? <button className="text-button danger-text" disabled={busy} onClick={() => deactivate(item)}>Отключить</button> : <button className="text-button" disabled={busy} onClick={() => save(`/users/${item.id}/activate`)}>Включить</button>}</>}</td></tr>)}
          </tbody></table>}
        </div>}
        {!skeleton && rows.length === 0 && <EmptyState title={search ? 'Совпадений нет' : 'Записей пока нет'} detail={search ? 'Измените поисковый запрос.' : 'Добавьте первую запись или обновите список.'} />}
      </section>

      {dialog && <AdminDialog
        dialog={dialog} data={data} user={user} availableLockers={availableLockers}
        activeTechnicians={activeTechnicians} busy={busy} error={error} importErrors={importErrors}
        onClose={() => setDialog(null)} onSubmit={submitDialog}
      />}
    </DashboardShell>
  );
}

function LockerFields({ locker = {} }) {
  return <>
    <label>Номер шкафчика<input name="locker_number" required maxLength={64} defaultValue={locker.locker_number || ''} placeholder="Например, A-101" /></label>
    <label>Расположение<input name="location" maxLength={200} defaultValue={locker.location || ''} placeholder="Корпус A, 1 этаж" /></label>
    <label>Корпус<select name="block" defaultValue={locker.block || ''}><option value="">Не указан</option>{lockerBlocks.map((block) => <option key={block} value={block}>{block}</option>)}</select></label>
    <label>Этаж<select name="floor" defaultValue={locker.floor ?? ''}><option value="">Не указан</option>{lockerFloors.map((floor) => <option key={floor} value={floor}>{floor}</option>)}</select></label>
    <label>Тип шкафчика<select name="locker_type" defaultValue={locker.locker_type || ''}><option value="">Не указан</option>{lockerTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
    <p className="form-hint">Корпус, этаж и тип указываются вместе либо не указываются вовсе. Общие шкафчики вмещают до двух студентов.</p>
  </>;
}

function AdminDialog({ dialog, data, user, availableLockers, activeTechnicians, busy, error, importErrors, onClose, onSubmit }) {
  const [role, setRole] = useState('student');
  const isRepair = typeof dialog === 'object';
  const lockerName = (id) => data.lockers.find((item) => item.id === id)?.locker_number || `#${id}`;
  const studentName = (id) => data.students.find((item) => item.id === id)?.full_name || `#${id}`;
  const transferAssignment = dialog?.type === 'transfer-assignment' ? dialog.assignment : null;
  const transferTargets = transferAssignment
    ? availableLockers.filter((item) => item.id !== transferAssignment.locker_id)
    : [];
  const bulkAssignments = dialog?.type === 'end-bulk'
    ? dialog.assignmentIds.map((id) => data.assignments.find((item) => item.id === id)).filter(Boolean)
    : [];
  let title = { lockers: 'Новый шкафчик', students: 'Новый студент', assignments: 'Назначить шкафчик', users: 'Создать учётную запись' }[dialog];
  if (dialog?.type === 'edit-locker') title = `Изменить шкафчик: ${dialog.locker.locker_number}`;
  if (dialog?.type === 'edit-student') title = `Изменить студента: ${dialog.student.full_name}`;
  if (dialog?.type === 'import-csv') title = dialog.entity === 'students' ? 'Импорт студентов из CSV' : 'Импорт шкафчиков из CSV';
  if (dialog?.type === 'assign-repair') title = `Назначить технику · заявка #${dialog.repair.id}`;
  if (dialog?.type === 'cancel-repair') title = `Закрыть заявку #${dialog.repair.id}`;
  if (dialog?.type === 'reset-password') title = `Сбросить пароль: ${dialog.account.username}`;
  if (dialog?.type === 'transfer-assignment') title = `Передать назначение · шкафчик ${lockerName(transferAssignment.locker_id)}`;
  if (dialog?.type === 'end-bulk') title = 'Завершить выбранные назначения';
  const isConfirmation = dialog?.type === 'transfer-assignment' || dialog?.type === 'end-bulk';

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="modal">
        <div className="modal-head"><h2 id="dialog-title">{title}</h2><button type="button" className="secondary close-button" aria-label="Закрыть" onClick={onClose}>×</button></div>
        <form onSubmit={onSubmit}>
          {error && <p className="alert" role="alert">{error}</p>}
          {dialog === 'lockers' && <LockerFields />}
          {dialog?.type === 'edit-locker' && <LockerFields locker={dialog.locker} />}
          {dialog === 'students' && <><label>ФИО студента<input name="full_name" required maxLength={200} /></label><label>Код студента<input name="student_code" required maxLength={64} /></label></>}
          {dialog?.type === 'edit-student' && <><label>ФИО студента<input name="full_name" required maxLength={200} defaultValue={dialog.student.full_name} /></label><label>Код студента<input name="student_code" required maxLength={64} defaultValue={dialog.student.student_code} /></label></>}
          {dialog === 'assignments' && <><label>Студент<select name="student_id" required defaultValue=""><option value="" disabled>Выберите студента</option>{data.students.map((item) => <option key={item.id} value={item.id}>{item.full_name} · {item.student_code}</option>)}</select></label><label>Свободный шкафчик<select name="locker_id" required defaultValue=""><option value="" disabled>Выберите шкафчик</option>{availableLockers.map((item) => <option key={item.id} value={item.id}>{item.locker_number} · {item.location || 'Расположение не указано'}</option>)}</select></label>{(!data.students.length || !availableLockers.length) && <p className="form-hint">Для назначения нужен студент и свободный шкафчик.</p>}</>}
          {dialog === 'users' && <><label>Имя пользователя<input name="username" required minLength={1} maxLength={64} pattern="[A-Za-z0-9_.-]+" /></label><label>Пароль<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><small className="form-hint">Минимум 12 символов.</small></label><label>Роль<select name="role" value={role} onChange={(e) => setRole(e.target.value)}><option value="student">Студент</option><option value="technician">Техник</option><option value="admin">Администратор</option></select></label>{role === 'student' && <label>Связать со студентом<select name="student_id" required defaultValue=""><option value="" disabled>Выберите запись студента</option>{data.students.filter((student) => !data.users.some((account) => account.student_id === student.id)).map((student) => <option key={student.id} value={student.id}>{student.full_name} · {student.student_code}</option>)}</select></label>}</>}
          {dialog?.type === 'assign-repair' && <label>Техник<select name="technician_id" required defaultValue={dialog.repair.technician_id || ''}><option value="" disabled>Выберите техника</option>{activeTechnicians.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}</select></label>}
          {dialog?.type === 'cancel-repair' && <><p className="form-hint">Укажите причину закрытия заявки.</p><label>Причина<textarea name="resolution" required minLength={3} maxLength={2000} rows={4} /></label></>}
          {dialog?.type === 'reset-password' && <><p className="form-hint">Все действующие сеансы пользователя завершатся.</p><label>Новый пароль<input name="new_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label><label>Повторите пароль<input name="confirm_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label></>}
          {dialog?.type === 'import-csv' && <>
            <p className="form-hint">UTF-8, не более 1 МБ и 1000 строк. Колонки: {importColumns[dialog.entity]}. Импорт только создаёт записи: при любой ошибке не сохраняется ни одна строка.</p>
            <label>CSV-файл<input name="file" type="file" accept=".csv,text/csv" /></label>
            {importErrors?.length > 0 && <div className="import-errors">
              <table><caption>Ошибки импорта</caption><thead><tr><th>Строка</th><th>Поле</th><th>Ошибка</th></tr></thead>
                <tbody>{importErrors.map((item, index) => <tr key={`${item.row}-${item.field}-${index}`}><td>{item.row}</td><td>{item.field}</td><td>{item.message}</td></tr>)}</tbody></table>
            </div>}
          </>}
          {dialog?.type === 'transfer-assignment' && <>
            <p className="form-hint">Студент: {studentName(transferAssignment.student_id)}. Текущий шкафчик: {lockerName(transferAssignment.locker_id)}. Текущее назначение завершится, для нового шкафчика будет создано новое.</p>
            <label>Новый свободный шкафчик<select name="target_locker_id" required defaultValue=""><option value="" disabled>Выберите шкафчик</option>{transferTargets.map((item) => <option key={item.id} value={item.id}>{item.locker_number} · {item.location || 'Расположение не указано'}</option>)}</select></label>
            {transferTargets.length === 0 && <p className="form-hint">Свободных шкафчиков нет. Освободите шкафчик или завершите текущее назначение.</p>}
          </>}
          {dialog?.type === 'end-bulk' && <>
            <p className="form-hint">Будут завершены выбранные назначения: {bulkAssignments.length}. Шкафчики освободятся, действие нельзя отменить.</p>
            <ul className="confirm-list">
              {bulkAssignments.map((item) => <li key={item.id}><span>{studentName(item.student_id)}</span><b>{lockerName(item.locker_id)}</b></li>)}
            </ul>
          </>}
          {dialog === 'assignments' && (!data.students.length || !availableLockers.length) ? <button className="submit" disabled>Нет данных для назначения</button> : isConfirmation ? <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>Отмена</button>
            <button className="submit" disabled={busy || (dialog.type === 'transfer-assignment' && transferTargets.length === 0)}>{busy ? 'Сохраняем…' : dialog.type === 'transfer-assignment' ? 'Подтвердить перенос' : 'Подтвердить завершение'}</button>
          </div> : <button className="submit" disabled={busy || (isRepair && dialog.type === 'assign-repair' && !activeTechnicians.length)}>{busy ? 'Сохраняем…' : dialog?.type === 'import-csv' ? 'Импортировать' : 'Сохранить'}</button>}
        </form>
      </section>
    </div>
  );
}
