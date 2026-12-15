import React from 'react';
import { request } from '../api/api';
import { formatDate, StatusBadge } from '../layout/DashboardShell';
import { InsightFrame } from './InsightFrame';
import { useInsightResource } from './useInsightResource';
import { Donut } from '../ui/Donut';
import { statusColors } from '../ui/locker';
import { statusName, t } from '../i18n/i18n';

const statusNames = { available: 'Свободные', occupied: 'Занятые', maintenance: 'В ремонте', out_of_service: 'Недоступные' };

function repairColor(status) {
  if (status === 'open' || status === 'assigned') return statusColors.maintenance;
  if (status === 'in_progress') return statusColors.occupied;
  if (status === 'resolved') return statusColors.available;
  return statusColors.out_of_service;
}

export function ReportsPanel() {
  // Independent requests allow one report to remain usable if another fails.
  const summary = useInsightResource(() => request('/admin/reports/summary'));
  const locations = useInsightResource(() => request('/admin/reports/locations'));
  const repairs = useInsightResource(() => request('/admin/reports/repairs'));
  const report = summary.data;
  const statusColumns = ['available', 'occupied', 'maintenance', 'out_of_service'];
  const repairRows = repairs.data?.repairs_by_status;
  const repairSegments = (repairRows || []).map(item => ({ label: statusName(item.status), value: item.count, color: repairColor(item.status) }));
  return <div className="reports-stack">
    <InsightFrame title={t('Общая сводка')} subtitle={t('Текущее состояние реестра по данным сервера.')}
      resource={summary} empty={report?.lockers_total === 0 && report?.students_total === 0 && report?.assignments_total === 0}
      emptyTitle={t('Пока нет данных для сводки')} emptyDetail={t('Добавьте студентов и шкафчики. После этого обновите отчёт.')}>
      {report && <>
        <p className="report-timestamp">{t('Сформирован:')} <time dateTime={report.generated_at}>{formatDate(report.generated_at)}</time></p>
        <dl className="report-metrics">{[
          [t('Всего шкафчиков'), report.lockers_total], [t('Всего студентов'), report.students_total],
          [t('Активных назначений'), report.assignments_active], [t('Всего назначений'), report.assignments_total],
          [t('Занятость шкафчиков'), `${report.occupancy_rate_percent}%`],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className="report-chart"><Donut title={t('Шкафчики по статусам')} caption={t('шкафчиков')}
          segments={report.lockers_by_status.map(item => ({ label: t(statusNames[item.status] || item.status), value: item.count, color: statusColors[item.status] }))} /></div>
        <div className="table-wrap"><table><caption className="sr-only">{t('Шкафчики по статусам')}</caption><thead><tr><th>{t('Статус')}</th><th>{t('Количество')}</th></tr></thead><tbody>{report.lockers_by_status.map(item => <tr key={item.status}><td><StatusBadge status={item.status} /></td><td>{item.count}</td></tr>)}</tbody></table></div>
      </>}
    </InsightFrame>
    <InsightFrame title={t('Отчёт по расположениям')} subtitle={t('Количество шкафчиков и распределение статусов по расположениям.')}
      resource={locations} empty={!locations.data?.length} emptyTitle={t('Расположений пока нет')}
      emptyDetail={t('Добавьте шкафчики и обновите отчёт.')}>
      <div className="table-wrap"><table><caption className="sr-only">{t('Шкафчики по расположениям')}</caption><thead><tr><th>{t('Расположение')}</th><th>{t('Всего')}</th>{statusColumns.map(status => <th key={status}><StatusBadge status={status} /></th>)}</tr></thead>
        <tbody>{locations.data?.map(item => <tr key={item.location}><td className="description-cell">{item.location === 'Unspecified' ? t('Не указано') : item.location}</td><td>{item.total}</td>{statusColumns.map(status => <td key={status}>{item.by_status[status] ?? 0}</td>)}</tr>)}</tbody></table></div>
    </InsightFrame>
    <InsightFrame title={t('Отчёт по ремонтам')} subtitle={t('Количество заявок на ремонт по статусам.')}
      resource={repairs} empty={!repairRows?.some(item => item.count > 0)}
      emptyTitle={t('Заявок пока нет')} emptyDetail={t('Заявки на ремонт появятся здесь после создания.')}>
      {repairRows && <>
        <p className="report-timestamp">{t('Сформирован:')} <time dateTime={repairs.data.generated_at}>{formatDate(repairs.data.generated_at)}</time></p>
        <div className="report-chart"><Donut title={t('Заявки по статусам')} caption={t('заявок')} segments={repairSegments} /></div>
        <div className="table-wrap"><table><caption className="sr-only">{t('Заявки по статусам')}</caption><thead><tr><th>{t('Статус')}</th><th>{t('Количество')}</th></tr></thead>
          <tbody>{repairRows.map(item => <tr key={item.status}><td><StatusBadge status={item.status} /></td><td>{item.count}</td></tr>)}</tbody></table></div>
      </>}
    </InsightFrame>
  </div>;
}
