'use strict';

require('dotenv').config({ quiet: true });

function readConfig(env = process.env) {
  const supabaseUrl = (env.SUPABASE_URL || '').trim();
  const supabasePublishableKey = (env.SUPABASE_PUBLISHABLE_KEY || '').trim();

  const missing = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!supabasePublishableKey) missing.push('SUPABASE_PUBLISHABLE_KEY');
  if (missing.length > 0) {
    throw new Error(`Missing environment variable(s): ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
  }
  if (!/^https:\/\/[^\s/]+$/.test(supabaseUrl.replace(/\/+$/, ''))) {
    throw new Error('SUPABASE_URL must look like https://your-project-ref.supabase.co');
  }

  const openaiApiKey = (env.OPENAI_API_KEY || '').trim();

  return {
    port: Number.parseInt(env.PORT, 10) || 3000,
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabasePublishableKey,
    openaiApiKey,
    openaiModel: (env.OPENAI_MODEL || '').trim() || 'gpt-4o-mini',
    aiAvailable: openaiApiKey.length > 0,
  };
}

module.exports = { readConfig };
