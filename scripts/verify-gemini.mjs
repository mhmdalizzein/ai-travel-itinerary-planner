import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serverEnvironments } from './ai-env.mjs';
if (!process.stdin.isTTY) {
  console.error('Run npm run verify:gemini interactively to confirm the free-quota check.');
  process.exit(1);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const { ai } = serverEnvironments(
  process.env,
  fileURLToPath(new URL('../.env.ai.local', import.meta.url)),
);
if (
  (ai.AI_PROVIDER ?? 'gemini') !== 'gemini' ||
  ai.AI_FREE_ONLY === '0' ||
  ai.GEMINI_FREE_PROJECT_CONFIRMED !== '1' ||
  !ai.GEMINI_API_KEY ||
  !['gemini-3.1-flash-lite', 'gemini-3-flash-preview'].includes(ai.AI_MODEL)
) {
  console.error('Run npm run setup:gemini with a Free-tier project and billing disabled first.');
  process.exit(1);
}
const terminal = createInterface({ input: process.stdin, output: process.stdout });
console.log(
  `Gemini model: ${ai.AI_MODEL}. One small request uses your free quota; no trip/account data is sent.`,
);
const yes =
  (await terminal.question('Run the free-quota connection check? Type yes: '))
    .trim()
    .toLowerCase() === 'yes';
terminal.close();
if (!yes) process.exit(0);
const python = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
const result = spawnSync(python, ['-m', 'ai_service.verify'], {
  cwd: root,
  env: ai,
  stdio: 'inherit',
  windowsHide: true,
});
process.exit(result.status ?? 1);
