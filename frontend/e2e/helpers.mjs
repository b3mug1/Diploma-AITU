import { ADMIN, PASSWORD, STUDENT, TECH } from './accounts.mjs';

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || 8100}/api/v1`;

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

export async function login(username) {
  return (await call('/auth/login', { method: 'POST', body: { username, password: PASSWORD } })).access_token;
}

/** Creates the synthetic registry used by the scenarios through the API. */
export async function seed() {
  const token = await login(ADMIN);
  const student = await call('/students', { token, method: 'POST', body: { student_code: 'E2E-1', full_name: 'Synthetic Student' } });
  await call('/users', { token, method: 'POST', body: { username: STUDENT, password: PASSWORD, role: 'student', student_id: student.id } });
  const tech = await call('/users', { token, method: 'POST', body: { username: TECH, password: PASSWORD, role: 'technician', student_id: null } });
  const locker = await call('/lockers', { token, method: 'POST', body: { locker_number: 'E2E-101', location: 'Synthetic block' } });
  await call('/lockers', { token, method: 'POST', body: { locker_number: 'E2E-102', location: 'Synthetic block' } });
  await call('/assignments', { token, method: 'POST', body: { student_id: student.id, locker_id: locker.id } });
  return { token, studentId: student.id, techId: tech.id, lockerId: locker.id };
}

export async function assignRepair(token, techId) {
  const repairs = await call('/repairs', { token });
  const open = repairs.find(item => item.status === 'open');
  await call(`/repairs/${open.id}/assign`, { token, method: 'POST', body: { technician_id: techId } });
  return open.id;
}

export async function notificationTitles(username) {
  return (await call('/notifications', { token: await login(username) })).map(item => item.title);
}

export async function signIn(page, username) {
  await page.goto('/');
  await page.locator('#signin-username').fill(username);
  await page.locator('#signin-password').fill(PASSWORD);
  await page.locator('.signin-submit').click();
  await page.locator('#signin-username').waitFor({ state: 'hidden' });
}
