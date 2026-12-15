import React, { useState } from 'react';
import { StatusBadge } from '../layout/DashboardShell';
import { useReveal } from './motion';
import { lockerCapacity, lockerTypeName, statusColors } from './locker';
import { t } from '../i18n/i18n';

function zoneName(locker) {
  if (locker.block && locker.floor) return `${t('Корпус {block}', { block: locker.block })} · ${t('{floor} этаж', { floor: locker.floor })}`;
  return locker.location || t('Расположение не указано');
}

const legend = [['available', 'Свободен'], ['occupied', 'Занят'], ['maintenance', 'На ремонте'], ['out_of_service', 'Недоступен']];

export function LockerMap({ lockers, assignments, studentById, onEdit, onAssign, availableIds }) {
  const [selectedId, setSelectedId] = useState(null);
  const ref = useReveal(lockers.map((item) => item.id).join());
  const zones = new Map();
  [...lockers]
    .sort((a, b) => zoneName(a).localeCompare(zoneName(b)) || a.locker_number.localeCompare(b.locker_number))
    .forEach((locker) => zones.set(zoneName(locker), [...(zones.get(zoneName(locker)) || []), locker]));
  const holders = (id) => assignments.filter((item) => item.locker_id === id);
  const selected = lockers.find((item) => item.id === selectedId);

  return (
    <div className="map" ref={ref}>
      <div className="map-zones">
        <ul className="map-legend">{legend.map(([status, label]) => <li key={status}><i style={{ background: statusColors[status] }} />{t(label)}</li>)}</ul>
        {[...zones].map(([name, items]) => (
          <section key={name}>
            <h3>{name}</h3>
            <div className="map-grid">
              {items.map((locker) => (
                <button type="button" key={locker.id} data-reveal
                  className={`map-door ${selectedId === locker.id ? 'is-selected' : ''}`}
                  style={{ '--door': statusColors[locker.status] }}
                  aria-label={t('Шкафчик {number}', { number: locker.locker_number })} aria-pressed={selectedId === locker.id}
                  onClick={() => setSelectedId(locker.id)}>
                  <span className="map-vents" aria-hidden="true" />
                  <b>{locker.locker_number}</b>
                  <small>{holders(locker.id).length}/{lockerCapacity(locker.locker_type)}</small>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <aside className="map-detail">
        {selected ? <>
          <h3>{selected.locker_number}</h3>
          <StatusBadge status={selected.status} />
          <p>{lockerTypeName(selected.locker_type)}</p>
          <p>{zoneName(selected)}</p>
          <h4>{t('Занято мест: {used} из {total}', { used: holders(selected.id).length, total: lockerCapacity(selected.locker_type) })}</h4>
          <ul>{holders(selected.id).map((item) => <li key={item.id}>{studentById[item.student_id]?.full_name || `#${item.student_id}`}</li>)}</ul>
          <div className="map-actions">
            {onAssign && availableIds?.has(selected.id) && <button type="button" onClick={() => onAssign(selected)}>{t('Назначить')}</button>}
            <button type="button" className="secondary" onClick={() => onEdit(selected)}>{t('Изменить')}</button>
          </div>
        </> : <p>{t('Нажмите на дверцу, чтобы увидеть, кто занимает шкафчик.')}</p>}
      </aside>
    </div>
  );
}
