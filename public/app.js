// Shared Home Inventory - browser code (no framework).
// Security: all item text is inserted with textContent, never innerHTML (spec §8, AC06).
(function () {
  'use strict';

  const PLACE_LABELS = { fridge: 'Fridge', wardrobe: 'Wardrobe', cupboard: 'Cupboard' };
  const $ = (id) => document.getElementById(id);

  let supabaseClient = null;
  let signedIn = false;
  let currentPlace = '';
  let editingId = null;
  let loadSeq = 0;

  // ---------------------------------------------------------------- helpers

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setStatus(node, message, isError) {
    node.textContent = message || '';
    node.classList.toggle('error', Boolean(isError));
  }

  function formatDate(yyyyMmDd) {
    const [y, m, d] = yyyyMmDd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  }

  function formatDateTime(iso) {
    return new Date(iso).toLocaleString('en-GB', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  }

  class ApiError extends Error {
    constructor(message, status, fields) {
      super(message);
      this.status = status;
      this.fields = fields || null;
    }
  }

  // Calls the same-origin API with the current access token.
  async function api(path, options = {}) {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session && data.session.access_token;
    if (!token) {
      await expireSession();
      throw new ApiError('Please sign in.', 401);
    }

    let res;
    try {
      res = await fetch(path, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new ApiError('Network error. Check your connection and try again.', 0);
    }

    if (res.status === 401) {
      await expireSession();
      throw new ApiError('Your session has expired. Please sign in again.', 401);
    }
    if (res.status === 204) return null;

    let body = null;
    try { body = await res.json(); } catch { /* empty or non-JSON body */ }
    if (!res.ok) {
      throw new ApiError((body && body.error) || `Request failed (${res.status}).`, res.status, body && body.fields);
    }
    return body;
  }

  // ---------------------------------------------------------------- screens

  function showLogin(message, isError) {
    signedIn = false;
    $('loading').hidden = true;
    $('inventory-screen').hidden = true;
    $('user-box').hidden = true;
    $('login-screen').hidden = false;
    $('item-list').replaceChildren();
    if ($('item-dialog').open) $('item-dialog').close();
    $('password').value = '';
    setStatus($('login-status'), message, isError);
    $('email').focus();
  }

  function showInventory() {
    signedIn = true;
    $('loading').hidden = true;
    $('login-screen').hidden = true;
    $('inventory-screen').hidden = false;
    $('user-box').hidden = false;
    $('user-label').textContent = 'Signed in';
    setStatus($('login-status'), '');
    loadItems();
  }

  async function expireSession() {
    await supabaseClient.auth.signOut({ scope: 'local' });
    showLogin('Your session has expired. Please sign in again.', true);
  }

  // ---------------------------------------------------------------- auth (F01)

  async function onLogin(event) {
    event.preventDefault();
    const email = $('email').value.trim();
    const password = $('password').value;
    if (!email || !password) {
      setStatus($('login-status'), 'Enter your email and password.', true);
      return;
    }

    $('sign-in').disabled = true;
    setStatus($('login-status'), 'Signing in…');
    try {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        const wrong = error.status === 400 || /invalid/i.test(error.message);
        setStatus($('login-status'), wrong ? 'Wrong email or password.' : 'Sign-in failed. Try again later.', true);
      }
      // On success, onAuthStateChange shows the inventory.
    } catch {
      setStatus($('login-status'), 'Network error. Check your connection and try again.', true);
    } finally {
      $('sign-in').disabled = false;
    }
  }

  async function onSignOut() {
    $('sign-out').disabled = true;
    try {
      await supabaseClient.auth.signOut();
    } finally {
      $('sign-out').disabled = false;
      showLogin('You have signed out.');
    }
  }

  // ---------------------------------------------------------------- list (F03)

  async function loadItems() {
    const seq = ++loadSeq;
    const status = $('list-status');
    setStatus(status, 'Loading…');
    $('refresh').disabled = true;

    try {
      const query = currentPlace ? `?place=${encodeURIComponent(currentPlace)}` : '';
      const body = await api(`/api/items${query}`);
      if (seq !== loadSeq) return; // a newer request has started
      $('user-label').textContent = `Signed in as ${body.currentUser.label}`;
      renderItems(body.items);
      if (body.items.length === 0) {
        setStatus(status, currentPlace ? `No items in ${PLACE_LABELS[currentPlace]}.` : 'No items yet. Use Add Item to start.');
      } else {
        setStatus(status, `${body.items.length} item${body.items.length === 1 ? '' : 's'}`);
      }
    } catch (err) {
      if (seq === loadSeq && err.status !== 401) setStatus(status, err.message, true);
    } finally {
      if (seq === loadSeq) $('refresh').disabled = false;
    }
  }

  function renderItems(items) {
    const list = $('item-list');
    list.replaceChildren(...items.map(renderItem));
  }

  function renderItem(item) {
    const li = el('li', 'item');

    const head = el('div', 'item-head');
    head.append(el('span', 'item-name', item.name), el('span', 'item-qty', `× ${item.quantity}`));
    li.append(head);

    const details = el('div', 'item-details');
    details.append(el('span', 'place-tag', PLACE_LABELS[item.place] || item.place));
    if (item.expiry_date) details.append(el('span', 'item-expiry', `Expires ${formatDate(item.expiry_date)}`));
    li.append(details);

    if (item.note) li.append(el('p', 'item-note', item.note));

    li.append(el('div', 'item-meta', `Last changed by ${item.updated_by_label}, ${formatDateTime(item.updated_at)}`));

    const actions = el('div', 'item-actions');
    const edit = el('button', 'btn btn-secondary', 'Edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Edit ${item.name}`);
    edit.addEventListener('click', () => openForm(item));
    const del = el('button', 'btn btn-danger', 'Delete');
    del.type = 'button';
    del.setAttribute('aria-label', `Delete ${item.name}`);
    del.addEventListener('click', () => deleteItem(item, del));
    actions.append(edit, del);
    li.append(actions);

    return li;
  }

  function onFilter(event) {
    const button = event.target.closest('.filter');
    if (!button) return;
    currentPlace = button.dataset.place;
    for (const b of document.querySelectorAll('.filter')) {
      b.setAttribute('aria-pressed', String(b === button));
    }
    loadItems();
  }

  // ---------------------------------------------------------------- add / edit (F02, F04)

  function clearFieldErrors() {
    for (const p of document.querySelectorAll('.field-error')) p.textContent = '';
    for (const input of $('item-form').elements) input.removeAttribute('aria-invalid');
    setStatus($('form-status'), '', true);
  }

  function openForm(item) {
    const form = $('item-form');
    form.reset();
    clearFieldErrors();
    editingId = item ? item.id : null;
    $('form-title').textContent = item ? 'Edit item' : 'Add item';

    if (item) {
      form.elements.name.value = item.name;
      form.elements.quantity.value = String(item.quantity);
      form.elements.place.value = item.place;
      form.elements.expiry_date.value = item.expiry_date || '';
      form.elements.note.value = item.note || '';
    } else if (currentPlace) {
      form.elements.place.value = currentPlace; // convenient default
    }

    $('item-dialog').showModal();
    form.elements.name.focus();
  }

  function readForm() {
    const f = $('item-form').elements;
    const q = f.quantity.value.trim();
    return {
      name: f.name.value,
      quantity: q === '' ? null : Number(q), // the server checks the value
      place: f.place.value,
      expiry_date: f.expiry_date.value || null,
      note: f.note.value,
    };
  }

  async function onSave(event) {
    event.preventDefault();
    clearFieldErrors();
    const save = $('save');
    save.disabled = true;

    try {
      const payload = JSON.stringify(readForm());
      if (editingId) {
        await api(`/api/items/${encodeURIComponent(editingId)}`, { method: 'PUT', body: payload });
      } else {
        await api('/api/items', { method: 'POST', body: payload });
      }
      $('item-dialog').close();
      await loadItems();
    } catch (err) {
      if (err.status === 401) return;
      if (err.fields) {
        const form = $('item-form');
        for (const [field, message] of Object.entries(err.fields)) {
          const target = document.querySelector(`[data-error-for="${field}"]`);
          if (target) target.textContent = message;
          if (form.elements[field]) form.elements[field].setAttribute('aria-invalid', 'true');
        }
        const first = Object.keys(err.fields).find((f) => form.elements[f]);
        if (first) form.elements[first].focus();
      }
      setStatus($('form-status'), err.status === 404 ? 'This item no longer exists. Refresh the list.' : err.message, true);
    } finally {
      save.disabled = false;
    }
  }

  // ---------------------------------------------------------------- delete (F05)

  async function deleteItem(item, button) {
    if (!window.confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    button.disabled = true;
    try {
      await api(`/api/items/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      await loadItems();
    } catch (err) {
      if (err.status === 401) return;
      if (err.status === 404) {
        await loadItems();
        setStatus($('list-status'), 'This item was already deleted.', true);
      } else {
        setStatus($('list-status'), err.message, true);
        button.disabled = false;
      }
    }
  }

  // ---------------------------------------------------------------- start

  async function init() {
    let config;
    try {
      const res = await fetch('/api/config');
      if (!res.ok) throw new Error(String(res.status));
      config = await res.json();
      supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey);
    } catch {
      setStatus($('loading'), 'The application could not start. Please try again later.', true);
      return;
    }

    $('login-form').addEventListener('submit', onLogin);
    $('sign-out').addEventListener('click', onSignOut);
    document.querySelector('.filters').addEventListener('click', onFilter);
    $('refresh').addEventListener('click', loadItems);
    $('add-item').addEventListener('click', () => openForm(null));
    $('item-form').addEventListener('submit', onSave);
    $('cancel').addEventListener('click', () => $('item-dialog').close());

    // Fires once at start (INITIAL_SESSION), then on sign-in, sign-out and token refresh.
    // Work is deferred with setTimeout: calling Supabase inside this callback can deadlock.
    supabaseClient.auth.onAuthStateChange((event, session) => {
      setTimeout(() => {
        if (session && !signedIn) showInventory();
        else if (!session && (signedIn || event === 'INITIAL_SESSION')) showLogin();
      }, 0);
    });
  }

  init();
})();
