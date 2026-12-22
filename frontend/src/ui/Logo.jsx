import React from 'react';

const SQUARES = [[11, 19], [26, 19], [41, 19], [11, 34], [41, 34], [11, 49], [26, 49]];

/**
 * The Qulyp mark: a "Q" with a padlock shackle, in the current text colour.
 * `solid` is the small-size drawing (menu, tab), as in public/brand/qulyp-mark.svg;
 * otherwise the Q is made of locker doors, as in public/brand/qulyp-logo.svg.
 */
export function Logo({ className, size = 40, solid = false }) {
  return (
    <svg className={className} viewBox="0 0 64 68" width={size} height={Math.round((size * 68) / 64)} fill="currentColor" aria-hidden="true" focusable="false">
      {solid ? <>
        <path d="M22 22V14a10 10 0 0 1 20 0v8" fill="none" stroke="currentColor" strokeWidth="6" />
        <path fillRule="evenodd" d="M21 19h22a10 10 0 0 1 10 10v23a10 10 0 0 1-10 10H21a10 10 0 0 1-10-10V29a10 10 0 0 1 10-10zm4 13a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V34a2 2 0 0 0-2-2z" />
        <path d="M37 45l18 18" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
      </> : <>
        <path d="M22 20v-7a10 10 0 0 1 20 0v7" fill="none" stroke="currentColor" strokeWidth="5" />
        {SQUARES.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="12" height="12" rx="3" />)}
        <rect x="45" y="45" width="10" height="22" rx="3" transform="rotate(-45 50 56)" />
      </>}
    </svg>
  );
}
