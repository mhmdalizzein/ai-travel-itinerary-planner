import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const python = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
const result = spawnSync(python, ['-m', 'pytest', 'ai_service/tests', '-q'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'inherit',
  windowsHide: true,
});
if (result.error) console.error('Run npm run setup:ai first.');
process.exit(result.status ?? 1);
