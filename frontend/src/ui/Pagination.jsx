import React from 'react';
import { t } from '../i18n/i18n';

export const PAGE_SIZE = 15;

// Page numbers around the current one, with gaps marked as null.
function pageNumbers(current, total) {
  const pages = [];
  for (let n = 1; n <= total; n += 1) {
    if (n === 1 || n === total || Math.abs(n - current) <= 2 || total <= 9) {
      if (pages.length && n - pages[pages.length - 1] > 1) pages.push(null);
      pages.push(n);
    }
  }
  return pages;
}

export function Pagination({ page, total, onChange }) {
  if (total <= 1) return null;
  return <nav className="pagination" aria-label={t('Страницы')}>
    <button type="button" className="text-button" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label={t('Предыдущая страница')}>‹</button>
    {pageNumbers(page, total).map((n, i) => n === null
      ? <span key={`gap-${i}`} className="pagination-gap">…</span>
      : <button key={n} type="button" className="text-button" aria-current={n === page ? 'page' : undefined} onClick={() => onChange(n)}>{n}</button>)}
    <button type="button" className="text-button" disabled={page === total} onClick={() => onChange(page + 1)} aria-label={t('Следующая страница')}>›</button>
  </nav>;
}
