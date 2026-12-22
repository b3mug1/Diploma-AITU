import React from 'react';

const paths = {
  lockers: 'M4 3h16v18H4z M12 3v18 M8 7h.5 M16 7h.5 M9 12v2 M15 12v2',
  students: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21a7 7 0 0 1 14 0 M16 4a4 4 0 0 1 0 7 M18 15a7 7 0 0 1 4 6',
  assignments: 'M7 4 3 8l4 4 M3 8h14 M17 12l4 4-4 4 M21 16H7',
  repairs: 'M14.5 6.5a4 4 0 0 0 5 5L11 20a2.5 2.5 0 0 1-3.5-3.5l8.500-8.500 M14.5 6.5 17 4a4.5 4.5 0 0 0-5.500 5.500',
  users: 'M12 3 4 6v6c0 5 3.500 7.500 8 9 4.500-1.500 8-4 8-9V6z M9 12l2 2 4-4',
  notifications: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8 M10 21h4',
  audit: 'M3 12a9 9 0 1 0 3-6.700L3 8 M3 3v5h5 M12 8v5l3 2',
  reports: 'M4 20V10 M10 20V4 M16 20v-8 M22 20H2',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3 M16 4h3a1 1 0 0 1 1 1v3 M20 16v3a1 1 0 0 1-1 1h-3 M8 20H5a1 1 0 0 1-1-1v-3 M4 12h16',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2 M18 14h2 M14 18h2v2 M20 17v3h-3',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M4.900 4.900l1.400 1.400 M17.700 17.700l1.400 1.400 M2 12h2 M20 12h2 M4.900 19.100l1.400-1.400 M17.700 6.300l1.400-1.400',
  moon: 'M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z',
  logout: 'M10 4H4v16h6 M15 8l4 4-4 4 M19 12H9',
  refresh: 'M20 11a8 8 0 1 0-2 6 M20 5v6h-6',
  plus: 'M12 5v14 M5 12h14',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  download: 'M12 4v12 M7 11l5 5 5-5 M4 20h16',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M20 20l-4-4',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  table: 'M3 5h18v14H3z M3 10h18 M9 10v9',
  check: 'M5 13l4 4L19 7',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  panel: 'M4 5h16v14H4z M10 5v14 M16 10l-2 2 2 2',
  chevron: 'm6 9 6 6 6-6',
  close: 'M6 6l12 12 M18 6 6 18',
  arrow: 'M7 17 17 7 M8 7h9v9',
  arrowRight: 'M4 12h16 M13 5l7 7-7 7',
  pause: 'M8 5v14 M16 5v14',
  play: 'M6 4l13 8-13 8z',
  send: 'M21 3 3 10l7 4 4 7z M21 3 10 14',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21a8 8 0 0 1 16 0',
  guide: 'M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z M4 17a3 3 0 0 1 3-3h12 M8 8h7',
  key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M11 12l9-9 M16 7l3 3',
  alert: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 8v5 M12 16h.01',
  eye: 'M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  eyeOff: 'M4 4l16 16 M9.900 5.700A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-2.700 3.400 M6.300 7.300A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4.200-1 M9.900 9.900a3 3 0 0 0 4.200 4.200',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
};

export function Icon({ name, size = 18 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] || paths.lockers} />
    </svg>
  );
}
