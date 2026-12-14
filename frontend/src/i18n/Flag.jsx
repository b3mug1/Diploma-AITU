import React from 'react';

// Drawn here because Windows shows flag emoji as plain letters.
const flags = {
  kk: <>
    <path fill="#00abc2" d="M0 0h30v20H0z" />
    <g fill="#ffe100">
      <circle cx="16" cy="8" r="3" />
      <path d="M8.500 10.500c2 4 5 5.500 7.500 4 2.500 1.500 5.500 0 7.500-4-2 1.700-4.500 2.500-7.500 2.500s-5.500-.8-7.500-2.500z" />
      <path d="M2 2h1.600v16H2z" opacity=".9" />
    </g>
    <circle cx="16" cy="8" r="4.200" fill="none" stroke="#ffe100" strokeWidth="1.300" strokeDasharray=".75 .9" />
  </>,
  ru: <><path fill="#fff" d="M0 0h30v20H0z" /><path fill="#0039a6" d="M0 6.670h30V20H0z" /><path fill="#d52b1e" d="M0 13.330h30V20H0z" /></>,
  en: <>
    <path fill="#012169" d="M0 0h30v20H0z" />
    <path stroke="#fff" strokeWidth="4" d="m0 0 30 20M30 0 0 20" />
    <path stroke="#c8102e" strokeWidth="1.500" d="m0 0 30 20M30 0 0 20" />
    <path stroke="#fff" strokeWidth="6.500" d="M15 0v20M0 10h30" />
    <path stroke="#c8102e" strokeWidth="3.800" d="M15 0v20M0 10h30" />
  </>,
};

export function Flag({ language }) {
  return <svg className="flag" viewBox="0 0 30 20" width="21" height="14" aria-hidden="true">{flags[language]}</svg>;
}
