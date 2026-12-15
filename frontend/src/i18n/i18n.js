import { useSyncExternalStore } from 'react';
import { serverMessages } from './serverMessages';
import { translations } from './translations';

export const languages = [
  { id: 'kk', short: 'Қаз', name: 'Қазақша' },
  { id: 'ru', short: 'Рус', name: 'Русский' },
  { id: 'en', short: 'Eng', name: 'English' },
];

const STORAGE_KEY = 'language';
const listeners = new Set();

// Storage can be blocked by the browser; the interface then starts in Russian.
function readLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return languages.some((item) => item.id === saved) ? saved : 'ru';
  } catch { return 'ru'; }
}

let language = readLanguage();
if (typeof document !== 'undefined') document.documentElement.lang = language;

export function getLanguage() { return language; }

export function setLanguage(next) {
  language = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* the choice lasts until reload */ }
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the component, and everything below it, when the language changes. */
export function useLanguage() { return useSyncExternalStore(subscribe, getLanguage); }

function fill(text, params) {
  return text.replace(/\{(\w+)\}/g, (slot, name) => (name in params ? String(params[name]) : slot));
}

/** The Russian text is the key; `{name}` slots are filled from params. */
export function t(text, params = {}) {
  const translated = language === 'ru' ? text : translations[text]?.[language === 'kk' ? 0 : 1];
  return fill(String(translated ?? text ?? ''), params);
}

const statusNames = {
  available: 'Свободен', occupied: 'Занят', maintenance: 'На ремонте', out_of_service: 'Недоступен',
  open: 'Новая', assigned: 'Назначена', in_progress: 'В работе', resolved: 'Решена', cancelled: 'Отменена',
};
export function statusName(status) { return t(statusNames[status] || status); }

const patterns = serverMessages.map(([source, ru, kk]) => {
  const names = [];
  const pattern = source.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, name) => { names.push(name); return '(.+?)'; });
  return { regex: new RegExp(`^${pattern}$`), names, ru, kk };
});

/** The API answers in English. Unknown messages are shown unchanged. */
export function serverText(message) {
  if (typeof message !== 'string' || language === 'en') return message;
  const text = message.replace(/^Value error, /, '');
  for (const { regex, names, ru, kk } of patterns) {
    const match = regex.exec(text);
    if (match) {
      return fill(language === 'kk' ? kk : ru, Object.fromEntries(names.map((name, index) => (
        [name, name === 'status' ? statusName(match[index + 1]) : match[index + 1]]
      ))));
    }
  }
  return message;
}

const kazakhMonths = ['қаң.', 'ақп.', 'нау.', 'сәу.', 'мам.', 'мау.', 'шіл.', 'там.', 'қыр.', 'қаз.', 'қар.', 'жел.'];

/** "2026-12" as a short month name. */
export function monthText(key) {
  const [year, month] = key.split('-').map(Number);
  if (language === 'kk') return kazakhMonths[month - 1];
  return new Date(year, month - 1, 1).toLocaleDateString(language === 'en' ? 'en-GB' : 'ru-RU', { month: 'short' }).replace('.', '');
}

/** A date without the time of day. */
export function dayText(date) {
  if (language === 'kk') return `${date.getFullYear()} ж. ${date.getDate()} ${kazakhMonths[date.getMonth()]}`;
  return date.toLocaleDateString(language === 'en' ? 'en-GB' : 'ru-RU', { dateStyle: 'medium' });
}

export function dateText(date) {
  if (language === 'kk') {
    // Not every browser ships Kazakh date formats.
    const two = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()} ж. ${date.getDate()} ${kazakhMonths[date.getMonth()]}, ${two(date.getHours())}:${two(date.getMinutes())}`;
  }
  return date.toLocaleString(language === 'en' ? 'en-GB' : 'ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
}
