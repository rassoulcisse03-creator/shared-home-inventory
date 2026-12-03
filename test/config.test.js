'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readConfig } = require('../src/config');
const { createApp } = require('../src/app');

const base = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

test('readConfig rejects missing Supabase settings', () => {
  assert.throws(() => readConfig({}), /SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY/);
});

test('readConfig: AI is off without OPENAI_API_KEY', () => {
  const c = readConfig(base);
  assert.equal(c.aiAvailable, false);
  assert.equal(c.port, 3000);
});

test('GET /api/config returns only public values', async () => {
  const config = readConfig({ ...base, OPENAI_API_KEY: 'dummy-openai-key-for-test' });
  const server = createApp(config).listen(0);
  try {
    const { port } = server.address();
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(text), {
      supabaseUrl: base.SUPABASE_URL,
      supabasePublishableKey: base.SUPABASE_PUBLISHABLE_KEY,
      aiAvailable: true,
    });
    assert.ok(!text.includes('dummy-openai-key-for-test'));
  } finally {
    server.close();
  }
});
