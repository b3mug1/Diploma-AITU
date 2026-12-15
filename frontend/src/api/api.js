import { t } from '../i18n/i18n';

const base = '/api/v1';
const TOKEN_KEY = 'lockera-session-token';
// The session survives a page reload until the browser tab is closed.
let token = null;
try { token = sessionStorage.getItem(TOKEN_KEY); } catch { token = null; }

export function setToken(value) {
  token = value;
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, value);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch { /* storage can be blocked; the session then lasts until reload */ }
}

export function hasToken() { return Boolean(token); }

export class ApiError extends Error {
  constructor(message, { status, detail } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function apiMessage(detail) {
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object' && typeof detail.message === 'string') return detail.message;
  return null;
}

async function failure(response) {
  if (response.status === 401 && token) window.dispatchEvent(new Event('session-expired'));
  const payload = await response.json().catch(() => ({}));
  const detail = payload?.detail;
  return new ApiError(
    apiMessage(detail) || t('Ошибка запроса ({status}). Проверьте введённые данные.', { status: response.status }),
    { status: response.status, detail },
  );
}

export async function request(path, { method = 'GET', body, rawBody } = {}) {
  const hasRawBody = rawBody !== undefined;
  const hasBody = body !== undefined;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (hasRawBody) headers['Content-Type'] = 'text/csv';
  else if (hasBody) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: hasRawBody ? rawBody : hasBody ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw await failure(response);
  return response.status === 204 ? null : response.json();
}

export async function listAll(path) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const page = await request(`${path}${path.includes('?') ? '&' : '?'}offset=${offset}&limit=100`);
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}

export async function importCsv(registry, csv) {
  if (registry !== 'students' && registry !== 'lockers') {
    throw new Error(`Unsupported registry: ${registry}`);
  }
  return request(`/${registry}/import`, { method: 'POST', rawBody: csv });
}

export async function unreadNotificationCount() {
  const rows = await listAll('/notifications?unread_only=true');
  return rows.length;
}

function filenameFromDisposition(disposition, fallback) {
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposition || '');
  if (!match) return fallback;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

/** Downloads an authenticated CSV export and saves it with the server file name. */
export async function exportCsv(path, fallbackName = 'export.csv') {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw await failure(response);
  const blob = await response.blob();
  const filename = filenameFromDisposition(response.headers?.get?.('Content-Disposition'), fallbackName);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}
