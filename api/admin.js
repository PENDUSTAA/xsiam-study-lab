// GET  /api/admin -> all users with progress summary (admins only)
// POST /api/admin {action, username, password?}
//   actions: disable | enable | make_admin | remove_admin | reset_password | reset_progress | delete
const L = require('./_lib');

module.exports = (req, res) => L.handle(req, res, async () => {
  const me = await L.requireAdmin(req, res); if (!me) return;

  if (req.method === 'GET') {
    const names = ((await L.redis(['SMEMBERS', 'users'])) || []).sort();
    const cmds = [];
    for (const n of names) { cmds.push(['GET', 'user:' + n]); for (const t of L.TRACKS) cmds.push(['HGET', 'score:' + t, n]); }
    const r = await L.pipe(cmds);
    const per = 1 + L.TRACKS.length, users = [];
    names.forEach((n, i) => {
      const raw = r[i * per]; if (!raw) return;
      const u = L.publicUser(JSON.parse(raw)); u.scores = {};
      L.TRACKS.forEach((t, k) => { const s = r[i * per + 1 + k]; u.scores[t] = s ? JSON.parse(s) : null; });
      users.push(u);
    });
    return L.send(res, 200, { users, me: me.username });
  }

  if (req.method !== 'POST' || !L.isJson(req)) return L.send(res, 405, { error: 'Method not allowed.' });
  const b = L.body(req), name = String(b.username || '').toLowerCase(), action = b.action;
  const raw = await L.redis(['GET', 'user:' + name]);
  if (!raw) return L.send(res, 404, { error: 'User not found.' });
  const u = JSON.parse(raw);
  const selfBlocked = ['disable', 'remove_admin', 'delete'];
  if (name === me.username && selfBlocked.includes(action)) return L.send(res, 400, { error: 'You cannot do that to your own account.' });

  const save = () => L.redis(['SET', 'user:' + name, JSON.stringify(u)]);
  switch (action) {
    case 'disable': u.status = 'disabled'; await save(); break;
    case 'enable': u.status = 'active'; await save(); break;
    case 'make_admin': u.role = 'admin'; await save(); break;
    case 'remove_admin': u.role = 'user'; await save(); break;
    case 'reset_password': {
      const pw = String(b.password || '');
      if (pw.length < 8 || pw.length > 128) return L.send(res, 400, { error: 'Password must be 8–128 characters.' });
      Object.assign(u, L.newPw(pw)); await save(); break;
    }
    case 'reset_progress':
      await L.pipe(L.TRACKS.flatMap(t => [['DEL', `prog:${name}:${t}`], ['HDEL', `score:${t}`, name]])); break;
    case 'delete':
      await L.pipe([['DEL', 'user:' + name], ['SREM', 'users', name], ...L.TRACKS.flatMap(t => [['DEL', `prog:${name}:${t}`], ['HDEL', `score:${t}`, name]])]); break;
    default: return L.send(res, 400, { error: 'Unknown action.' });
  }
  return L.send(res, 200, { ok: true });
});
