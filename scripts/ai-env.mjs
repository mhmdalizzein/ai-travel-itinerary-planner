import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
export const privateAIKeys = [
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'AI_PROVIDER',
  'AI_FREE_ONLY',
  'GEMINI_FREE_PROJECT_CONFIRMED',
  'AI_MODEL',
  'AI_EDIT_MODEL',
  'AI_REASONING_EFFORT',
  'AI_GENERATION_ENABLED',
  'AI_EDITS_ENABLED',
  'DUFFEL_ACCESS_TOKEN',
  'FLIGHTS_ENABLED',
  'TAVILY_API_KEY',
  'SERPAPI_API_KEY',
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
  // This application's launcher always enforces the owner's free-only policy.
  ai.AI_FREE_ONLY = '1';
  delete ai.OPENAI_API_KEY;
  if (local.AI_FREE_ONLY === '1' && local.AI_PROVIDER === 'gemini') {
    for (const name of [
      'AI_PROVIDER',
      'GEMINI_API_KEY',
      'AI_MODEL',
      'AI_EDIT_MODEL',
      'GEMINI_FREE_PROJECT_CONFIRMED',
    ]) {
      if (local[name] !== undefined) ai[name] = local[name];
    }
  }
  if (testing)
    for (const key of ['AI_GENERATION_ENABLED', 'AI_EDITS_ENABLED', 'FLIGHTS_ENABLED'])
      ai[key] = '0';
  // Tests never spend the free price-search allowance.
  if (testing) {
    delete ai.TAVILY_API_KEY;
    delete ai.SERPAPI_API_KEY;
  }
  return { app, ai };
}
