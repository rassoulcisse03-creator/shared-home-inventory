'use strict';

// API tests with a fake Supabase client (no network). They check the HTTP layer:
// authentication, validation, status codes and response shape. RLS itself is tested
// manually against the real Supabase project (see TEST_REPORT.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

const config = {
  supabaseUrl: 'https://example.supabase.co',
  supabasePublishableKey: 'sb_publishable_test',
  aiAvailable: false,
};

const VALID_TOKEN = 'header.payload.signature';
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

const row = (over = {}) => ({
  id: ITEM_ID, name: 'Milk', quantity: 2, place: 'fridge', expiry_date: '2026-12-10', note: null,
  created_by: USER_A, created_at: '2026-12-03T10:00:00Z', updated_by: USER_A, updated_at: '2026-12-03T10:00:00Z',
  ...over,
});

// Builds a fake client. `results` maps "table.operation" to { data, error }.
function fakeFactory(results, calls = []) {
  return (cfg, token) => ({
    auth: {
      getUser: async () => (token === VALID_TOKEN
        ? { data: { user: { id: USER_B } }, error: null }
        : { data: { user: null }, error: { status: 401, name: 'AuthApiError', message: 'invalid JWT' } }),
    },
    from(table) {
      const ops = [];
      const builder = {};
      for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'limit', 'order', 'single', 'maybeSingle']) {
        builder[m] = (...args) => { ops.push([m, ...args]); return builder; };
      }
      builder.then = (resolve) => {
        const op = (ops.find(([m]) => ['insert', 'update', 'delete'].includes(m)) || ['select'])[0];
        calls.push({ table, op, ops });
        resolve(results[`${table}.${op}`] || { data: [], error: null });
      };
      return builder;
    },
  });
}

const profiles = { data: [{ id: USER_A, label: 'Mom' }, { id: USER_B, label: 'Rassoul' }], error: null };

async function withServer(results, fn, calls) {
  const server = createApp(config, { createUserClient: fakeFactory(results, calls) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

const auth = { authorization: `Bearer ${VALID_TOKEN}` };
const json = { 'content-type': 'application/json' };

test('AC01: every items endpoint rejects missing or invalid tokens with 401', async () => {
  await withServer({}, async (base) => {
    const requests = [
      ['GET', '/api/items'],
      ['POST', '/api/items'],
      ['PUT', `/api/items/${ITEM_ID}`],
      ['DELETE', `/api/items/${ITEM_ID}`],
    ];
    for (const headers of [{}, { authorization: 'Bearer not-a-jwt' }, { authorization: 'Bearer a.b.c' }, { authorization: VALID_TOKEN }]) {
      for (const [method, path] of requests) {
        const res = await fetch(base + path, { method, headers: { ...json, ...headers }, body: method === 'GET' || method === 'DELETE' ? undefined : '{}' });
        assert.equal(res.status, 401, `${method} ${path} ${JSON.stringify(headers)}`);
      }
    }
  });
});

test('Supabase Auth outage gives 503, not 401', async () => {
  const factory = () => ({ auth: { getUser: async () => ({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' } }) } });
  const server = createApp(config, { createUserClient: factory }).listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/items`, { headers: auth });
    assert.equal(res.status, 503);
  } finally {
    server.close();
  }
});

test('GET /api/items: sorted by place then name, labels instead of user ids', async () => {
  const items = {
    data: [
      row({ id: '1', name: 'Socks', place: 'wardrobe' }),
      row({ id: '2', name: 'rice', place: 'cupboard' }),
      row({ id: '3', name: 'Milk', place: 'fridge', updated_by: USER_B }),
      row({ id: '4', name: 'apples', place: 'fridge', created_by: null, updated_by: null }),
    ],
    error: null,
  };
  await withServer({ 'items.select': items, 'profiles.select': profiles }, async (base) => {
    const res = await fetch(`${base}/api/items`, { headers: auth });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.currentUser, { label: 'Rassoul' });
    assert.deepEqual(body.items.map((i) => i.name), ['apples', 'Milk', 'Socks', 'rice']);
    assert.equal(body.items[1].created_by_label, 'Mom');
    assert.equal(body.items[1].updated_by_label, 'Rassoul');
    assert.equal(body.items[0].created_by_label, 'Unknown');
    assert.ok(!JSON.stringify(body).includes(USER_A), 'user ids are not sent to the browser');
  });
});

test('GET /api/items?place=fridge filters in the query; unknown place is 400', async () => {
  const calls = [];
  await withServer({ 'profiles.select': profiles }, async (base) => {
    assert.equal((await fetch(`${base}/api/items?place=fridge`, { headers: auth })).status, 200);
    const itemsCall = calls.find((c) => c.table === 'items');
    assert.deepEqual(itemsCall.ops.find(([m]) => m === 'eq'), ['eq', 'place', 'fridge']);

    const bad = await fetch(`${base}/api/items?place=garage`, { headers: auth });
    assert.equal(bad.status, 400);
  }, calls);
});

test('GET /api/items still works when profiles cannot be loaded', async () => {
  const results = { 'items.select': { data: [row()], error: null }, 'profiles.select': { data: null, error: { message: 'boom' } } };
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(results, async (base) => {
      const body = await (await fetch(`${base}/api/items`, { headers: auth })).json();
      assert.equal(body.items[0].created_by_label, 'Unknown');
    });
  } finally {
    console.error = original;
  }
});

test('POST /api/items: valid item is inserted without any user id from the client', async () => {
  const calls = [];
  const results = { 'items.insert': { data: row({ created_by: USER_B, updated_by: USER_B }), error: null }, 'profiles.select': profiles };
  await withServer(results, async (base) => {
    const res = await fetch(`${base}/api/items`, {
      method: 'POST', headers: { ...auth, ...json },
      body: JSON.stringify({ name: 'Milk', quantity: 2, place: 'fridge', expiry_date: '2026-12-10', created_by: USER_A }),
    });
    assert.equal(res.status, 201);
    const { item } = await res.json();
    assert.equal(item.created_by_label, 'Rassoul');
    const inserted = calls.find((c) => c.op === 'insert').ops.find(([m]) => m === 'insert')[1];
    assert.equal(inserted.created_by, undefined);
  }, calls);
});

test('AC06: POST with invalid input returns 400 with a message per field', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/items`, {
      method: 'POST', headers: { ...auth, ...json },
      body: JSON.stringify({ name: '', quantity: -1, place: 'garage' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.deepEqual(Object.keys(body.fields).sort(), ['name', 'place', 'quantity']);
  });
});

test('malformed JSON body returns 400', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(`${base}/api/items`, { method: 'POST', headers: { ...auth, ...json }, body: '{bad' });
    assert.equal(res.status, 400);
  });
});

test('database CHECK violation returns 400, unexpected error returns 500 without details', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const body = JSON.stringify({ name: 'Milk', quantity: 1, place: 'fridge' });
    await withServer({ 'items.insert': { data: null, error: { code: '23514', message: 'check' } } }, async (base) => {
      const res = await fetch(`${base}/api/items`, { method: 'POST', headers: { ...auth, ...json }, body });
      assert.equal(res.status, 400);
    });
    await withServer({ 'items.insert': { data: null, error: { code: 'XX000', message: 'secret internal detail' } } }, async (base) => {
      const res = await fetch(`${base}/api/items`, { method: 'POST', headers: { ...auth, ...json }, body });
      assert.equal(res.status, 500);
      assert.ok(!(await res.text()).includes('secret internal detail'));
    });
  } finally {
    console.error = original;
  }
});

test('PUT /api/items/:id: updates, 404 when missing, 400 on invalid input', async () => {
  const body = JSON.stringify({ name: 'Milk', quantity: 1, place: 'fridge', expiry_date: '2026-12-10', note: '' });
  await withServer({ 'items.update': { data: row({ quantity: 1, updated_by: USER_B }), error: null }, 'profiles.select': profiles }, async (base) => {
    const res = await fetch(`${base}/api/items/${ITEM_ID}`, { method: 'PUT', headers: { ...auth, ...json }, body });
    assert.equal(res.status, 200);
    const { item } = await res.json();
    assert.equal(item.quantity, 1);
    assert.equal(item.updated_by_label, 'Rassoul');

    const invalid = await fetch(`${base}/api/items/${ITEM_ID}`, { method: 'PUT', headers: { ...auth, ...json }, body: JSON.stringify({ name: 'Milk', place: 'fridge' }) });
    assert.equal(invalid.status, 400, 'quantity is required on update');

    const badId = await fetch(`${base}/api/items/not-a-uuid`, { method: 'PUT', headers: { ...auth, ...json }, body });
    assert.equal(badId.status, 404);
  });
  await withServer({ 'items.update': { data: null, error: null } }, async (base) => {
    const res = await fetch(`${base}/api/items/${ITEM_ID}`, { method: 'PUT', headers: { ...auth, ...json }, body });
    assert.equal(res.status, 404);
  });
});

test('DELETE /api/items/:id: 204 when deleted, 404 when missing', async () => {
  await withServer({ 'items.delete': { data: [{ id: ITEM_ID }], error: null } }, async (base) => {
    assert.equal((await fetch(`${base}/api/items/${ITEM_ID}`, { method: 'DELETE', headers: auth })).status, 204);
  });
  await withServer({ 'items.delete': { data: [], error: null } }, async (base) => {
    assert.equal((await fetch(`${base}/api/items/${ITEM_ID}`, { method: 'DELETE', headers: auth })).status, 404);
  });
});
