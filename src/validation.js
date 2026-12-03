'use strict';

// Server-side validation of F02. The same rules exist as CHECK constraints in the database.

const PLACES = ['fridge', 'wardrobe', 'cupboard'];
const NAME_MAX = 100;
const NOTE_MAX = 200;
const QUANTITY_MIN = 0;
const QUANTITY_MAX = 999;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Count characters like PostgreSQL char_length (code points, not UTF-16 units).
function charLength(s) {
  return Array.from(s).length;
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isPlace(value) {
  return typeof value === 'string' && PLACES.includes(value);
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

// mode 'create': quantity defaults to 1. mode 'update': the full item is required.
// Returns { value, errors }. Only known fields are copied into value;
// created_by / updated_by etc. are never accepted from the client.
function validateItem(body, mode = 'create') {
  const errors = {};
  const value = {};

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { value: null, errors: { body: 'Request body must be a JSON object.' } };
  }

  // name
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    errors.name = 'Name is required.';
  } else {
    const name = body.name.trim();
    if (charLength(name) > NAME_MAX) errors.name = `Name must be at most ${NAME_MAX} characters.`;
    else value.name = name;
  }

  // quantity
  if (body.quantity === undefined && mode === 'create') {
    value.quantity = 1;
  } else if (!Number.isInteger(body.quantity) || body.quantity < QUANTITY_MIN || body.quantity > QUANTITY_MAX) {
    errors.quantity = `Quantity must be a whole number from ${QUANTITY_MIN} to ${QUANTITY_MAX}.`;
  } else {
    value.quantity = body.quantity;
  }

  // place
  if (!isPlace(body.place)) {
    errors.place = 'Place must be Fridge, Wardrobe or Cupboard.';
  } else {
    value.place = body.place;
  }

  // expiry_date (optional)
  if (body.expiry_date === undefined || body.expiry_date === null || body.expiry_date === '') {
    value.expiry_date = null;
  } else if (typeof body.expiry_date !== 'string' || !isValidDate(body.expiry_date)) {
    errors.expiry_date = 'Expiry date must be a valid date (YYYY-MM-DD).';
  } else {
    value.expiry_date = body.expiry_date;
  }

  // note (optional)
  if (body.note === undefined || body.note === null) {
    value.note = null;
  } else if (typeof body.note !== 'string') {
    errors.note = 'Note must be text.';
  } else {
    const note = body.note.trim();
    if (charLength(note) > NOTE_MAX) errors.note = `Note must be at most ${NOTE_MAX} characters.`;
    else value.note = note === '' ? null : note;
  }

  return Object.keys(errors).length > 0 ? { value: null, errors } : { value, errors: null };
}

module.exports = { PLACES, NAME_MAX, NOTE_MAX, validateItem, isPlace, isUuid, charLength };
