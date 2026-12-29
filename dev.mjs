import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const backend = { name: 'Backend', host: '127.0.0.1', port: 5000, path: '/api/health/postgres', field: 'postgres',
  cwd: join(root, 'server'), dependency: 'node_modules/express/package.json', args: ['src/server.js'] };
const frontend = { name: 'Frontend', host: '127.0.0.1', port: 5173, path: '/api/health', field: 'database',
  cwd: join(root, 'client'), dependency: 'node_modules/vite/bin/vite.js', args: ['node_modules/vite/bin/vite.js', '--strictPort'] };

async function healthy(service) {
  const origin = `http://${service.host}:${service.port}`;
  try {
    const response = await fetch(origin + service.path, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const data = await response.json();
    if (data.success !== true || data[service.field] !== 'connected') return false;
    if (service !== frontend) return true;
    const page = await fetch(`${origin}/`, { signal: AbortSignal.timeout(1500) });
    return page.ok && (await page.text()).includes('<title>Virtual Healthcare Platform</title>');
  } catch {
    return false;
  }
}

function listening({ host, port }) {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    function finish(open) {
      socket.destroy();
      resolve(open);
    }
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

async function ensureService(service) {
  if (await healthy(service)) {
    console.log(`${service.name} already running on port ${service.port}.`);
    return;
  }

  let child, logPath, spawnError;
  if (!await listening(service)) {
    if (!existsSync(join(service.cwd, service.dependency))) {
      throw new Error(`Install dependencies in ${service.cwd} with npm ci, then try again.`);
    }
    logPath = join(mkdtempSync(join(tmpdir(), 'vph-dev-')), `${service.name.toLowerCase()}.log`);
    const output = openSync(logPath, 'a');
    try {
      child = spawn(process.execPath, service.args, {
        cwd: service.cwd, detached: true, windowsHide: true, stdio: ['ignore', output, output],
      });
      child.once('error', (error) => { spawnError = error; });
      child.unref();
    } finally {
      closeSync(output);
    }
  }

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (await healthy(service)) {
      console.log(`${service.name} ready on port ${service.port}${logPath ? ` (log: ${logPath})` : ''}.`);
      return;
    }
    if (spawnError || child?.exitCode != null) break;
    await delay(400);
  }

  if (child && child.exitCode === null) child.kill();
  if (logPath) {
    const stage = readFileSync(logPath, 'utf8').match(/^Startup failed during ([a-zA-Z -]+)\.$/m)?.[1];
    const reason = stage ? ` Startup stopped during ${stage}.` : '';
    throw new Error(`${service.name} did not become ready on port ${service.port}.${reason} See ${logPath}`);
  }
  throw new Error(`Port ${service.port} is occupied, but did not respond as a healthy VHP ${service.name.toLowerCase()}.`);
}

async function takeWindowsStartupLock() {
  if (process.platform !== 'win32') return null;
  // Windows releases the named pipe automatically even if a launcher exits unexpectedly.
  const key = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const pipe = String.raw`\\.\pipe\vph-dev-${key}`;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const guard = createServer((socket) => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        guard.once('error', reject);
        guard.listen(pipe, resolve);
      });
      return guard;
    } catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error;
      await delay(250);
    }
  }
  throw new Error('Another VHP startup is still in progress.');
}

let guard;
try {
  const mode = process.argv[2];
  if (mode !== 'server' && mode !== 'client') throw new Error('Use npm run dev in server or client.');
  guard = await takeWindowsStartupLock();
  await ensureService(backend);
  if (mode === 'client') {
    await ensureService(frontend);
    console.log('Open the VHP frontend at http://localhost:5173 or http://127.0.0.1:5173.');
    console.log('http://vhp.localhost:5173 works after adding the local hosts entry.');
  }
} catch (error) {
  console.error(`VHP startup: ${error.message}`);
  process.exitCode = 1;
} finally {
  guard?.close();
}
