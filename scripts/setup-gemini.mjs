import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    'Run npm run setup:gemini in your interactive terminal. Never send a key in chat or as a command argument.',
  );
  process.exit(1);
}
const result = spawnSync(
  process.platform === 'win32' ? 'python' : 'python3',
  [fileURLToPath(new URL('./setup_gemini.py', import.meta.url))],
  { stdio: 'inherit', windowsHide: true },
);
if (result.error) console.error('Python is unavailable. Run npm run setup:ai first.');
process.exit(result.status ?? 1);
