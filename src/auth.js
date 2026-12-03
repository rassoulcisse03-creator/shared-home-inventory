'use strict';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/; // JWT shape
const MAX_TOKEN_LENGTH = 8192;

function unauthorized(res) {
  return res.status(401).json({ error: 'Please sign in.' });
}

// Verifies the Bearer token with Supabase Auth. The user's identity always comes from
// the verified token, never from anything else the browser sends.
function requireAuth(config, createUserClient) {
  return async (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match) return unauthorized(res);

    const token = match[1].trim();
    if (token.length > MAX_TOKEN_LENGTH || !TOKEN_PATTERN.test(token)) return unauthorized(res);

    const supabase = createUserClient(config, token);
    const { data, error } = await supabase.auth.getUser(token);

    if (error) {
      // Supabase unreachable or failing: not the user's fault, so not a 401.
      if (error.name === 'AuthRetryableFetchError' || (error.status && error.status >= 500)) {
        console.error('Supabase Auth unavailable:', error.message);
        return res.status(503).json({ error: 'Authentication service unavailable. Try again later.' });
      }
      return unauthorized(res);
    }
    if (!data || !data.user) return unauthorized(res);

    req.user = { id: data.user.id };
    req.supabase = supabase;
    next();
  };
}

module.exports = { requireAuth };
