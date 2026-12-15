const CODE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u;

/** The address a locker sticker opens: the site itself, then the locker number. */
export function lockerLink(number, origin = window.location.origin) {
  return `${origin}/l/${encodeURIComponent(number)}`;
}

/** Takes what a QR code or a typed field contains and returns a locker number, or null. */
export function parseLockerCode(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  let candidate = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const match = new URL(value).pathname.match(/^\/l\/([^/]+)\/?$/);
      if (!match) return null;
      candidate = decodeURIComponent(match[1]);
    } catch { return null; }
  }
  return CODE.test(candidate) ? candidate : null;
}
