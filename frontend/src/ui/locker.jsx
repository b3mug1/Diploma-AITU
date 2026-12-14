import React from 'react';
import { Icon } from './Icon';
import { t } from '../i18n/i18n';

export const statusColors = {
  available: '#12a150',
  occupied: '#1b6ef3',
  maintenance: '#d97706',
  out_of_service: '#e11d48',
};

export const repairSteps = [
  { id: 'open', label: 'Отправлена', icon: 'send' },
  { id: 'assigned', label: 'Назначена', icon: 'person' },
  { id: 'in_progress', label: 'В работе', icon: 'repairs' },
  { id: 'resolved', label: 'Готово', icon: 'check' },
];

const shortTypes = {
  small_single_key: 'Малый · ключ',
  medium_shared_key: 'Средний на двоих · ключ',
  medium_shared_pin: 'Средний на двоих · PIN',
  large_single_pin: 'Большой · PIN',
};

export function lockerTypeName(type) {
  return t(shortTypes[type] || 'Тип не указан');
}

export function lockerCapacity(type) {
  return type?.startsWith('medium') ? 2 : 1;
}

/** Decorative locker door. The number is drawn by CSS so it is not repeated to screen readers. */
export function LockerDoor({ number, status = 'occupied', type, open = false }) {
  const keypad = type?.endsWith('pin');
  return (
    <div className={`door-frame ${open ? 'is-open' : ''}`} aria-hidden="true">
      <div className="door-inside"><span /><span /></div>
      <div className="door" style={{ '--door': statusColors[status] || statusColors.occupied }}>
        <i className="door-light" />
        <div className="door-vents"><i /><i /><i /></div>
        <div className="door-number" data-number={number} />
        <div className={keypad ? 'door-keypad' : 'door-keyhole'} />
      </div>
    </div>
  );
}

/** Vertical tracking list. Dates are shown only for the first and the current step: the API stores no others. */
export function RepairProgress({ status, created, updated }) {
  if (status === 'cancelled') return <p className="progress-cancelled">{t('Заявка отменена')}</p>;
  const current = repairSteps.findIndex((step) => step.id === status);
  return (
    <ol className="progress" aria-label={t('Ход ремонта')}>
      {repairSteps.map((step, index) => (
        <li key={step.id} className={index <= current ? 'is-done' : ''} aria-current={index === current ? 'step' : undefined}>
          <span className="progress-icon"><Icon name={step.icon} size={17} /></span>
          <span>{t(step.label)}{index === 0 && created && <small>{created}</small>}{index > 0 && index === current && updated && <small>{updated}</small>}</span>
        </li>
      ))}
    </ol>
  );
}
