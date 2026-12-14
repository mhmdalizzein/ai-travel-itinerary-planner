import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serverEnvironments } from './ai-env.mjs';
if (!process.stdin.isTTY) {
  console.error(
    'Run npm run verify:openai interactively; it requires your confirmation for one paid API request.',
  );
  process.exit(1);
}
if (process.env.AI_FREE_ONLY !== '0') {
  console.error('Paid verification is disabled. Use npm run verify:gemini.');
  process.exit(1);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const { ai } = serverEnvironments(
  process.env,
  fileURLToPath(new URL('../.env.ai.local', import.meta.url)),
);
if (!ai.OPENAI_API_KEY || !ai.AI_MODEL) {
  console.error('Run npm run setup:openai first.');
  process.exit(1);
}
const terminal = createInterface({ input: process.stdin, output: process.stdout });
console.log(
  `Model: ${ai.AI_MODEL}. This makes one paid, token-limited API request with no trip or account data.`,
);
const yes =
  (await terminal.question('Run the connection check? Type yes: ')).trim().toLowerCase() === 'yes';
terminal.close();
if (!yes) process.exit(0);
const executable = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python',
    import.meta.url,
  ),
);
const run = spawnSync(executable, ['-m', 'ai_service.verify'], {
  cwd: root,
  env: ai,
  stdio: 'inherit',
  windowsHide: true,
});
process.exit(run.status ?? 1);
