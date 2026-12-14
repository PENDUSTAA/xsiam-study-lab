// POST /api/auth  {action: register|login|logout|password}   GET /api/auth -> current user
const L = require('./_lib');
const USER_RE = /^[a-z0-9._-]{3,24}$/;

module.exports = (req, res) => L.handle(req, res, async () => {
  if (req.method === 'GET') {
    const u = await L.getUser(req);
    return L.send(res, 200, { user: u ? L.publicUser(u) : null });
  }
  if (req.method !== 'POST' || !L.isJson(req)) return L.send(res, 405, { error: 'Method not allowed.' });
  const b = L.body(req), action = b.action;

  if (action === 'logout') { await L.destroySession(req, res); return L.send(res, 200, { ok: true }); }

  if (action === 'register' || action === 'login') {
    if (!(await L.rateLimit(req, 'auth', 20, 900))) return L.send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const username = String(b.username || '').trim().toLowerCase();
    const password = String(b.password || '');
    if (!USER_RE.test(username)) return L.send(res, 400, { error: 'Username: 3–24 characters, letters, numbers, dot, dash or underscore.' });

    if (action === 'register') {
      if (password.length < 8 || password.length > 128) return L.send(res, 400, { error: 'Password must be 8–128 characters.' });
      let role = 'user';
      if (username === L.ADMIN_USER) {
        if (!L.checkSetup(b.setupCode)) return L.send(res, 400, { error: 'This username is reserved.' });
        role = 'admin';
      }
      const { salt, hash } = L.newPw(password);
      const user = { username, salt, hash, role, status: 'active', created: Date.now(), last: Date.now() };
      const ok = await L.redis(['SET', 'user:' + username, JSON.stringify(user), 'NX']);
      if (!ok) return L.send(res, 409, { error: 'That username is taken.' });
      await L.redis(['SADD', 'users', username]);
      await L.createSession(res, username);
      return L.send(res, 200, { user: L.publicUser(user) });
    }

    const raw = await L.redis(['GET', 'user:' + username]);
    const user = raw && JSON.parse(raw);
    if (!user || !L.checkPw(password, user.salt, user.hash)) return L.send(res, 401, { error: 'Wrong username or password.' });
    if (user.status !== 'active') return L.send(res, 403, { error: 'This account is disabled. Contact the admin.' });
    user.last = Date.now();
    await L.redis(['SET', 'user:' + username, JSON.stringify(user)]);
    await L.createSession(res, username);
    return L.send(res, 200, { user: L.publicUser(user) });
  }

  if (action === 'password') {
    const u = await L.requireUser(req, res); if (!u) return;
    if (!L.checkPw(String(b.current || ''), u.salt, u.hash)) return L.send(res, 400, { error: 'Current password is wrong.' });
    const pw = String(b.password || '');
    if (pw.length < 8 || pw.length > 128) return L.send(res, 400, { error: 'New password must be 8–128 characters.' });
    Object.assign(u, L.newPw(pw));
    await L.redis(['SET', 'user:' + u.username, JSON.stringify(u)]);
    return L.send(res, 200, { ok: true });
  }
  return L.send(res, 400, { error: 'Unknown action.' });
});
