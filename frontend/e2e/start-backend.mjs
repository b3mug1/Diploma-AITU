// Starts the API on a fresh SQLite database: migrate, create the administrator, serve.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ADMIN, PASSWORD } from './accounts.mjs';

const backend = resolve(import.meta.dirname, '../../backend');
const dir = mkdtempSync(join(tmpdir(), 'lockera-e2e-'));
const env = {
  ...process.env,
  DATABASE_URL: `sqlite:///${join(dir, 'e2e.db').replaceAll('\\', '/')}`,
  ADMIN_USERNAME: ADMIN,
  ADMIN_PASSWORD: PASSWORD,
  FRONTEND_ORIGINS: `http://127.0.0.1:${process.env.E2E_WEB_PORT}`,
};
const python = process.env.PYTHON || 'python';
for (const args of [['-m', 'alembic', 'upgrade', 'head'], ['-m', 'app.bootstrap']]) {
  const done = spawnSync(python, args, { cwd: backend, env, stdio: 'inherit' });
  if (done.status !== 0) process.exit(done.status || 1);
}
const server = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', process.env.E2E_API_PORT], { cwd: backend, env, stdio: 'inherit' });
const stop = () => { server.kill(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* still in use */ } };
process.on('SIGINT', () => { stop(); process.exit(0); });
process.on('SIGTERM', () => { stop(); process.exit(0); });
server.on('exit', code => { stop(); process.exit(code ?? 0); });
