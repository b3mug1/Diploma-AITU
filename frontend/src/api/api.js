import { t } from '../i18n/i18n';

const base = '/api/v1';
let token = null;
export function setToken(value) { token = value; }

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
  if (!response.ok) {
    if (response.status === 401 && token) window.dispatchEvent(new Event('session-expired'));
    const payload = await response.json().catch(() => ({}));
    const detail = payload?.detail;
    throw new ApiError(
      apiMessage(detail) || t('Ошибка запроса ({status}). Проверьте введённые данные.', { status: response.status }),
      { status: response.status, detail },
    );
  }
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
