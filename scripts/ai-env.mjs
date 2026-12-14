import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
export const privateAIKeys = [
  'OPENAI_API_KEY',
  'AI_MODEL',
  'AI_EDIT_MODEL',
  'AI_REASONING_EFFORT',
  'AI_GENERATION_ENABLED',
  'AI_EDITS_ENABLED',
  'DUFFEL_ACCESS_TOKEN',
  'FLIGHTS_ENABLED',
];
export function serverEnvironments(base, privatePath, testing = false) {
  const local = existsSync(privatePath) ? parseEnv(readFileSync(privatePath, 'utf8')) : {};
  const app = { ...base },
    ai = { ...base };
  for (const key of privateAIKeys) {
    delete app[key];
    if (base[key] !== undefined) ai[key] = base[key];
    else if (local[key] !== undefined) ai[key] = local[key];
  }
  if (testing)
    for (const key of ['AI_GENERATION_ENABLED', 'AI_EDITS_ENABLED', 'FLIGHTS_ENABLED'])
      ai[key] = '0';
  return { app, ai };
}
