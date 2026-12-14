// GET  /api/progress?track=  -> {st:{learning,exam}, mk:{learning,exam}}
// POST /api/progress {track, action:'answer', bank, id, sel[]} | {action:'mark', bank, id, on} | {action:'reset', bank}
// Answers are graded on the server against the answer key, so leaderboard scores can't be faked from the browser.
const L = require('./_lib');
const BANKS = ['learning', 'exam'];
const blank = () => ({ st: { learning: {}, exam: {} }, mk: { learning: {}, exam: {} } });

async function load(user, track) {
  const raw = await L.redis(['GET', `prog:${user}:${track}`]);
  const p = raw ? JSON.parse(raw) : blank();
  for (const b of BANKS) { p.st[b] = p.st[b] || {}; p.mk[b] = p.mk[b] || {}; }
  return p;
}
function score(p) {
  const t = b => { const v = Object.values(p.st[b]); return { c: v.filter(x => x.ok).length, n: v.length }; };
  return { lc: t('learning'), et: t('exam') };
}

module.exports = (req, res) => L.handle(req, res, async () => {
  const u = await L.requireUser(req, res); if (!u) return;
  const track = String((req.method === 'GET' ? req.query.track : L.body(req).track) || '');
  if (!L.TRACKS.includes(track)) return L.send(res, 400, { error: 'Unknown track.' });
  if (req.method === 'GET') return L.send(res, 200, await load(u.username, track));
  if (req.method !== 'POST' || !L.isJson(req)) return L.send(res, 405, { error: 'Method not allowed.' });

  const b = L.body(req), bank = b.bank;
  if (!BANKS.includes(bank)) return L.send(res, 400, { error: 'Unknown bank.' });
  const p = await load(u.username, track);
  let result = { ok: true };

  if (b.action === 'answer') {
    const q = L.trackData(track)[bank].find(x => x.id === Number(b.id));
    if (!q) return L.send(res, 404, { error: 'Unknown question.' });
    const sel = [...new Set((Array.isArray(b.sel) ? b.sel : []).map(String).filter(x => /^[A-E]$/.test(x)))].sort();
    const correct = sel.join('') === [...q.a].sort().join('');
    p.st[bank][q.id] = { sel, ok: correct, t: Date.now() };
    result = { ok: true, correct };
  } else if (b.action === 'mark') {
    const id = Number(b.id); if (!Number.isInteger(id)) return L.send(res, 400, { error: 'Bad id.' });
    if (b.on) p.mk[bank][id] = 1; else delete p.mk[bank][id];
  } else if (b.action === 'reset') {
    p.st[bank] = {}; p.mk[bank] = {};
  } else return L.send(res, 400, { error: 'Unknown action.' });

  await L.pipe([
    ['SET', `prog:${u.username}:${track}`, JSON.stringify(p)],
    ['HSET', `score:${track}`, u.username, JSON.stringify(score(p))],
  ]);
  return L.send(res, 200, result);
});
