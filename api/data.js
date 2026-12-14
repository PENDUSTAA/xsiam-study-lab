// GET /api/data?track=engineer|analyst  -> question bank (signed-in users only)
const L = require('./_lib');
module.exports = (req, res) => L.handle(req, res, async () => {
  const u = await L.requireUser(req, res); if (!u) return;
  const d = L.trackData(String(req.query.track || ''));
  if (!d) return L.send(res, 404, { error: 'Unknown track.' });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.end(JSON.stringify(d));
});
