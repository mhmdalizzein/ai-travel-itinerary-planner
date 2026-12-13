import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';
const version = spawnSync(
  python,
  [
    '-c',
    'import sys; sys.exit(0 if sys.version_info >= (3, 11) else "Python 3.11 or newer is required for the planning service.")',
  ],
  { cwd: root, stdio: 'inherit', windowsHide: true },
);
if (version.status !== 0) {
  if (version.error) console.error(version.error.message);
  process.exit(version.status ?? 1);
}

for (const [command, args] of [
  [python, ['-m', 'venv', '.venv']],
  [
    fileURLToPath(
      new URL(
        process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
        import.meta.url,
      ),
    ),
    ['-m', 'pip', 'install', '-r', 'ai_service/requirements.txt'],
  ],
]) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
