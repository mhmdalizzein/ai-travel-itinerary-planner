import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import { serverEnvironments } from '../../scripts/ai-env.mjs';
for (const testing of [false, true])
  test(`private provider credentials never reach PHP/Vite; testing=${testing}`, () => {
    const folder = mkdtempSync(join(tmpdir(), 'itinerary-config-'));
    try {
      const path = join(folder, '.env.ai.local');
      writeFileSync(
        path,
        'OPENAI_API_KEY="test-local-secret"\nAI_MODEL="model-under-test"\nAI_GENERATION_ENABLED=1\nAI_EDITS_ENABLED=1\nVITE_UNSAFE_KEY="must-not-load"\nDB_PASSWORD="must-not-override"\n',
      );
      const env = serverEnvironments(
        {
          DB_PASSWORD: 'database-original',
          APP_ORIGIN: 'http://127.0.0.1:5180',
          OPENAI_API_KEY: 'test-environment-secret',
        },
        path,
        testing,
      );
      assert.equal(env.ai.OPENAI_API_KEY, undefined);
      assert.equal(env.app.OPENAI_API_KEY, undefined);
      assert.equal(env.app.AI_MODEL, undefined);
      assert.equal(env.ai.AI_MODEL, 'model-under-test');
      assert.equal(env.ai.DB_PASSWORD, 'database-original');
      assert.equal(env.app.VITE_UNSAFE_KEY, undefined);
      assert.equal(env.ai.AI_GENERATION_ENABLED, testing ? '0' : '1');
      if (testing) assert.equal(env.ai.FLIGHTS_ENABLED, '0');
    } finally {
      assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
      assert.ok(basename(folder).startsWith('itinerary-config-'));
      rmSync(folder, { recursive: true, force: true });
    }
  });

test('private setup rejects redirected input and never echoes a supplied key', () => {
  const result = spawnSync(process.execPath, ['scripts/setup-gemini.mjs'], {
    encoding: 'utf8',
    input: 'test-only-key-must-never-be-echoed\n',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactive terminal/);
  assert.ok(!(result.stdout + result.stderr).includes('test-only-key-must-never-be-echoed'));
});

test('saved free Gemini project wins over global paid provider/key settings', () => {
  const folder = mkdtempSync(join(tmpdir(), 'itinerary-config-'));
  try {
    const path = join(folder, '.env.ai.local');
    writeFileSync(
      path,
      'AI_PROVIDER=gemini\nAI_FREE_ONLY=1\nGEMINI_API_KEY=test-confirmed-free-project-key\nGEMINI_FREE_PROJECT_CONFIRMED=1\nAI_MODEL=gemini-3.1-flash-lite\nAI_EDIT_MODEL=gemini-3.1-flash-lite\n',
    );
    const env = serverEnvironments(
      {
        AI_PROVIDER: 'openai',
        AI_FREE_ONLY: '0',
        OPENAI_API_KEY: 'test-global-paid-key',
        GEMINI_API_KEY: 'test-unconfirmed-global-key',
        AI_MODEL: 'paid-model',
      },
      path,
    );
    assert.equal(env.ai.OPENAI_API_KEY, undefined);
    assert.equal(env.ai.AI_PROVIDER, 'gemini');
    assert.equal(env.ai.AI_FREE_ONLY, '1');
    assert.equal(env.ai.GEMINI_API_KEY, 'test-confirmed-free-project-key');
    assert.equal(env.ai.AI_MODEL, 'gemini-3.1-flash-lite');
    for (const name of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'AI_PROVIDER', 'AI_FREE_ONLY'])
      assert.equal(env.app[name], undefined);
  } finally {
    assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
    assert.ok(basename(folder).startsWith('itinerary-config-'));
    rmSync(folder, { recursive: true, force: true });
  }
});
test('free Gemini setup rejects redirected input without echoing the key', () => {
  const result = spawnSync(process.execPath, ['scripts/setup-gemini.mjs'], {
    encoding: 'utf8',
    input: 'test-only-key-must-never-be-echoed\n',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactive terminal/);
  assert.ok(!(result.stdout + result.stderr).includes('test-only-key-must-never-be-echoed'));
});
