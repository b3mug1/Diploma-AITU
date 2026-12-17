// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { exportCsv, importCsv, listAll, request, setToken, unreadNotificationCount } from './api';

afterEach(() => { setToken(null); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('includes the session bearer token on paginated notification requests', async () => {
  const fetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => Array.from({ length: 100 }, (_, id) => ({ id })) })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 100 }] });
  vi.stubGlobal('fetch', fetch);
  setToken('test-session');
  expect(await listAll('/notifications?unread_only=true')).toHaveLength(101);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/notifications?unread_only=true&offset=0&limit=100',
    '/api/v1/notifications?unread_only=true&offset=100&limit=100',
  ]);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer test-session');
});

it('reads the unread notification count from the dedicated endpoint', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ count: 7 }) });
  vi.stubGlobal('fetch', fetch);
  setToken('test-session');
  expect(await unreadNotificationCount()).toBe(7);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('/api/v1/notifications/unread-count');
});

it('expires the session on a notification 401 and preserves the API message', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ detail: 'Session expired' }) }));
  setToken('expired-session');
  const expired = vi.fn();
  window.addEventListener('session-expired', expired);
  try {
    await expect(request('/notifications')).rejects.toThrow('Session expired');
    expect(expired).toHaveBeenCalledOnce();
  } finally { window.removeEventListener('session-expired', expired); }
});

it('surfaces forbidden administrative requests without ending a valid session', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ detail: 'Administrator access required' }) }));
  setToken('student-session');
  const expired = vi.fn();
  window.addEventListener('session-expired', expired);
  try {
    await expect(request('/admin/reports/summary')).rejects.toThrow('Administrator access required');
    expect(expired).not.toHaveBeenCalled();
  } finally { window.removeEventListener('session-expired', expired); }
});

it('sends CSV import bodies as text/csv and exposes row-level errors', async () => {
  const detail = {
    message: 'Import rejected; no rows saved.',
    errors: [{ row: 2, field: 'student_code', message: 'Identifier already exists in registry.' }],
  };
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ detail }) });
  vi.stubGlobal('fetch', fetch);
  setToken('admin-session');

  await expect(importCsv('students', 'student_code,full_name\nSYN-01,Student One\n')).rejects.toMatchObject({
    name: 'ApiError',
    status: 422,
    message: 'Import rejected; no rows saved.',
    detail,
  });

  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('/api/v1/students/import');
  expect(options.method).toBe('POST');
  expect(options.headers['Content-Type']).toBe('text/csv');
  expect(options.headers.Authorization).toBe('Bearer admin-session');
  expect(options.body).toBe('student_code,full_name\nSYN-01,Student One\n');
});

it('rejects an unsupported CSV registry before calling the API', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(importCsv('users', 'a,b\n')).rejects.toThrow('Unsupported registry');
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the session token across a reload until it is cleared', async () => {
  setToken('persisted-session');
  expect(sessionStorage.getItem('lockera-session-token')).toBe('persisted-session');

  vi.resetModules();
  const fetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
  vi.stubGlobal('fetch', fetch);
  const reloaded = await import('./api');
  await reloaded.request('/students');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer persisted-session');

  reloaded.setToken(null);
  expect(sessionStorage.getItem('lockera-session-token')).toBeNull();
});

it('downloads an authenticated CSV export with the server file name', async () => {
  const blob = new Blob(['student_code,full_name\n']);
  const fetch = vi.fn().mockResolvedValueOnce({
    ok: true,
    status: 200,
    headers: { get: (name) => (name === 'Content-Disposition' ? 'attachment; filename="students_export.csv"' : null) },
    blob: async () => blob,
  });
  vi.stubGlobal('fetch', fetch);
  const createObjectURL = vi.fn(() => 'blob:export');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  setToken('admin-session');

  const filename = await exportCsv('/students/export');

  expect(filename).toBe('students_export.csv');
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/students/export',
    expect.objectContaining({ headers: { Authorization: 'Bearer admin-session' } }),
  );
  expect(createObjectURL).toHaveBeenCalledWith(blob);
  expect(click).toHaveBeenCalledOnce();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:export');
});

it('surfaces CSV export failures without saving a file', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({ detail: 'Administrator access required.' }),
  }));
  const createObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
  setToken('student-session');

  await expect(exportCsv('/students/export')).rejects.toMatchObject({
    name: 'ApiError',
    status: 403,
    message: 'Administrator access required.',
  });
  expect(createObjectURL).not.toHaveBeenCalled();
});
