import React, { useEffect, useMemo, useRef, useState } from 'react';
import { exportCsv, importCsv, listAll, request } from '../api/api';
import { QrSheetDialog } from '../ui/QrSheetDialog';
import { DashboardShell, EmptyState, Feedback, formatDate, formatDay, StatusBadge } from '../layout/DashboardShell';
import { Donut } from '../ui/Donut';
import { Icon } from '../ui/Icon';
import { lockerCapacity, statusColors } from '../ui/locker';
import { LockerMap } from '../ui/LockerMap';
import { CountUp, useScrollIntoView, useSkeleton } from '../ui/motion';
import { CardsSkeleton, TableSkeleton } from '../ui/Skeleton';
import { serverText, t } from '../i18n/i18n';
import { useRouteTab } from '../routing';
import { AttentionPanel } from '../ui/AttentionPanel';

import { PAGE_SIZE, Pagination } from '../ui/Pagination';
import { issueStudentAccounts } from '../api/studentAccounts';

const tabs = [
  { id: 'lockers', label: 'Шкафчики', icon: 'lockers' },
  { id: 'students', label: 'Студенты', icon: 'students' },
  { id: 'assignments', label: 'Назначения', icon: 'assignments' },
  { id: 'repairs', label: 'Ремонт', icon: 'repairs' },
  { id: 'users', label: 'Учётные записи', icon: 'users' },
];

const isOverdue = (assignment) => !assignment.ended_at && Boolean(assignment.due_date) && new Date(`${assignment.due_date}T23:59:59`) < new Date();
const isReturned = (repair) => Boolean(repair.reopen_comment) && ['open', 'assigned', 'in_progress'].includes(repair.status);
// Work waiting for someone first, oldest first; the rest after, newest first.
const repairOrder = { open: 0, assigned: 1, in_progress: 2 };
function byUrgency(list, tab) {
  if (tab === 'repairs') {
    return [...list].sort((a, b) => {
      const rank = (item) => (isReturned(item) ? -1 : repairOrder[item.status] ?? 3);
      const active = rank(a) < 3 && rank(b) < 3;
      return rank(a) - rank(b) || (active ? Date.parse(a.created_at) - Date.parse(b.created_at) : Date.parse(b.created_at) - Date.parse(a.created_at));
    });
  }
  if (tab === 'assignments') {
    const rank = (item) => (isOverdue(item) ? 0 : item.ended_at ? 2 : 1);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }
  return list;
}

const roleNames = { admin: 'Администратор', student: 'Студент', technician: 'Техник' };
const lockerTypes = [
  { value: 'small_single_key', label: 'Малый, личный, ключ' },
  { value: 'medium_shared_key', label: 'Средний, общий, ключ (до 2 студентов)' },
  { value: 'medium_shared_pin', label: 'Средний, общий, PIN (до 2 студентов)' },
  { value: 'large_single_pin', label: 'Большой, личный, PIN' },
];
const lockerTypeNames = Object.fromEntries(lockerTypes.map((item) => [item.value, item.label]));
const benefitCategories = [
  { value: 'orphan', label: 'Сирота' },
  { value: 'disability', label: 'Инвалидность' },
  { value: 'large_family', label: 'Многодетная семья' },
  { value: 'other', label: 'Другая льгота' },
];
const benefitNames = Object.fromEntries(benefitCategories.map((item) => [item.value, item.label]));
const allocationReasons = { benefit: 'Льготник', gpa: 'Высокий GPA', activist: 'Активный студент', general: 'Общая очередь' };

function studentPriority(student) {
  const parts = [];
  if (student.benefit_category) parts.push(t(benefitNames[student.benefit_category] || student.benefit_category));
  if (student.gpa !== null && student.gpa !== undefined) parts.push(`GPA ${Number(student.gpa).toFixed(2)}`);
  if (student.is_activist) parts.push(t('Активный студент'));
  return parts.join(' · ') || '—';
}

function buildStudent(values) {
  return {
    full_name: values.full_name.trim(),
    student_code: values.student_code.trim(),
    benefit_category: values.benefit_category || null,
    gpa: values.gpa === undefined || values.gpa === '' ? null : Number(values.gpa),
    is_activist: values.is_activist === 'on',
  };
}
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
const exportPaths = {
  lockers: '/lockers/export',
  students: '/students/export',
  assignments: '/assignments/export?active_only=false',
};
// Lists a write can change, keyed by the first segment of the request path.
const listsChangedBy = {
  lockers: ['lockers'],
  students: ['students'],
  assignments: ['assignments', 'lockers'],
  repairs: ['repairs', 'lockers'],
  users: ['users'],
  allocations: ['assignments', 'lockers'],
};

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(t('Не удалось прочитать CSV-файл.')));
    reader.readAsText(file, 'utf-8');
  });
}

function lockerLocation(location, block, floor, lockerType) {
  const parts = [location || t('Расположение не указано')];
  if (block) parts.push(block);
  if (floor !== null && floor !== undefined) parts.push(t('{floor} этаж', { floor }));
  if (lockerType) parts.push(t(lockerTypeNames[lockerType] || lockerType));
  return parts.join(' · ');
}

export function AdminDashboard({ user, onLogout, loggingOut }) {
  const [tab, setTab] = useRouteTab(tabs.map((item) => item.id), 'lockers');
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
  const [page, setPage] = useState(1);
  const [registry, revealRegistry] = useScrollIntoView();

  useEffect(() => { setSearch(scannedSearch.current); scannedSearch.current = ''; setSelected([]); }, [tab]);
  useEffect(() => { setPage(1); }, [tab, search, lockerFilter]);
  const scannedSearch = useRef('');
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
      if (!quiet) setError(`${t('Не удалось загрузить данные.')} ${serverText(e.message)}`);
      return false;
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function save(path, body, method = 'POST', successMessage = t('Изменения сохранены.')) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path, { method, body });
      setDialog(null);
      const refreshed = await load({ only: listsChangedBy[path.split('/')[1]] });
      setNotice(refreshed ? successMessage : `${successMessage} ${t('Список не обновился — нажмите «Обновить».')}`);
      return true;
    } catch (e) {
      setError(e.message);
      // A conflict usually means the registry changed meanwhile; refresh the
      // available lockers so the confirmation dialog shows current data.
      if (e.status === 409) await load({ quiet: true });
    } finally {
      setBusy(false);
    }
  }

  const lastStudentId = () => Math.max(0, ...data.students.map((item) => item.id));

  async function issueAccounts(afterId) {
    setBusy(true);
    setError('');
    try {
      const count = await issueStudentAccounts(afterId);
      if (count) setNotice(t('Создано аккаунтов: {n}. Файл с паролями скачан, сохраните его: повторно пароли не показываются.', { n: count }));
    } catch (e) {
      setError(e.message);
    } finally {
      await load({ only: ['users'] });
      setBusy(false);
    }
  }

  async function exportRegistry(entity) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await exportCsv(exportPaths[entity]);
      setNotice(t('Файл экспорта сохранён.'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function buildLocker(values, editing = false) {
    const body = {
      locker_number: values.locker_number.trim(),
      location: values.location.trim() || null,
    };
    const details = [values.block.trim(), values.floor, values.locker_type];
    const hasDetails = details.some(Boolean);
    if (hasDetails && !details.every(Boolean)) {
      setError(t('Здание, этаж и тип шкафчика указываются вместе.'));
      return null;
    }
    if (hasDetails) {
      body.block = values.block.trim();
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
    const before = lastStudentId();
    try {
      const csv = await readFileText(file);
      const result = await importCsv(entity, csv);
      setDialog(null);
      const refreshed = await load({ only: listsChangedBy[entity] });
      setNotice(`${t('Импортировано записей: {n}.', { n: result?.created ?? 0 })}${refreshed ? '' : ` ${t('Список не обновился — нажмите «Обновить».')}`}`);
      if (entity === 'students' && result?.created) await issueAccounts(before);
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
      const before = lastStudentId();
      if (await save('/students', buildStudent(values))) await issueAccounts(before);
    } else if (dialog?.type === 'edit-locker') {
      const body = buildLocker(values, true);
      if (body) await save(`/lockers/${dialog.locker.id}`, body, 'PATCH');
    } else if (dialog?.type === 'edit-student') {
      await save(`/students/${dialog.student.id}`, buildStudent(values), 'PATCH');
    } else if (dialog?.type === 'transfer-assignment') {
      if (!values.target_locker_id) {
        setError(t('Выберите свободный шкафчик для переноса.'));
        return;
      }
      await save(
        `/assignments/${dialog.assignment.id}/transfer`,
        { target_locker_id: Number(values.target_locker_id) },
        'POST',
        t('Назначение перенесено.'),
      );
    } else if (dialog?.type === 'end-bulk') {
      const ids = dialog.assignmentIds;
      if (!ids.length) return;
      await save(
        '/assignments/end-bulk',
        { assignment_ids: ids },
        'POST',
        t('Завершено назначений: {n}.', { n: ids.length }),
      );
    } else if (dialog?.type === 'import-csv') {
      const file = event.currentTarget.elements?.file?.files?.[0] ?? values.file;
      if (!file || !file.size) {
        setError(t('Выберите CSV-файл.'));
        return;
      }
      await submitImport(dialog.entity, file);
    } else if (dialog?.type === 'assignments') {
      await save('/assignments', { student_id: Number(values.student_id), locker_id: dialog.locker?.id ?? Number(values.locker_id) });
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
        setError(t('Новые пароли не совпадают.'));
        return;
      }
      await save(`/users/${dialog.account.id}/reset-password`, { new_password: values.new_password });
    }
  }

  const studentsWithoutAccount = () => {
    const linked = new Set(data.users.map((item) => item.student_id));
    return data.students.filter((item) => !linked.has(item.id)).length;
  };

  async function issueMissingAccounts() {
    if (!window.confirm(t('Создать аккаунты для {n} студентов и скачать файл с паролями?', { n: studentsWithoutAccount() }))) return;
    setNotice('');
    await issueAccounts(0);
  }

  async function deactivate(account) {
    if (account.id === user.id) return;
    if (!window.confirm(t('Отключить учётную запись «{name}»?', { name: account.username }))) return;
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
  const availableLockerIds = new Set(availableLockers.map((item) => item.id));
  const activeTechnicians = data.users.filter((item) => item.role === 'technician' && item.is_active);

  const rows = byUrgency(data[tab] || [], tab).filter((item) => {
    if (tab === 'lockers' && lockerFilter && item.status !== lockerFilter) return false;
    let text = '';
    if (tab === 'lockers') text = `${item.locker_number} ${item.location || ''}`;
    if (tab === 'students') text = `${item.full_name} ${item.student_code}`;
    if (tab === 'assignments') text = `${studentById[item.student_id]?.full_name || ''} ${lockerById[item.locker_id]?.locker_number || ''}`;
    if (tab === 'repairs') text = `${item.description} ${lockerById[item.locker_id]?.locker_number || ''} ${item.status}`;
    if (tab === 'users') text = `${item.username} ${item.role}`;
    return text.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  });

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const selectableAssignments = tab === 'assignments' ? pageRows.filter((item) => !item.ended_at) : [];
  const allSelected = selectableAssignments.length > 0 && selectableAssignments.every((item) => selected.includes(item.id));

  function scanCode(code) {
    const found = data.lockers.find((item) => item.locker_number.toLowerCase() === code.toLowerCase());
    setTab('lockers');
    setSelected([]);
    setView('table');
    if (!found) { setSearch(''); setNotice(''); setError(t('Шкафчик «{code}» не найден', { code })); return; }
    setError('');
    if (tab === 'lockers') setSearch(found.locker_number);
    else scannedSearch.current = found.locker_number;
    setNotice(t('Найден шкафчик {code}', { code: found.locker_number }));
  }

  // The registry sits below the summary and the charts, so filtering it alone looks like nothing happened.
  function showLockers(status) {
    setView('table');
    setSearch('');
    setLockerFilter(status);
    revealRegistry();
  }

  const title = t(tabs.find((item) => item.id === tab)?.label || t('Шкафчики'));
  const showMap = tab === 'lockers' && view === 'map';
  const places = data.lockers.reduce((sum, item) => sum + lockerCapacity(item.locker_type), 0);
  const countBy = (list, status) => list.filter((item) => item.status === status).length;
  const lockerSegments = [
    ['available', t('Свободные')], ['occupied', t('Занятые')], ['maintenance', t('В ремонте')], ['out_of_service', t('Недоступные')],
  ].map(([status, label]) => ({ label, value: countBy(data.lockers, status), color: statusColors[status] }));
  const placeSegments = [
    { label: t('Занято мест'), value: activeAssignments.length, color: statusColors.occupied },
    { label: t('Свободно мест'), value: Math.max(places - activeAssignments.length, 0), color: statusColors.available },
  ];
  const repairSegments = [
    [t('Новые и назначенные'), ['open', 'assigned'], statusColors.maintenance],
    [t('В работе'), ['in_progress'], statusColors.occupied],
    [t('Решены'), ['resolved'], statusColors.available],
    [t('Отменены'), ['cancelled'], statusColors.out_of_service],
  ].map(([label, statuses, color]) => ({ label, color, value: data.repairs.filter((item) => statuses.includes(item.status)).length }));
  const createLabel = { lockers: t('Добавить шкафчик'), students: t('Добавить студента'), assignments: t('Назначить шкафчик'), users: t('Создать аккаунт') };

  return (
    <DashboardShell
      user={user} onLogout={onLogout} loggingOut={loggingOut}
      greeting={tab === 'lockers'}
      title={title} subtitle={t('Администрирование реестров, назначений и заявок на ремонт.')}
      navigation={tabs} activeTab={tab} onTabChange={setTab}
      onScanCode={scanCode} scanReady={!loading}
    >
      {tab === 'lockers' && !skeleton && <AttentionPanel items={[
        { id: 'unassigned', tone: 'bad', count: data.repairs.filter((item) => item.status === 'open').length,
          title: t('Заявки без техника'), detail: t('Назначьте техника, чтобы ремонт начался.'),
          actions: [{ label: t('Назначить'), primary: true, onClick: () => setTab('repairs') }] },
        { id: 'returned', tone: 'bad', count: data.repairs.filter(isReturned).length,
          title: t('Студенты вернули заявки'), detail: t('После ремонта проблема осталась.'),
          actions: [{ label: t('Посмотреть'), onClick: () => setTab('repairs') }] },
        { id: 'overdue', tone: 'warn', count: data.assignments.filter(isOverdue).length,
          title: t('Просроченные назначения'), detail: t('Срок пользования шкафчиком истёк.'),
          actions: [{ label: t('Посмотреть'), onClick: () => setTab('assignments') }] },
        { id: 'maintenance', tone: 'info', count: countBy(data.lockers, 'maintenance'),
          title: t('Шкафчики на ремонте'), actions: [{ label: t('Показать'), onClick: () => showLockers('maintenance') }] },
        { id: 'out-of-service', tone: 'info', count: countBy(data.lockers, 'out_of_service'),
          title: t('Недоступные шкафчики'), actions: [{ label: t('Показать'), onClick: () => showLockers('out_of_service') }] },
      ]} />}

      {tab === 'lockers' && <section className="stats" aria-label={t('Сводка реестра')}>
        {[
          [t('Шкафчиков'), data.lockers.length, t('Всего в реестре'), 'lockers', '#1b6ef3'],
          [t('Свободны'), countBy(data.lockers, 'available'), t('Доступны для назначения'), 'check', '#12a150'],
          [t('Активные назначения'), activeAssignments.length, t('Сейчас используются'), 'assignments', 'var(--accent-ink)'],
          [t('Заявки в работе'), activeRepairs.length, t('Открытые и назначенные'), 'repairs', '#d97706'],
        ].map(([label, value, hint, icon, tone]) => (
          <article key={label} data-reveal style={{ '--tone': tone }}><div className="stat-label">{label}<span className="stat-icon"><Icon name={icon} /></span></div><strong>{skeleton ? '—' : <CountUp value={value} />}</strong><small>{hint}</small></article>
        ))}
      </section>}

      {tab === 'lockers' && (skeleton ? <CardsSkeleton /> : data.lockers.length > 0 && <div className="charts">
        <Donut title={t('Статусы шкафчиков')} caption={t('шкафчиков')} segments={lockerSegments} />
        <Donut title={t('Загрузка мест')} caption={t('мест')} segments={placeSegments} />
        <Donut title={t('Заявки на ремонт')} caption={t('заявок')} segments={repairSegments} />
      </div>)}

      <Feedback error={error} notice={notice} />

      <section className="registry" ref={registry} data-reveal>
        <div className="registry-head">
          <div><h2>{title}</h2><p>{t('Данные обновляются из защищённого API.')}</p></div>
          <div className="head-actions">
            {tab === 'lockers' && <div className="segmented" role="group" aria-label={t('Вид реестра')}>
              <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Icon name="table" size={16} />{t('Таблица')}</button>
              <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}><Icon name="grid" size={16} />{t('Карта')}</button>
            </div>}
            {tab === 'lockers' && <button className="secondary" disabled={loading || busy || rows.length === 0} onClick={() => openDialog({ type: 'qr-sheet' })}><Icon name="qr" size={16} />{t('QR-наклейки')}</button>}
            <button className="secondary" disabled={loading || busy} onClick={() => load()}><Icon name="refresh" size={16} />{t('Обновить')}</button>
            {createLabel[tab] && <button className="submit" disabled={loading || busy} onClick={() => openDialog(tab === 'assignments' ? { type: 'assignments' } : tab)}>+ {createLabel[tab]}</button>}
            {(tab === 'lockers' || tab === 'students') && <button className="secondary" disabled={loading || busy} onClick={() => openDialog({ type: 'import-csv', entity: tab })}>{t('Импорт CSV')}</button>}
            {tab === 'users' && studentsWithoutAccount() > 0 && <button className="secondary" disabled={loading || busy} onClick={issueMissingAccounts}><Icon name="students" size={16} />{t('Аккаунты студентам')} ({studentsWithoutAccount()})</button>}
            {exportPaths[tab] && <button className="secondary" disabled={loading || busy} onClick={() => exportRegistry(tab)}><Icon name="download" size={16} />{t('Экспорт CSV')}</button>}
            {tab === 'assignments' && <button className="secondary" disabled={loading || busy} onClick={() => openDialog({ type: 'allocate' })}><Icon name="students" size={16} />{t('Распределить по приоритету')}</button>}
            {tab === 'assignments' && <button className="secondary danger-text" disabled={loading || busy || selected.length === 0} onClick={() => openDialog({ type: 'end-bulk', assignmentIds: selected })}>{t('Завершить выбранные')}{selected.length > 0 ? ` (${selected.length})` : ''}</button>}
          </div>
        </div>
        <div className="toolbar">
          <label className="search"><Icon name="search" size={16} /><input aria-label={t('Поиск')} placeholder={t('Поиск…')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          {tab === 'lockers' && <select aria-label={t('Фильтр по статусу')} value={lockerFilter} onChange={(e) => setLockerFilter(e.target.value)}><option value="">{t('Все статусы')}</option><option value="available">{t('Свободен')}</option><option value="occupied">{t('Занят')}</option><option value="maintenance">{t('На ремонте')}</option><option value="out_of_service">{t('Недоступен')}</option></select>}
          <span className="count">{t('{n} записей', { n: rows.length })}</span>
        </div>
        {skeleton ? <TableSkeleton /> : showMap ? (rows.length > 0 && <LockerMap lockers={rows} assignments={activeAssignments} studentById={studentById}
          availableIds={availableLockerIds}
          onEdit={(locker) => openDialog({ type: 'edit-locker', locker })}
          onAssign={(locker) => openDialog({ type: 'assignments', locker })} />) : <div className="table-wrap">
          {tab === 'lockers' && <table><thead><tr><th>{t('Шкафчик')}</th><th>{t('Расположение')}</th><th>{t('Статус')}</th><th>{t('Изменить статус')}</th><th>{t('Действия')}</th></tr></thead><tbody>
            {pageRows.map((item) => <tr key={item.id}><td><b>{item.locker_number}</b></td><td>{lockerLocation(item.location, item.block, item.floor, item.locker_type)}</td><td><StatusBadge status={item.status} /></td><td><select aria-label={t('Статус {number}', { number: item.locker_number })} value={item.status} disabled={busy || loading || assignedLockerIds.has(item.id)} onChange={(e) => save(`/lockers/${item.id}/status`, { status: e.target.value }, 'PATCH')}><option value="available">{t('Свободен')}</option><option value="occupied">{t('Занят')}</option><option value="maintenance">{t('На ремонте')}</option><option value="out_of_service">{t('Недоступен')}</option></select></td><td className="action-cell"><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'edit-locker', locker: item })}>{t('Изменить')}</button></td></tr>)}
          </tbody></table>}
          {tab === 'students' && <table><thead><tr><th>{t('Студент')}</th><th>{t('Код')}</th><th>{t('Приоритет')}</th><th>{t('Активные шкафчики')}</th><th>{t('Действия')}</th></tr></thead><tbody>
            {pageRows.map((item) => <tr key={item.id}><td><b>{item.full_name}</b></td><td>{item.student_code}</td><td>{studentPriority(item)}</td><td>{assignmentsByStudent.get(item.id) || 0}</td><td className="action-cell"><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'edit-student', student: item })}>{t('Изменить')}</button></td></tr>)}
          </tbody></table>}
          {tab === 'assignments' && <table><thead><tr><th className="select-cell" data-hint={t('Выбрать все активные')}><input type="checkbox" aria-label={t('Выбрать все активные назначения')} checked={allSelected} disabled={busy || selectableAssignments.length === 0} onChange={toggleSelectedPage} /></th><th>{t('Шкафчик')}</th><th>{t('Студент')}</th><th>{t('Дата начала')}</th><th>{t('Срок до')}</th><th>{t('Состояние')}</th><th></th></tr></thead><tbody>
            {pageRows.map((item) => <tr key={item.id}><td className="select-cell">{item.ended_at ? '—' : <input type="checkbox" aria-label={t('Выбрать назначение #{id}', { id: item.id })} checked={selected.includes(item.id)} disabled={busy} onChange={() => toggleSelected(item.id)} />}</td><td><b>{lockerById[item.locker_id]?.locker_number || `#${item.locker_id}`}</b></td><td>{studentById[item.student_id]?.full_name || `#${item.student_id}`}</td><td>{formatDate(item.started_at)}</td><td>{item.due_date ? <>{formatDay(item.due_date)}{isOverdue(item) && <span className="badge status-out_of_service">{t('Просрочено')}</span>}</> : '—'}</td><td><span className={`badge ${item.ended_at ? '' : 'status-occupied'}`}>{item.ended_at ? t('Завершено') : t('Активно')}</span></td><td className="action-cell">{!item.ended_at && <><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'transfer-assignment', assignment: item })}>{t('Передать')}</button><button className="text-button danger-text" disabled={busy} onClick={() => save(`/assignments/${item.id}/end`)}>{t('Завершить')}</button></>}</td></tr>)}
          </tbody></table>}
          {tab === 'repairs' && <table><thead><tr><th>{t('Заявка')}</th><th>{t('Шкафчик')}</th><th>{t('Описание')}</th><th>{t('Заявитель')}</th><th>{t('Техник')}</th><th>{t('Статус')}</th><th>{t('Действия')}</th></tr></thead><tbody>
            {pageRows.map((item) => <tr key={item.id}><td>#{item.id}<small className="table-subtext">{formatDate(item.created_at)}</small></td><td>{lockerById[item.locker_id]?.locker_number || `#${item.locker_id}`}</td><td className="description-cell">{item.description}</td><td>{userById[item.reporter_id]?.username || `#${item.reporter_id}`}</td><td>{userById[item.technician_id]?.username || t('Не назначен')}</td><td><StatusBadge status={item.status} /></td><td className="action-cell">{['open', 'assigned'].includes(item.status) && activeTechnicians.length > 0 && <button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'assign-repair', repair: item })}>{item.technician_id ? t('Переназначить') : t('Назначить')}</button>}{['open', 'assigned', 'in_progress'].includes(item.status) && <button className="text-button danger-text" disabled={busy} onClick={() => openDialog({ type: 'cancel-repair', repair: item })}>{t('Закрыть')}</button>}</td></tr>)}
          </tbody></table>}
          {tab === 'users' && <table><thead><tr><th>{t('Пользователь')}</th><th>{t('Роль')}</th><th>{t('Связанный студент')}</th><th>{t('Статус')}</th><th></th></tr></thead><tbody>
            {pageRows.map((item) => <tr key={item.id}><td><b>{item.username}</b></td><td>{t(roleNames[item.role] || item.role)}</td><td>{item.student_id ? studentById[item.student_id]?.full_name || `#${item.student_id}` : '—'}</td><td><span className={`badge ${item.is_active ? 'status-available' : 'status-out_of_service'}`}>{item.is_active ? t('Активна') : t('Отключена')}</span></td><td className="action-cell">{item.id !== user.id && <><button className="text-button" disabled={busy} onClick={() => openDialog({ type: 'reset-password', account: item })}>{t('Сбросить пароль')}</button>{item.is_active ? <button className="text-button danger-text" disabled={busy} onClick={() => deactivate(item)}>{t('Отключить')}</button> : <button className="text-button" disabled={busy} onClick={() => save(`/users/${item.id}/activate`)}>{t('Включить')}</button>}</>}</td></tr>)}
          </tbody></table>}
        </div>}
        {!skeleton && !showMap && <Pagination page={currentPage} total={pageCount} onChange={setPage} />}
        {!skeleton && rows.length === 0 && <EmptyState title={search ? t('Совпадений нет') : t('Записей пока нет')} detail={search ? t('Измените поисковый запрос.') : t('Добавьте первую запись или обновите список.')} />}
      </section>

      {dialog?.type === 'qr-sheet' && <QrSheetDialog lockers={rows} onClose={() => setDialog(null)} />}
      {dialog?.type === 'allocate' && <AllocationDialog
        busy={busy} error={error} onClose={() => setDialog(null)}
        onConfirm={(items) => save('/allocations/confirm', { items }, 'POST', t('Назначено студентов: {n}.', { n: items.length }))}
      />}
      {dialog && !['allocate', 'qr-sheet'].includes(dialog.type) && <AdminDialog
        dialog={dialog} data={data} user={user} availableLockers={availableLockers}
        activeTechnicians={activeTechnicians} busy={busy} error={error} importErrors={importErrors}
        onClose={() => setDialog(null)} onSubmit={submitDialog}
      />}
    </DashboardShell>
  );
}

function LockerFields({ locker = {}, buildings = [] }) {
  return <>
    <label>{t('Номер шкафчика')}<input name="locker_number" required maxLength={64} defaultValue={locker.locker_number || ''} placeholder={t('Например, A-101')} /></label>
    <label>{t('Расположение')}<input name="location" maxLength={200} defaultValue={locker.location || ''} placeholder={t('Например, у главного входа')} /></label>
    <label>{t('Здание или корпус')}<input name="block" list="building-names" maxLength={64} defaultValue={locker.block || ''} placeholder={t('Например, главное здание')} /></label>
    <datalist id="building-names">{buildings.map((name) => <option key={name} value={name} />)}</datalist>
    <label>{t('Этаж')}<input name="floor" type="number" min={-5} max={100} step={1} defaultValue={locker.floor ?? ''} /></label>
    <label>{t('Тип шкафчика')}<select name="locker_type" defaultValue={locker.locker_type || ''}><option value="">{t('Не указан')}</option>{lockerTypes.map((type) => <option key={type.value} value={type.value}>{t(type.label)}</option>)}</select></label>
    <p className="form-hint">{t('Здание, этаж и тип указываются вместе либо не указываются вовсе. Общие шкафчики вмещают до двух студентов.')}</p>
  </>;
}

function StudentFields({ student = {} }) {
  return <>
    <label>{t('ФИО студента')}<input name="full_name" required maxLength={200} defaultValue={student.full_name || ''} /></label>
    <label>{t('Код студента')}<input name="student_code" required maxLength={64} defaultValue={student.student_code || ''} /></label>
    <label>{t('Льгота')}<select name="benefit_category" defaultValue={student.benefit_category || ''}><option value="">{t('Нет льготы')}</option>{benefitCategories.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}</select></label>
    <label>{t('GPA (от 0 до 4)')}<input name="gpa" type="number" min={0} max={4} step={0.01} defaultValue={student.gpa ?? ''} /></label>
    <label className="checkbox-label"><input type="checkbox" name="is_activist" defaultChecked={Boolean(student.is_activist)} />{t('Активный студент')}</label>
    <p className="form-hint">{t('Льготу, GPA и активность видят только администраторы. Подтверждающие документы хранятся в деканате.')}</p>
  </>;
}

function AllocationDialog({ busy, error, onClose, onConfirm }) {
  const [threshold, setThreshold] = useState('3.67');
  const [proposal, setProposal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [skipped, setSkipped] = useState([]);

  async function build(event) {
    event?.preventDefault();
    setLoading(true);
    setLoadError('');
    try {
      setProposal(await request(`/allocations/preview?gpa_threshold=${encodeURIComponent(threshold || '3.67')}`));
      setSkipped([]);
    } catch (e) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { build(); }, []);

  const items = (proposal?.proposals || []).filter((item) => !skipped.includes(item.student_id));
  const toggle = (id) => setSkipped((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const shownError = loadError || error;

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="modal modal-wide">
        <div className="modal-head"><h2 id="dialog-title">{t('Распределение шкафчиков')}</h2><button type="button" className="secondary close-button" aria-label={t('Закрыть')} onClick={onClose}>×</button></div>
        <form onSubmit={build}>
          {shownError && <p className="alert" role="alert">{serverText(shownError)}</p>}
          <p className="form-hint">{t('Порядок: льготники, затем студенты с GPA не ниже порога, затем активные студенты, затем остальные. Внутри группы — кто раньше добавлен в реестр. Студенты со шкафчиком не участвуют.')}</p>
          <div className="allocation-threshold">
            <label>{t('Порог GPA')}<input name="gpa_threshold" type="number" min={0} max={4} step={0.01} required value={threshold} onChange={(e) => setThreshold(e.target.value)} /></label>
            <button type="submit" className="secondary" disabled={loading || busy}>{loading ? t('Загружаем…') : t('Пересчитать')}</button>
          </div>
        </form>
        {proposal && <>
          <p className="form-hint">{t('Свободных мест: {places}. Ждут шкафчик: {waiting}. Не хватит мест: {unplaced}.', { places: proposal.free_places, waiting: proposal.waiting_students, unplaced: proposal.unplaced_students })}</p>
          {proposal.proposals.length === 0 ? <EmptyState title={t('Предложений нет')} detail={proposal.free_places ? t('Все студенты уже со шкафчиками.') : t('Нет свободных мест.')} /> : <div className="table-wrap"><table>
            <thead><tr><th className="select-cell"></th><th>{t('Студент')}</th><th>{t('Группа')}</th><th>{t('Шкафчик')}</th></tr></thead>
            <tbody>{proposal.proposals.map((item) => <tr key={item.student_id}>
              <td className="select-cell"><input type="checkbox" aria-label={t('Включить {name}', { name: item.full_name })} checked={!skipped.includes(item.student_id)} disabled={busy} onChange={() => toggle(item.student_id)} /></td>
              <td><b>{item.full_name}</b><small className="table-subtext">{item.student_code}</small></td>
              <td>{item.priority}. {t(allocationReasons[item.reason] || item.reason)}</td>
              <td>{item.locker_number}</td>
            </tr>)}</tbody>
          </table></div>}
        </>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>{t('Отмена')}</button>
          <button type="button" className="submit" disabled={busy || loading || items.length === 0} onClick={() => onConfirm(items.map((item) => ({ student_id: item.student_id, locker_id: item.locker_id })))}>{busy ? t('Сохраняем…') : t('Назначить выбранных ({n})', { n: items.length })}</button>
        </div>
      </section>
    </div>
  );
}

function AdminDialog({ dialog, data, user, availableLockers, activeTechnicians, busy, error, importErrors, onClose, onSubmit }) {
  const [role, setRole] = useState('student');
  const buildingNames = [...new Set(data.lockers.map((item) => item.block).filter(Boolean))].sort();
  const [studentQuery, setStudentQuery] = useState('');
  const isRepair = typeof dialog === 'object';
  const query = studentQuery.trim().toLowerCase();
  const matchingStudents = query
    ? data.students.filter((item) => `${item.full_name} ${item.student_code}`.toLowerCase().includes(query))
    : data.students;
  const lockerName = (id) => data.lockers.find((item) => item.id === id)?.locker_number || `#${id}`;
  const studentName = (id) => data.students.find((item) => item.id === id)?.full_name || `#${id}`;
  const transferAssignment = dialog?.type === 'transfer-assignment' ? dialog.assignment : null;
  const transferTargets = transferAssignment
    ? availableLockers.filter((item) => item.id !== transferAssignment.locker_id)
    : [];
  const bulkAssignments = dialog?.type === 'end-bulk'
    ? dialog.assignmentIds.map((id) => data.assignments.find((item) => item.id === id)).filter(Boolean)
    : [];
  let title = { lockers: t('Новый шкафчик'), students: t('Новый студент'), assignments: t('Назначить шкафчик'), users: t('Создать учётную запись') }[dialog];
  if (dialog?.type === 'edit-locker') title = t('Изменить шкафчик: {number}', { number: dialog.locker.locker_number });
  if (dialog?.type === 'edit-student') title = t('Изменить студента: {name}', { name: dialog.student.full_name });
  if (dialog?.type === 'import-csv') title = dialog.entity === 'students' ? t('Импорт студентов из CSV') : t('Импорт шкафчиков из CSV');
  if (dialog?.type === 'assign-repair') title = t('Назначить технику · заявка #{id}', { id: dialog.repair.id });
  if (dialog?.type === 'cancel-repair') title = t('Закрыть заявку #{id}', { id: dialog.repair.id });
  if (dialog?.type === 'reset-password') title = t('Сбросить пароль: {name}', { name: dialog.account.username });
  if (dialog?.type === 'transfer-assignment') title = t('Передать назначение · шкафчик {number}', { number: lockerName(transferAssignment.locker_id) });
  if (dialog?.type === 'end-bulk') title = t('Завершить выбранные назначения');
  if (dialog?.type === 'assignments') title = dialog.locker ? t('Назначить шкафчик: {number}', { number: dialog.locker.locker_number }) : t('Назначить шкафчик');
  const isConfirmation = dialog?.type === 'transfer-assignment' || dialog?.type === 'end-bulk';

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="modal">
        <div className="modal-head"><h2 id="dialog-title">{title}</h2><button type="button" className="secondary close-button" aria-label={t('Закрыть')} onClick={onClose}>×</button></div>
        <form onSubmit={onSubmit}>
          {error && <p className="alert" role="alert">{serverText(error)}</p>}
          {dialog === 'lockers' && <LockerFields buildings={buildingNames} />}
          {dialog?.type === 'edit-locker' && <LockerFields locker={dialog.locker} buildings={buildingNames} />}
          {dialog === 'students' && <StudentFields />}
          {dialog?.type === 'edit-student' && <StudentFields student={dialog.student} />}
          {dialog?.type === 'assignments' && <>
            {dialog.locker && <>
              <p className="form-hint">{t('Шкафчик: {number} · {location}', { number: dialog.locker.locker_number, location: dialog.locker.location || t('Расположение не указано') })}</p>
              <input type="hidden" name="locker_id" value={dialog.locker.id} />
            </>}
            <label>{t('Поиск студента')}<input type="search" value={studentQuery} onChange={(e) => setStudentQuery(e.target.value)} placeholder={t('Имя или код студента')} /></label>
            <label>{t('Студент')}<select name="student_id" required defaultValue=""><option value="" disabled>{matchingStudents.length ? t('Выберите студента') : t('Студенты не найдены')}</option>{matchingStudents.map((item) => <option key={item.id} value={item.id}>{item.full_name} · {item.student_code}</option>)}</select></label>
            {!dialog.locker && <label>{t('Свободный шкафчик')}<select name="locker_id" required defaultValue=""><option value="" disabled>{t('Выберите шкафчик')}</option>{availableLockers.map((item) => <option key={item.id} value={item.id}>{item.locker_number} · {item.location || t('Расположение не указано')}</option>)}</select></label>}
            {(!matchingStudents.length || (!dialog.locker && !availableLockers.length)) && <p className="form-hint">{matchingStudents.length ? t('Для назначения нужен студент и свободный шкафчик.') : t('Студенты не найдены')}</p>}
          </>}
          {dialog === 'users' && <><label>{t('Имя пользователя')}<input name="username" required minLength={1} maxLength={64} pattern="[A-Za-z0-9_.-]+" /></label><label>{t('Пароль')}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><small className="form-hint">{t('Минимум 12 символов.')}</small></label><label>{t('Роль')}<select name="role" value={role} onChange={(e) => setRole(e.target.value)}><option value="student">{t('Студент')}</option><option value="technician">{t('Техник')}</option><option value="admin">{t('Администратор')}</option></select></label>{role === 'student' && <label>{t('Связать со студентом')}<select name="student_id" required defaultValue=""><option value="" disabled>{t('Выберите запись студента')}</option>{data.students.filter((student) => !data.users.some((account) => account.student_id === student.id)).map((student) => <option key={student.id} value={student.id}>{student.full_name} · {student.student_code}</option>)}</select></label>}</>}
          {dialog?.type === 'assign-repair' && <label>{t('Техник')}<select name="technician_id" required defaultValue={dialog.repair.technician_id || ''}><option value="" disabled>{t('Выберите техника')}</option>{activeTechnicians.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}</select></label>}
          {dialog?.type === 'cancel-repair' && <><p className="form-hint">{t('Укажите причину закрытия заявки.')}</p><label>{t('Причина')}<textarea name="resolution" required minLength={3} maxLength={2000} rows={4} /></label></>}
          {dialog?.type === 'reset-password' && <><p className="form-hint">{t('Все действующие сеансы пользователя завершатся.')}</p><label>{t('Новый пароль')}<input name="new_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label><label>{t('Повторите пароль')}<input name="confirm_password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label></>}
          {dialog?.type === 'import-csv' && <>
            <p className="form-hint">{t('UTF-8, не более 1 МБ и 1000 строк. Колонки: {columns}. Импорт только создаёт записи: при любой ошибке не сохраняется ни одна строка.', { columns: t(importColumns[dialog.entity]) })}</p>
            <label>{t('CSV-файл')}<input name="file" type="file" accept=".csv,text/csv" /></label>
            {importErrors?.length > 0 && <div className="import-errors">
              <table><caption>{t('Ошибки импорта')}</caption><thead><tr><th>{t('Строка')}</th><th>{t('Поле')}</th><th>{t('Ошибка')}</th></tr></thead>
                <tbody>{importErrors.map((item, index) => <tr key={`${item.row}-${item.field}-${index}`}><td>{item.row}</td><td>{item.field}</td><td>{serverText(item.message)}</td></tr>)}</tbody></table>
            </div>}
          </>}
          {dialog?.type === 'transfer-assignment' && <>
            <p className="form-hint">{t('Студент: {student}. Текущий шкафчик: {locker}. Текущее назначение завершится, для нового шкафчика будет создано новое.', { student: studentName(transferAssignment.student_id), locker: lockerName(transferAssignment.locker_id) })}</p>
            <label>{t('Новый свободный шкафчик')}<select name="target_locker_id" required defaultValue=""><option value="" disabled>{t('Выберите шкафчик')}</option>{transferTargets.map((item) => <option key={item.id} value={item.id}>{item.locker_number} · {item.location || t('Расположение не указано')}</option>)}</select></label>
            {transferTargets.length === 0 && <p className="form-hint">{t('Свободных шкафчиков нет. Освободите шкафчик или завершите текущее назначение.')}</p>}
          </>}
          {dialog?.type === 'end-bulk' && <>
            <p className="form-hint">{t('Будут завершены выбранные назначения: {n}. Шкафчики освободятся, действие нельзя отменить.', { n: bulkAssignments.length })}</p>
            <ul className="confirm-list">
              {bulkAssignments.map((item) => <li key={item.id}><span>{studentName(item.student_id)}</span><b>{lockerName(item.locker_id)}</b></li>)}
            </ul>
          </>}
          {dialog?.type === 'assignments' && (!data.students.length || (!dialog.locker && !availableLockers.length)) ? <button className="submit" disabled>{t('Нет данных для назначения')}</button> : isConfirmation ? <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>{t('Отмена')}</button>
            <button className="submit" disabled={busy || (dialog.type === 'transfer-assignment' && transferTargets.length === 0)}>{busy ? t('Сохраняем…') : dialog.type === 'transfer-assignment' ? t('Подтвердить перенос') : t('Подтвердить завершение')}</button>
          </div> : <button className="submit" disabled={busy || (isRepair && dialog.type === 'assign-repair' && !activeTechnicians.length)}>{busy ? t('Сохраняем…') : dialog?.type === 'import-csv' ? t('Импортировать') : t('Сохранить')}</button>}
        </form>
      </section>
    </div>
  );
}
