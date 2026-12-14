// GET /api/leaderboard?track=  -> [{username, lc:{c,n}, et:{c,n}}] for active users
const L = require('./_lib');
module.exports = (req, res) => L.handle(req, res, async () => {
  const u = await L.requireUser(req, res); if (!u) return;
  const track = String(req.query.track || '');
  if (!L.TRACKS.includes(track)) return L.send(res, 400, { error: 'Unknown track.' });
  const flat = (await L.redis(['HGETALL', `score:${track}`])) || [];
  const names = [], scores = {};
  for (let i = 0; i < flat.length; i += 2) { names.push(flat[i]); scores[flat[i]] = JSON.parse(flat[i + 1]); }
  const users = names.length ? await L.redis(['MGET', ...names.map(n => 'user:' + n)]) : [];
  const rows = names.map((n, i) => ({ n, u: users[i] && JSON.parse(users[i]) }))
    .filter(x => x.u && x.u.status === 'active')
    .map(x => ({ username: x.n, ...scores[x.n] }))
    .filter(r => (r.lc?.n || 0) + (r.et?.n || 0) > 0);
  return L.send(res, 200, { rows, me: u.username });
});
