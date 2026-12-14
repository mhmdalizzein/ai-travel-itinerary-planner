import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    'Run npm run setup:openai in your own interactive terminal. Never supply a key as a command argument.',
  );
  process.exit(1);
}
if (process.env.AI_FREE_ONLY !== '0') {
  console.error('Paid setup is disabled by the free-only policy. Use npm run setup:gemini.');
  process.exit(1);
}
// Let one child own console input throughout. Mixing Node readline with Windows
// hidden console input can consume keystrokes before the hidden prompt receives them.
const result = spawnSync(
  process.platform === 'win32' ? 'python' : 'python3',
  [fileURLToPath(new URL('./setup_openai.py', import.meta.url))],
  { stdio: 'inherit', windowsHide: true },
);
if (result.error) console.error('Python is unavailable. Run npm run setup:ai first.');
process.exit(result.status ?? 1);
