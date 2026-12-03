'use strict';

const { createClient } = require('@supabase/supabase-js');

// One client per request, acting as the signed-in user: publishable key + the user's
// access token. PostgreSQL RLS then decides what this user may do. No service-role key.
function createUserClient(config, accessToken) {
  return createClient(config.supabaseUrl, config.supabasePublishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

module.exports = { createUserClient };
