// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../api/api', () => ({ request: vi.fn(), listAll: vi.fn(), setToken: vi.fn(), hasToken: vi.fn(() => false), unreadNotificationCount: vi.fn(async () => 0) }));

import { AuthGate } from '../auth/AuthGate';
import { formatDate } from '../layout/DashboardShell';
import { serverText, setLanguage, t, useLanguage } from './i18n';
import { translations } from './translations';

const sources = import.meta.glob(['../**/*.{js,jsx}', '!../**/*.test.*', '!../i18n/**'], { query: '?raw', import: 'default', eager: true });

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); act(() => setLanguage('ru')); });

it('has a Kazakh and an English translation for every Russian text in the interface', () => {
  const problems = [];
  Object.entries(sources).forEach(([file, code]) => {
    const text = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    const rest = text.replace(/'([^'\n]*[А-Яа-яЁё][^'\n]*)'/g, (_, key) => {
      if (!translations[key]?.[0] || !translations[key]?.[1]) problems.push(`${file}: no translation for "${key}"`);
      return '';
    });
    (rest.match(/[^\n]*[А-Яа-яЁё][^\n]*/g) || []).forEach((line) => problems.push(`${file}: text outside t(): ${line.trim().slice(0, 120)}`));
  });
  expect(Object.keys(sources).length).toBeGreaterThan(10);
  expect(problems).toEqual([]);
});

it('keeps the same placeholders in every translation', () => {
  const slots = (text) => (text.match(/\{\w+\}/g) || []).sort().join();
  const broken = Object.entries(translations).filter(([key, texts]) => texts.some((text) => slots(text) !== slots(key)));
  expect(broken).toEqual([]);
});

it('switches the interface at once and remembers the choice', () => {
  function Root() { useLanguage(); return <AuthGate>{() => null}</AuthGate>; }
  render(<Root />);
  expect(screen.getByRole('heading', { name: 'Вход в систему' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'English' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Язык интерфейса: Русский' }));
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(screen.queryByRole('button', { name: 'Қазақша' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  expect(localStorage.getItem('language')).toBe('en');
  fireEvent.click(screen.getByRole('button', { name: 'Interface language: English' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'Қазақша' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Interface language: English' }));
  fireEvent.click(screen.getByRole('button', { name: 'Қазақша' }));
  expect(screen.getByRole('heading', { name: 'Жүйеге кіру' })).toBeTruthy();
});

it('translates API messages, including numbers and statuses, and leaves unknown ones as they are', () => {
  expect(serverText('Invalid credentials.')).toBe('Неверное имя пользователя или пароль.');
  expect(serverText('Repair request #4 is now resolved.')).toBe('Заявка на ремонт №4: новый статус «Решена».');
  setLanguage('kk');
  expect(serverText('Locker C1-101 has been assigned to you.')).toBe('Сізге C1-101 шкафшасы тағайындалды.');
  setLanguage('en');
  expect(serverText('Invalid credentials.')).toBe('Invalid credentials.');
  expect(serverText('Something new')).toBe('Something new');
  expect(t('{n} записей', { n: 5 })).toBe('Records: 5');
});

it('formats dates in the chosen language', () => {
  const value = new Date(2026, 11, 14, 9, 5).toISOString();
  setLanguage('kk');
  expect(formatDate(value)).toBe('2026 ж. 14 жел., 09:05');
  setLanguage('en');
  expect(formatDate(value)).toBe('14 Dec 2026, 09:05');
});

it('translates the due date reminders from the API', () => {
  const soon = 'Locker C1-101: the assignment ends on 2027-06-30. Reminder at 7 days.';
  const over = 'Locker C1-101: the assignment ended on 2027-06-30. Please vacate the locker.';
  expect(serverText(soon)).toBe('Шкафчик C1-101: назначение заканчивается 2027-06-30. Напоминание за 7 дн.');
  expect(serverText(over)).toBe('Шкафчик C1-101: назначение закончилось 2027-06-30. Освободите шкафчик.');
  expect(serverText('Assignment due date')).toBe('Срок назначения');
  act(() => setLanguage('kk'));
  expect(serverText(soon)).toBe('C1-101 шкафшасы: тағайындау 2027-06-30 күні аяқталады. Еске салу: 7 күн қалды.');
});
