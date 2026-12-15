import React from 'react';
import { request } from '../api/api';
import { formatDate, StatusBadge } from '../layout/DashboardShell';
import { InsightFrame } from './InsightFrame';
import { useInsightResource } from './useInsightResource';
import { Donut } from '../ui/Donut';
import { BarChart } from '../ui/BarChart';
import { statusColors } from '../ui/locker';
import { getLanguage, monthText, statusName, t, useLanguage } from '../i18n/i18n';

const statusNames = { available: 'Свободные', occupied: 'Занятые', maintenance: 'В ремонте', out_of_service: 'Недоступные' };

function repairColor(status) {
  if (status === 'open' || status === 'assigned') return statusColors.maintenance;
  if (status === 'in_progress') return statusColors.occupied;
  if (status === 'resolved') return statusColors.available;
  return statusColors.out_of_service;
}

export function ReportsPanel() {
  useLanguage();
  // Independent requests allow one report to remain usable if another fails.
  const summary = useInsightResource(() => request('/admin/reports/summary'));
  const locations = useInsightResource(() => request('/admin/reports/locations'));
  const repairs = useInsightResource(() => request('/admin/reports/repairs'));
  const trends = useInsightResource(() => request('/admin/reports/trends'));
  const report = summary.data;
  const statusColumns = ['available', 'occupied', 'maintenance', 'out_of_service'];
  const repairRows = repairs.data?.repairs_by_status;
  const repairSegments = (repairRows || []).map(item => ({ label: statusName(item.status), value: item.count, color: repairColor(item.status) }));
  const trend = trends.data;
  const trendEmpty = !trend?.months?.some(item => item.assignments_started + item.assignments_ended + item.repairs_opened > 0);
  const shares = (locations.data || []).map(item => ({ ...item, share: item.total ? Math.round(100 * item.by_status.occupied / item.total) : 0 }));
  return <div className="reports-stack">
    <InsightFrame title={t('Динамика за 12 месяцев')} subtitle={t('Новые назначения и заявки на ремонт по месяцам.')}
      resource={trends} empty={trendEmpty} emptyTitle={t('Пока нет данных для графика')} emptyDetail={t('График появится после первых назначений и заявок.')}>
      {trend && <>
        <dl className="report-metrics">
          <div><dt>{t('Решено заявок')}</dt><dd>{trend.repairs_resolved}</dd></div>
          <div><dt>{t('Среднее время ремонта')}</dt><dd>{trend.average_repair_days === null ? '—' : t('{days} дн.', { days: trend.average_repair_days.toLocaleString(getLanguage() === 'en' ? 'en-GB' : 'ru-RU') })}</dd></div>
        </dl>
        <div className="report-chart wide"><BarChart title={t('Динамика за 12 месяцев')}
          series={[{ name: t('Новые назначения'), color: 'var(--series-1)' }, { name: t('Заявки на ремонт'), color: 'var(--series-2)' }]}
          categories={trend.months.map(item => ({ label: monthText(item.month), values: [item.assignments_started, item.repairs_opened] }))} /></div>
      </>}
    </InsightFrame>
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
      <div className="report-chart wide"><h3 className="chart-title">{t('Занятость по расположениям')}</h3>
        <p className="chart-note">{t('Доля занятых шкафчиков в каждом расположении.')}</p>
        <ul className="share-bars">{shares.map(item => <li key={item.location}>
          <span className="share-name">{item.location === 'Unspecified' ? t('Не указано') : item.location}</span>
          <span className="share-track"><span className="share-fill" style={{ width: `${item.share}%` }} /></span>
          <span className="share-value">{item.share}%</span></li>)}</ul></div>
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
