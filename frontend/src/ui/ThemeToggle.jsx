import React from 'react';
import { t } from '../i18n/i18n';
import { Icon } from './Icon';
import { setTheme, useTheme } from './theme';

/** Switches between the light and the dark theme. */
export function ThemeToggle({ className = 'round-button', withLabel = false }) {
  const dark = useTheme() === 'dark';
  const label = dark ? t('Светлая тема') : t('Тёмная тема');
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      <Icon name={dark ? 'sun' : 'moon'} size={20} />{withLabel && label}
    </button>
  );
}
