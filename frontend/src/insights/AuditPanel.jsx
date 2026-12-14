import React, { useState } from 'react';
import { listAll } from '../api/api';
import { formatDate } from '../layout/DashboardShell';
import { InsightFrame } from './InsightFrame';
import { useInsightResource } from './useInsightResource';
import { t } from '../i18n/i18n';

function formatSnapshotValue(value) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function changedFields(before, after) {
  const fields = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...fields].filter((field) => formatSnapshotValue(before?.[field]) !== formatSnapshotValue(after?.[field]));
}

function ChangeSummary({ before, after }) {
  if (!before && !after) return <span className="audit-diff-empty">—</span>;
  if (!after) return <span className="audit-diff-empty">{t('Удалено')}</span>;
  const fields = changedFields(before, after);
  if (!fields.length) return <span className="audit-diff-empty">{t('Без изменений')}</span>;
  return <div className="audit-diff">
    {!before && <span className="audit-diff-note">{t('Создано')}</span>}
    <ul>
      {fields.map((field) => <li key={field}>
        <code>{field}</code>
        {before
          ? <><span className="audit-before">{formatSnapshotValue(before[field])}</span><span aria-hidden="true"> → </span><span className="audit-after">{formatSnapshotValue(after[field])}</span></>
          : <span className="audit-after">{formatSnapshotValue(after[field])}</span>}
      </li>)}
    </ul>
  </div>;
}

export function AuditPanel() {
  const [filters, setFilters] = useState({ action: '', actor: '' });
  const query = new URLSearchParams();
  if (filters.action) query.set('action', filters.action);
  if (filters.actor) query.set('actor_id', filters.actor);
  const resource = useInsightResource(() => listAll(`/admin/audit-events?${query}`), query.toString());

  function applyFilters(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setFilters({ action: values.get('action').trim(), actor: values.get('actor') });
  }

  return <InsightFrame title={t('История действий')} subtitle={t('Аудит изменений: сначала последние события. Только для администраторов.')}
    resource={resource} empty={!resource.data?.length} emptyTitle={t('Событий не найдено')}
    emptyDetail={t('Измените фильтры или дождитесь новых действий в системе.')}
    tools={<form className="audit-filters" onSubmit={applyFilters}>
      <label>{t('Действие (точное совпадение)')}<input name="action" maxLength={64} placeholder={t('Например, assignment.created')} /></label>
      <label>{t('ID пользователя')}<input name="actor" type="number" min="1" step="1" placeholder={t('Любой')} /></label>
      <button type="submit">{t('Применить')}</button>
      <button type="reset" className="secondary" onClick={() => setFilters({ action: '', actor: '' })}>{t('Сбросить')}</button>
    </form>}>
    <div className="table-wrap"><table><caption className="sr-only">{t('События аудита')}</caption><thead><tr><th>{t('Дата')}</th><th>{t('Пользователь')}</th><th>{t('Действие')}</th><th>{t('Объект')}</th><th>{t('ID объекта')}</th><th>{t('Изменения')}</th></tr></thead>
      <tbody>{resource.data?.map(item => <tr key={item.id}><td>{formatDate(item.occurred_at)}</td><td>{item.actor_username}<small className="table-subtext">{item.actor_id ? `ID ${item.actor_id}` : t('Системное событие')}</small></td><td>{item.action}</td><td>{item.entity_type}</td><td>#{item.entity_id}</td><td className="audit-diff-cell"><ChangeSummary before={item.before} after={item.after} /></td></tr>)}</tbody></table></div>
  </InsightFrame>;
}
