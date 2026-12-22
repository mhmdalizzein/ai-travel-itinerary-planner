import { existsSync, readFileSync } from 'node:fs';
import { serverEnvironments } from './ai-env.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const testing = process.argv.includes('--test');
function fileMailTransport() {
  const file = new URL('../backend/.env', import.meta.url);
  if (!existsSync(file)) return '';
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith('MAIL_TRANSPORT='));
  return line ? line.slice('MAIL_TRANSPORT='.length).trim() : '';
}
const preview = process.argv.includes('--preview');
const webPort = testing ? 5175 : preview ? 5181 : 5180;
const apiPort = testing ? 8011 : preview ? 8012 : 8010;
if (!process.env.DB_HOST) {
  console.log('Preparing the local MySQL database…');
  const database = spawnSync('python', ['scripts/local_db.py', 'start'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (database.status !== 0) process.exit(database.status ?? 1);
}
const env = {
  ...process.env,
  ...(testing
    ? {
        STORAGE_PATH: fileURLToPath(
          new URL(`../backend/storage/tests-${process.pid}`, import.meta.url),
        ),
        AI_EDITS_ENABLED: '0',
        AI_GENERATION_ENABLED: '0',
        FLIGHTS_ENABLED: '0',
        // Tests never call the real map service for an automatic hotel.
        HOTEL_AUTO_PICK: '0',
        DAY_FRAME: '0',
        PRICE_ESTIMATES: '0',
        SIGHT_HOURS: '0',
        OFFICIAL_PRICES: '0',
        REGISTER_LIMIT: '100',
        LOGIN_LIMIT: '100',
        LOGIN_IP_LIMIT: '200',
        // Each test run starts without remembered places.
        PLACE_CACHE_FILE: fileURLToPath(
          new URL(`../backend/storage/places-cache-test-${process.pid}.json`, import.meta.url),
        ),
        STAY_SEARCH_FIXTURES: fileURLToPath(
          new URL('../tests/frontend/data/nominatim.json', import.meta.url),
        ),
        // Browser tests sign their own Google-style tokens with a key written here.
        GOOGLE_CLIENT_ID: 'itinerary-test.apps.googleusercontent.com',
        GOOGLE_CERTS_URL: fileURLToPath(
          new URL('../backend/storage/google-test-certs.json', import.meta.url),
        ),
      }
    : {}),
  // Without a real sender, local servers write emails to backend/storage/.../outbox.
  // Tests always use the outbox; otherwise a sender set in backend/.env (e.g. resend) is kept.
  MAIL_TRANSPORT: process.env.MAIL_TRANSPORT || (testing ? 'log' : fileMailTransport() || 'log'),
  APP_ORIGIN: `http://127.0.0.1:${webPort}`,
  VITE_API_TARGET: `http://127.0.0.1:${apiPort}`,
};
const aiPort = testing ? 8021 : preview ? 8022 : 8020;
env.AI_SERVICE_PORT = String(aiPort);
env.PLANNING_LIMIT = testing ? '1000' : '20';
const aiPython = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
if (!existsSync(aiPython)) {
  console.error('Install the planning service once with: npm run setup:ai');
  process.exit(1);
}
const serverEnv = serverEnvironments(
  env,
  fileURLToPath(new URL('../.env.ai.local', import.meta.url)),
  testing,
);
// --no-open: no browser tab (the Claude app's preview starts the servers this way).
let reopened = process.argv.includes('--no-open'); // the browser opens once, not again after a restart
const starts = [
  () =>
    spawn(aiPython, ['-m', 'ai_service', '--port', String(aiPort)], {
      cwd: root,
      env: serverEnv.ai,
      stdio: 'inherit',
      windowsHide: true,
    }),
  () =>
    spawn(
      'php',
      ['-S', `127.0.0.1:${apiPort}`, '-t', 'backend/public', 'backend/public/router.php'],
      { cwd: root, env: serverEnv.app, stdio: 'inherit', windowsHide: true },
    ),
  () =>
    spawn(
      process.execPath,
      [
        fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)),
        ...(preview ? ['preview'] : []),
        '--host',
        '127.0.0.1',
        '--port',
        String(webPort),
        '--strictPort',
        ...(!testing && !reopened ? ['--open'] : []),
      ],
      {
        cwd: fileURLToPath(new URL('../frontend', import.meta.url)),
        env: serverEnv.app,
        stdio: 'inherit',
        windowsHide: true,
      },
    ),
];
const children = starts.map((start) => start());
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === 'win32' && child.pid)
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    else child.kill();
  }
  process.exitCode = code;
}
const names = ['Planning service', 'PHP API', 'Frontend server'];
const restarts = names.map(() => []);
function watch(index) {
  const child = children[index];
  child.on('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`${names[index]} exited (${signal ?? code ?? 'unknown status'}).`);
    // Outside tests a crashed part is started again, so open pages keep working; tests stop
    // so the failure is seen. Five crashes in ten minutes means something is really wrong.
    const now = Date.now();
    restarts[index] = restarts[index].filter((t) => now - t < 600_000);
    if (testing || restarts[index].length >= 5) return stop(code ?? 1);
    restarts[index].push(now);
    reopened = true;
    console.error(`Starting the ${names[index]} again.`);
    setTimeout(() => {
      if (stopping) return;
      children[index] = starts[index]();
      watch(index);
    }, 1000);
  });
}
children.forEach((_, index) => watch(index));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
