'use strict';

const express = require('express');

// GET /api/config - public. Only values that are safe for the browser.
// Never add OPENAI_API_KEY or any other secret here.
function configRouter(config) {
  const router = express.Router();
  router.get('/', (req, res) => {
    res.json({
      supabaseUrl: config.supabaseUrl,
      supabasePublishableKey: config.supabasePublishableKey,
      aiAvailable: config.aiAvailable,
    });
  });
  return router;
}

module.exports = { configRouter };
