import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const testing = process.argv.includes('--test');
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
        REGISTER_LIMIT: '100',
        LOGIN_LIMIT: '100',
        LOGIN_IP_LIMIT: '200',
      }
    : {}),
  APP_ORIGIN: `http://127.0.0.1:${webPort}`,
  VITE_API_TARGET: `http://127.0.0.1:${apiPort}`,
};
const children = [
  spawn(
    'php',
    ['-S', `127.0.0.1:${apiPort}`, '-t', 'backend/public', 'backend/public/router.php'],
    { cwd: root, env, stdio: 'inherit', windowsHide: true },
  ),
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
      ...(!testing ? ['--open'] : []),
    ],
    {
      cwd: fileURLToPath(new URL('../frontend', import.meta.url)),
      env,
      stdio: 'inherit',
      windowsHide: true,
    },
  ),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
