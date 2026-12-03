'use strict';

const path = require('node:path');
const express = require('express');
const { configRouter } = require('./routes/config');
const { itemsRouter } = require('./routes/items');
const { requireAuth } = require('./auth');
const { createUserClient: defaultCreateUserClient } = require('./supabase');

function securityHeaders(config) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    `connect-src 'self' ${config.supabaseUrl}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return (req, res, next) => {
    res.set({
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
    });
    next();
  };
}

// deps.createUserClient can be replaced in tests (no real Supabase needed).
function createApp(config, deps = {}) {
  const createUserClient = deps.createUserClient || defaultCreateUserClient;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render terminates HTTPS in front of the app

  app.use(securityHeaders(config));
  app.use(express.json({ limit: '10kb' }));

  // API
  app.use('/api/config', configRouter(config)); // public
  app.use('/api/items', requireAuth(config, createUserClient), itemsRouter());
  app.use('/api',(req, res) => res.status(404).json({ error: 'Not found' }));

  // Frontend: static files + the supabase-js browser build from node_modules (version pinned by the lockfile)
  app.get('/vendor/supabase.js', (req, res) => {
    res.sendFile(require.resolve('@supabase/supabase-js/dist/umd/supabase.js'));
  });
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Error handler: log details on the server, send a short message to the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must be valid JSON.' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

module.exports = { createApp };
