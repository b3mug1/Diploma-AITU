import React from 'react';
import { t } from '../i18n/i18n';

export function Skeleton({ width = '100%', height = 14, radius = 8 }) {
  return <span className="skeleton" style={{ width, height, borderRadius: radius }} />;
}

export function TableSkeleton({ rows = 6, label = t('Загружаем данные…') }) {
  return (
    <div className="skeleton-table" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-row" key={index} aria-hidden="true">
          <Skeleton width={38} height={38} radius={10} />
          <Skeleton width="18%" />
          <Skeleton width="30%" />
          <Skeleton width="14%" height={24} radius={999} />
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 3, height = 190 }) {
  return (
    <div className="skeleton-cards" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <Skeleton key={index} height={height} radius={18} />)}
    </div>
  );
}
