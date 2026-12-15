import React, { useMemo } from 'react';
import QRCode from 'qrcode';

const QUIET_ZONE = 3;

/** A QR code drawn as one SVG path, so nothing from the encoder is injected as markup. */
export function QrCode({ value, label, size = 160 }) {
  const { path, count } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const side = modules.size;
    let d = '';
    for (let row = 0; row < side; row += 1) {
      for (let col = 0; col < side; col += 1) if (modules.data[row * side + col]) d += `M${col} ${row}h1v1h-1z`;
    }
    return { path: d, count: side };
  }, [value]);
  const box = count + QUIET_ZONE * 2;
  return (
    <svg viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${box} ${box}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={box} height={box} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
