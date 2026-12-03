'use strict';

const { readConfig } = require('./src/config');
const { createApp } = require('./src/app');

let config;
try {
  config = readConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const app = createApp(config);

// 0.0.0.0 + PORT so that Render can reach the service.
app.listen(config.port, '0.0.0.0', () => {
  console.log(`Shared Home Inventory listening on http://localhost:${config.port}`);
  console.log(`AI recipe feature: ${config.aiAvailable ? 'enabled' : 'disabled'}`);
});
