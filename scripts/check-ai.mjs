import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const python = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
for (const args of [
  ['-m', 'ruff', 'check', 'ai_service', 'scripts/setup_openai.py', 'scripts/setup_gemini.py'],
  [
    '-m',
    'ruff',
    'format',
    '--check',
    'ai_service',
    'scripts/setup_openai.py',
    'scripts/setup_gemini.py',
  ],
]) {
  const result = spawnSync(python, args, {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
