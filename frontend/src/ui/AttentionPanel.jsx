import React from 'react';
import { t } from '../i18n/i18n';
import { Icon } from './Icon';

/**
 * What needs a person's action right now, at the top of their first screen.
 * Items with a zero count are left out; with none left it says all is well.
 * item: { id, count, title, detail?, tone: 'bad' | 'warn' | 'info', hideCount?, actions?: [{ label, onClick, primary? }] }
 */
export function AttentionPanel({ items, busy = false, quietText = t('Срочных дел нет. Всё в порядке.') }) {
  const visible = items.filter((item) => item.count > 0);
  if (visible.length === 0) {
    return <p className="attention-quiet" role="status"><Icon name="check" size={18} />{quietText}</p>;
  }
  return <section className="attention" aria-labelledby="attention-title" data-reveal>
    <h2 id="attention-title"><Icon name="alert" size={18} />{t('Требует внимания')}</h2>
    <ul>
      {visible.map((item) => <li key={item.id} className={`attention-item tone-${item.tone || 'warn'}`}>
        {!item.hideCount && <strong className="attention-count">{item.count}</strong>}
        <div className="attention-text">
          <b>{item.title}</b>
          {item.detail && <span>{item.detail}</span>}
        </div>
        {item.actions?.length > 0 && <div className="attention-actions">
          {item.actions.map((action) => <button key={action.label} type="button" disabled={busy}
            className={action.primary ? 'submit' : 'secondary'} onClick={action.onClick}>{action.label}</button>)}
        </div>}
      </li>)}
    </ul>
  </section>;
}
