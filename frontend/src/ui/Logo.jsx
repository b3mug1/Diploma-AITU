import React, { useId } from 'react';

/** The Qulyp mark: a locker door with a keyhole. Same drawing as public/brand/qulyp-mark.svg. */
export function Logo({ className, size = 40 }) {
  const gradient = `logo-${useId().replace(/\W/g, '')}`;
  return (
    <svg className={className} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b2b2f" />
          <stop offset="1" stopColor="#0b0b0c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${gradient})`} />
      <rect x="17" y="12" width="30" height="40" rx="7" fill="#fff" />
      <rect x="24" y="19" width="16" height="3" rx="1.5" fill="#0b0b0c" opacity=".2" />
      <rect x="24" y="25" width="16" height="3" rx="1.5" fill="#0b0b0c" opacity=".28" />
      <circle cx="32" cy="38" r="4.6" fill="#0d0e12" />
      <path d="M30.3 40.5h3.4l1.1 7h-5.6z" fill="#0d0e12" />
    </svg>
  );
}
