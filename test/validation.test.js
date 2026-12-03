'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateItem, isUuid } = require('../src/validation');

const ok = { name: 'Milk', quantity: 2, place: 'fridge', expiry_date: '2026-12-10', note: 'Low fat' };

test('valid item is accepted and trimmed', () => {
  const { value, errors } = validateItem({ ...ok, name: '  Milk  ', note: '  Low fat ' });
  assert.equal(errors, null);
  assert.deepEqual(value, ok);
});

test('quantity defaults to 1 on create, is required on update', () => {
  const { quantity, ...noQty } = ok;
  assert.equal(validateItem(noQty, 'create').value.quantity, 1);
  assert.ok(validateItem(noQty, 'update').errors.quantity);
});

test('optional fields become null when empty', () => {
  const { value } = validateItem({ name: 'Rice', place: 'cupboard', expiry_date: '', note: '   ' });
  assert.equal(value.expiry_date, null);
  assert.equal(value.note, null);
});

test('AC06: empty or blank name is rejected', () => {
  assert.ok(validateItem({ ...ok, name: '' }).errors.name);
  assert.ok(validateItem({ ...ok, name: '    ' }).errors.name);
  assert.ok(validateItem({ ...ok, name: undefined }).errors.name);
  assert.ok(validateItem({ ...ok, name: 42 }).errors.name);
});

test('AC06: name over 100 characters is rejected, exactly 100 is accepted', () => {
  assert.ok(validateItem({ ...ok, name: 'a'.repeat(101) }).errors.name);
  assert.equal(validateItem({ ...ok, name: 'a'.repeat(100) }).errors, null);
  // 100 emoji = 100 characters in PostgreSQL, even though JS .length is 200
  assert.equal(validateItem({ ...ok, name: '🥛'.repeat(100) }).errors, null);
});

test('AC06: negative, decimal, too large or text quantity is rejected', () => {
  for (const quantity of [-1, 1.5, 1000, '2', null]) {
    assert.ok(validateItem({ ...ok, quantity }).errors.quantity, `quantity ${quantity}`);
  }
  assert.equal(validateItem({ ...ok, quantity: 0 }).errors, null);
  assert.equal(validateItem({ ...ok, quantity: 999 }).errors, null);
});

test('AC06: unknown place is rejected', () => {
  for (const place of ['garage', 'Fridge', '', undefined]) {
    assert.ok(validateItem({ ...ok, place }).errors.place, `place ${place}`);
  }
});

test('invalid expiry dates are rejected', () => {
  for (const expiry_date of ['2026-02-30', '10 Dec', '2026-1-5', 20261210]) {
    assert.ok(validateItem({ ...ok, expiry_date }).errors.expiry_date, `date ${expiry_date}`);
  }
});

test('note over 200 characters is rejected', () => {
  assert.ok(validateItem({ ...ok, note: 'x'.repeat(201) }).errors.note);
  assert.ok(validateItem({ ...ok, note: 5 }).errors.note);
});

test('HTML-like text is kept as plain text (escaping is done by the browser)', () => {
  assert.equal(validateItem({ ...ok, name: '<b>x</b>' }).value.name, '<b>x</b>');
});

test('fields the client must not set are dropped', () => {
  const { value } = validateItem({ ...ok, id: 'x', created_by: 'someone-else', updated_by: 'x', created_at: 'x' });
  assert.deepEqual(Object.keys(value).sort(), ['expiry_date', 'name', 'note', 'place', 'quantity']);
});

test('non-object bodies are rejected', () => {
  for (const body of [null, [], 'text', 3]) {
    assert.ok(validateItem(body).errors.body);
  }
});

test('isUuid', () => {
  assert.equal(isUuid('3f2b6c1e-8a4d-4c2e-9b1a-0d5e6f7a8b9c'), true);
  assert.equal(isUuid('123'), false);
  assert.equal(isUuid("1' or '1'='1"), false);
});
