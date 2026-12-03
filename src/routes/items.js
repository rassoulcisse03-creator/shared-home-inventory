'use strict';

const express = require('express');
const { PLACES, validateItem, isPlace, isUuid } = require('../validation');

const COLUMNS = 'id, name, quantity, place, expiry_date, note, created_by, created_at, updated_by, updated_at';
const MAX_ITEMS = 1000;
const UNKNOWN = 'Unknown';

// Turn a Supabase/PostgREST error into an HTTP response, or rethrow for the 500 handler.
function handleDbError(res, error) {
  // 23514 = CHECK violation, 22P02 = invalid input syntax, 22007/22008 = bad date
  if (['23514', '22P02', '22007', '22008'].includes(error.code)) {
    return res.status(400).json({ error: 'Invalid item.' });
  }
  // 42501 = RLS / privilege refusal
  if (error.code === '42501') {
    return res.status(403).json({ error: 'Not allowed.' });
  }
  const err = new Error(`Database error ${error.code || ''}: ${error.message}`);
  throw err;
}

async function loadLabels(supabase) {
  const { data, error } = await supabase.from('profiles').select('id, label');
  if (error) {
    // Labels are cosmetic: the inventory must still work without them.
    console.error('Could not load profiles:', error.message);
    return new Map();
  }
  return new Map(data.map((p) => [p.id, p.label]));
}

// Replace user IDs with short labels (spec §7: users are shown by a label, not their email).
function present(item, labels) {
  const { created_by, updated_by, ...rest } = item;
  return {
    ...rest,
    created_by_label: labels.get(created_by) || UNKNOWN,
    updated_by_label: labels.get(updated_by) || UNKNOWN,
  };
}

// F03 order: place in the order of the filter buttons, then name A-Z.
function compareItems(a, b) {
  const byPlace = PLACES.indexOf(a.place) - PLACES.indexOf(b.place);
  if (byPlace !== 0) return byPlace;
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

function itemsRouter() {
  const router = express.Router();

  // GET /api/items?place=fridge
  router.get('/', async (req, res) => {
    const { place } = req.query;
    if (place !== undefined && !isPlace(place)) {
      return res.status(400).json({ error: 'Unknown place.' });
    }

    let query = req.supabase.from('items').select(COLUMNS).limit(MAX_ITEMS);
    if (place) query = query.eq('place', place);

    const [{ data, error }, labels] = await Promise.all([query, loadLabels(req.supabase)]);
    if (error) return handleDbError(res, error);

    res.json({
      currentUser: { label: labels.get(req.user.id) || UNKNOWN },
      items: data.sort(compareItems).map((item) => present(item, labels)),
    });
  });

  // POST /api/items
  router.post('/', async (req, res) => {
    const { value, errors } = validateItem(req.body, 'create');
    if (errors) return res.status(400).json({ error: 'Please correct the highlighted fields.', fields: errors });

    // created_by / updated_by / timestamps are set by the database from the verified token.
    const { data, error } = await req.supabase.from('items').insert(value).select(COLUMNS).single();
    if (error) return handleDbError(res, error);

    const labels = await loadLabels(req.supabase);
    res.status(201).json({ item: present(data, labels) });
  });

  // PUT /api/items/:id
  router.put('/:id', async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Item not found.' });

    const { value, errors } = validateItem(req.body, 'update');
    if (errors) return res.status(400).json({ error: 'Please correct the highlighted fields.', fields: errors });

    const { data, error } = await req.supabase
      .from('items')
      .update(value)
      .eq('id', req.params.id)
      .select(COLUMNS)
      .maybeSingle();
    if (error) return handleDbError(res, error);
    if (!data) return res.status(404).json({ error: 'Item not found.' });

    const labels = await loadLabels(req.supabase);
    res.json({ item: present(data, labels) });
  });

  // DELETE /api/items/:id
  router.delete('/:id', async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Item not found.' });

    const { data, error } = await req.supabase.from('items').delete().eq('id', req.params.id).select('id');
    if (error) return handleDbError(res, error);
    if (!data || data.length === 0) return res.status(404).json({ error: 'Item not found.' });

    res.status(204).end();
  });

  return router;
}

module.exports = { itemsRouter, compareItems };
