// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { setLanguage } from '../i18n/i18n';
import { ThemeToggle } from './ThemeToggle';
import { getTheme, setTheme } from './theme';

beforeEach(() => { localStorage.clear(); act(() => setTheme(null)); });
afterEach(() => { cleanup(); act(() => { setTheme(null); setLanguage('ru'); }); });

it('follows the device until the user chooses a theme', () => {
  expect(getTheme()).toBe('light');
  expect(document.documentElement.dataset.theme).toBe('light');
});

it('switches the whole page and remembers the choice', () => {
  render(<ThemeToggle />);
  fireEvent.click(screen.getByRole('button', { name: 'Тёмная тема' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
  fireEvent.click(screen.getByRole('button', { name: 'Светлая тема' }));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(localStorage.getItem('theme')).toBe('light');
});

it('names the button in the interface language', () => {
  act(() => setLanguage('en'));
  render(<ThemeToggle />);
  expect(screen.getByRole('button', { name: 'Dark theme' })).toBeTruthy();
});
