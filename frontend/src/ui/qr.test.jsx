// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { afterEach, expect, it, vi } from 'vitest';

import { QrCode } from './QrCode';
import { ScanDialog } from './ScanDialog';
import { lockerLink, parseLockerCode } from './qr';

afterEach(cleanup);

it('builds the sticker address from the locker number', () => {
  expect(lockerLink('C1-101', 'https://locker.example')).toBe('https://locker.example/l/C1-101');
  expect(lockerLink('A 1/2', 'https://locker.example')).toBe('https://locker.example/l/A%201%2F2');
});

it('reads a locker number from a sticker address or from typed text', () => {
  expect(parseLockerCode('https://locker.example/l/SYN-C1-101')).toBe('SYN-C1-101');
  expect(parseLockerCode('https://locker.example/l/A%201')).toBe('A 1');
  expect(parseLockerCode('  c1-101 ')).toBe('c1-101');
});

it('rejects other addresses, markup and empty text', () => {
  ['', '   ', 'https://locker.example/', 'https://locker.example/admin', 'https://locker.example/l/a/b',
    '<script>alert(1)</script>', 'javascript:alert(1)', 'x'.repeat(65)].forEach((text) => expect(parseLockerCode(text)).toBeNull());
});

it('draws a QR code as a labelled SVG path', () => {
  const { container } = render(<QrCode value="https://locker.example/l/C1-101" label="QR-код" />);
  expect(screen.getByRole('img', { name: 'QR-код' })).toBeTruthy();
  expect(container.querySelector('path').getAttribute('d').length).toBeGreaterThan(100);
});

it('takes a locker number typed by hand and shows a hint for nonsense', () => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  const onCode = vi.fn();
  render(<ScanDialog onClose={() => {}} onCode={onCode} />);
  const field = screen.getByPlaceholderText('C1-101');
  fireEvent.change(field, { target: { value: '<b>' } });
  fireEvent.click(screen.getByRole('button', { name: 'Найти' }));
  expect(onCode).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.change(field, { target: { value: 'C1-101' } });
  act(() => { fireEvent.click(screen.getByRole('button', { name: 'Найти' })); });
  expect(onCode).toHaveBeenCalledWith('C1-101');
});

it('prints a sticker that the scanner can read back', () => {
  const link = lockerLink('SYN-C1-102', 'https://locker.example');
  const { modules } = QRCode.create(link, { errorCorrectionLevel: 'M' });
  const scale = 6;
  const margin = 4;
  const width = (modules.size + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const col = Math.floor(x / scale) - margin;
      const row = Math.floor(y / scale) - margin;
      if (col >= 0 && row >= 0 && col < modules.size && row < modules.size && modules.data[row * modules.size + col]) {
        const at = (y * width + x) * 4;
        pixels[at] = 0; pixels[at + 1] = 0; pixels[at + 2] = 0;
      }
    }
  }
  const found = jsQR(pixels, width, width);
  expect(found?.data).toBe(link);
  expect(parseLockerCode(found.data)).toBe('SYN-C1-102');
});
