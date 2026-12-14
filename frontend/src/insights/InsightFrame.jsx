import React from 'react';
import { EmptyState } from '../layout/DashboardShell';
import { Icon } from '../ui/Icon';
import { TableSkeleton } from '../ui/Skeleton';

export function InsightFrame({ title, subtitle, resource, empty, emptyTitle, emptyDetail, tools, children }) {
  return <section data-reveal className="registry insight-panel" aria-label={title} aria-busy={resource.loading}>
    <div className="registry-head">
      <div><h2>{title}</h2><p>{subtitle}</p></div>
      <button className="secondary" disabled={resource.loading} onClick={resource.reload}><Icon name="refresh" size={16} />Обновить</button>
    </div>
    {tools && <div className="toolbar insight-toolbar">{tools}</div>}
    {resource.loading ? <TableSkeleton rows={4} />
      : resource.error ? <div className="insight-feedback"><p className="alert" role="alert">{resource.error}</p><button className="secondary" onClick={resource.reload}>Повторить загрузку</button></div>
        : empty ? <EmptyState title={emptyTitle} detail={emptyDetail} /> : children}
  </section>;
}
