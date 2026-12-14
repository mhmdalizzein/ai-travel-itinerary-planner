import { writeFileSync, existsSync, readFileSync, chmodSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { emitKeypressEvents } from 'node:readline';
const path = fileURLToPath(new URL('../.env.ai.local', import.meta.url));
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    'Run npm run setup:openai in your own interactive terminal. Never supply the key as a command argument.',
  );
  process.exit(1);
}
const terminal = createInterface({ input: process.stdin, output: process.stdout });
console.log('OpenAI setup for this project only. API usage is billed separately from ChatGPT.');
console.log('This command saves a server-only key locally; it makes no API calls.');
if (
  existsSync(path) &&
  (await terminal.question('Replace the existing private AI settings? Type yes: '))
    .trim()
    .toLowerCase() !== 'yes'
) {
  terminal.close();
  process.exit(0);
}
const enable =
  (
    await terminal.question(
      'Enable paid AI building and editing when you press Build/Preview change? Type yes: ',
    )
  )
    .trim()
    .toLowerCase() === 'yes';
if (!enable) {
  terminal.close();
  process.exit(0);
}
const model = (await terminal.question('Model [gpt-6.2-sol]: ')).trim() || 'gpt-6.2-sol';
if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(model)) {
  console.error('Use a valid model ID.');
  terminal.close();
  process.exit(1);
}
terminal.close();
process.stdout.write('Paste your API key (hidden), then press Enter: ');
emitKeypressEvents(process.stdin);
process.stdin.setRawMode(true);
process.stdin.resume();
const key = await new Promise((resolve, reject) => {
  let value = '';
  function finish() {
    process.stdin.off('keypress', press);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write('\n');
  }
  function press(text, button = {}) {
    if (button.ctrl && button.name === 'c') {
      finish();
      reject(new Error('Setup cancelled.'));
      return;
    }
    if (button.name === 'return' || button.name === 'enter') {
      finish();
      resolve(value.trim());
      return;
    }
    if (button.name === 'backspace') {
      value = value.slice(0, -1);
      return;
    }
    if (text && !button.ctrl && !button.meta) value += text.replace(/[^\x21-\x7e]/g, '');
  }
  process.stdin.on('keypress', press);
}).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
if (!key || key.length < 20 || key.length > 500) {
  console.error('The API key length is invalid. No settings were saved.');
  process.exit(1);
}
const existing = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
const preserved = Object.entries(existing)
  .filter(([name]) => ['DUFFEL_ACCESS_TOKEN', 'FLIGHTS_ENABLED'].includes(name))
  .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
  .join('\n');
const effort = model.startsWith('gpt-6') ? 'AI_REASONING_EFFORT=low\n' : '';
writeFileSync(
  path,
  `${preserved ? preserved + '\n' : ''}OPENAI_API_KEY=${JSON.stringify(key)}\nAI_MODEL=${JSON.stringify(model)}\nAI_EDIT_MODEL=${JSON.stringify(model)}\n${effort}AI_GENERATION_ENABLED=1\nAI_EDITS_ENABLED=1\n`,
  { mode: 0o600 },
);
chmodSync(path, 0o600);
console.log('Saved .env.ai.local, excluded from Git and frontend configuration.');
console.log(
  'Restart npm run dev. Builds and text proposals will use OpenAI; missing credits/access will be explained by the app.',
);
console.log('To turn AI off, remove .env.ai.local or set both AI enable flags to 0.');
