import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { t } from '../i18n/i18n';
import { Icon } from './Icon';
import { parseLockerCode } from './qr';

const FRAME_DELAY_MS = 120;

/** Reads a locker QR code with the camera, or takes the locker number typed by hand. */
export function ScanDialog({ onClose, onCode }) {
  const modal = useRef(null);
  const video = useRef(null);
  const [camera, setCamera] = useState('starting');
  const [problem, setProblem] = useState('');
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    const node = modal.current;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    let stopped = false;
    let stream = null;
    let timer = null;
    const canvas = document.createElement('canvas');

    function look() {
      if (stopped) return;
      const element = video.current;
      if (element && element.readyState >= 2 && element.videoWidth) {
        const scale = Math.min(1, 640 / element.videoWidth);
        canvas.width = Math.round(element.videoWidth * scale);
        canvas.height = Math.round(element.videoHeight * scale);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
        if (found) {
          const code = parseLockerCode(found.data);
          if (code) { handler.current(code); return; }
          setProblem(t('Это не QR-код шкафчика Lockera.'));
        }
      }
      timer = setTimeout(look, FRAME_DELAY_MS);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { setCamera('missing'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        setCamera('on');
        look();
      } catch {
        if (!stopped) setCamera('denied');
      }
    }

    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function submit(event) {
    event.preventDefault();
    const code = parseLockerCode(new FormData(event.currentTarget).get('code'));
    if (code) handler.current(code);
    else setProblem(t('Введите номер шкафчика, например C1-101.'));
  }

  return (
    <dialog className="modal student-dialog scan-dialog" ref={modal} aria-labelledby="scan-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="modal-head"><h2 id="scan-title">{t('Сканировать QR-код')}</h2><button type="button" className="close-button" aria-label={t('Закрыть')} onClick={onClose}><Icon name="close" size={18} /></button></div>
      <div className="scan-frame" hidden={camera !== 'on'}><video ref={video} muted playsInline aria-label={t('Изображение с камеры')} /></div>
      {camera === 'starting' && <p role="status">{t('Запускаем камеру…')}</p>}
      {camera === 'on' && <p className="scan-hint">{t('Наведите камеру на QR-код на дверце шкафчика.')}</p>}
      {camera === 'denied' && <p role="status">{t('Нет доступа к камере. Разрешите её в настройках браузера или введите номер вручную.')}</p>}
      {camera === 'missing' && <p role="status">{t('Камера недоступна на этом устройстве. Введите номер шкафчика вручную.')}</p>}
      {problem && <p className="alert" role="alert">{problem}</p>}
      <form onSubmit={submit} className="scan-manual">
        <label>{t('Или введите номер шкафчика')}
          <input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} placeholder="C1-101" />
        </label>
        <button type="submit">{t('Найти')}</button>
      </form>
    </dialog>
  );
}
