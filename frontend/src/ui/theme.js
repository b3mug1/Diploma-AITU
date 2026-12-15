import { useSyncExternalStore } from 'react';

const KEY = 'theme';
const COLORS = { light: '#eceef2', dark: '#0d0f14' };
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const listeners = new Set();

function readChoice() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch { return null; }
}

// null means "follow the device".
let choice = readChoice();

export function getTheme() {
  return choice ?? (media?.matches ? 'dark' : 'light');
}

function apply() {
  const theme = getTheme();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && !document.querySelector('.signin')) meta.content = COLORS[theme];
  listeners.forEach((listener) => listener());
}

export function setTheme(theme) {
  choice = theme === 'dark' || theme === 'light' ? theme : null;
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch { /* the choice just is not remembered */ }
  apply();
}

export function useTheme() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, getTheme, () => 'light');
}

if (typeof document !== 'undefined') {
  apply();
  media?.addEventListener?.('change', () => { if (!choice) apply(); });
}
