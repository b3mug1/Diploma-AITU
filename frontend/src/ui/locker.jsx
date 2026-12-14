import React from 'react';

export const statusColors = {
  available: '#0f9d74',
  occupied: '#4f46e5',
  maintenance: '#d97706',
  out_of_service: '#e11d68',
};

export const repairSteps = [
  { id: 'open', label: 'Отправлена' },
  { id: 'assigned', label: 'Назначена' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'resolved', label: 'Готово' },
];

const shortTypes = {
  small_single_key: 'Малый · ключ',
  medium_shared_key: 'Средний на двоих · ключ',
  medium_shared_pin: 'Средний на двоих · PIN',
  large_single_pin: 'Большой · PIN',
};

export function lockerTypeName(type) {
  return shortTypes[type] || 'Тип не указан';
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
        <div className="door-vents"><i /><i /><i /></div>
        <div className="door-number" data-number={number} />
        <div className={keypad ? 'door-keypad' : 'door-keyhole'} />
      </div>
    </div>
  );
}

export function RepairProgress({ status }) {
  if (status === 'cancelled') return <p className="progress-cancelled">Заявка отменена</p>;
  const current = repairSteps.findIndex((step) => step.id === status);
  return (
    <ol className="progress" aria-label="Ход ремонта">
      {repairSteps.map((step, index) => (
        <li key={step.id} className={index <= current ? 'is-done' : ''} aria-current={index === current ? 'step' : undefined}>
          {step.label}
        </li>
      ))}
    </ol>
  );
}
