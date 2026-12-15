import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/i18n';
import { Icon } from './Icon';
import { QrCode } from './QrCode';
import { lockerLink } from './qr';

/** A printable sheet of QR stickers, one per locker. */
export function QrSheetDialog({ lockers, onClose }) {
  const modal = useRef(null);

  useEffect(() => {
    const node = modal.current;
    node.showModal();
    return () => node.close();
  }, []);

  // Outside #root, so printing can hide the whole app and leave only the stickers.
  return createPortal(
    <dialog className="modal student-dialog qr-dialog" ref={modal} aria-labelledby="qr-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="modal-head"><h2 id="qr-title">{t('QR-наклейки: {n}', { n: lockers.length })}</h2><button type="button" className="close-button" aria-label={t('Закрыть')} onClick={onClose}><Icon name="close" size={18} /></button></div>
      <p className="qr-note">{t('Распечатайте наклейки и приклейте на дверцы. Камера телефона откроет шкафчик в Lockera.')}</p>
      <div className="qr-grid">
        {lockers.map((locker) => (
          <figure className="qr-card" key={locker.id}>
            <QrCode value={lockerLink(locker.locker_number)} label={t('QR-код шкафчика {number}', { number: locker.locker_number })} />
            <figcaption><b>{locker.locker_number}</b><small>{locker.location || ''}</small></figcaption>
          </figure>
        ))}
      </div>
      <div className="modal-actions qr-actions">
        <button type="button" className="secondary" onClick={onClose}>{t('Закрыть')}</button>
        <button type="button" onClick={() => window.print()}><Icon name="download" size={16} />{t('Печать')}</button>
      </div>
    </dialog>,
    document.body,
  );
}
