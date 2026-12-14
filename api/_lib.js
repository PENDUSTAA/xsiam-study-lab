// Shared helpers: Upstash Redis REST client, password hashing, sessions, JSON I/O.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const ADMIN_USER = 'amirulwazi';
// scrypt hash of the one-time admin setup code (the code itself is never stored here)
const SETUP = { salt: 'f15bc750f0c2ecb26fb9627ccf8850bc', h: 'd0ce90ac719965ceff8f7af31b72d262fe0cd246af1e27adea7784256f753434' };
const TRACKS = ['engineer', 'analyst'];
const SESSION_DAYS = 30;

async function redis(cmd) {
  if (!URL_ || !TOKEN) throw Object.assign(new Error('Database is not connected yet. Add an Upstash Redis database to this Vercel project.'), { status: 503 });
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error('Redis: ' + j.error);
  return j.result;
}
async function pipe(cmds) {
  if (!cmds.length) return [];
  if (!URL_ || !TOKEN) throw Object.assign(new Error('Database is not connected yet.'), { status: 503 });
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  const j = await r.json();
  return j.map(x => { if (x.error) throw new Error('Redis: ' + x.error); return x.result; });
}

const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
function newPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: hashPw(pw, salt) }; }
function checkPw(pw, salt, hash) {
  const a = Buffer.from(hashPw(pw, salt), 'hex'), b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function checkSetup(code) {
  if (!code) return false;
  const a = crypto.scryptSync(String(code), SETUP.salt, 32), b = Buffer.from(SETUP.h, 'hex');
  return crypto.timingSafeEqual(a, b);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function cookies(req) {
  const out = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function setSession(res, token, maxAge) {
  res.setHeader('Set-Cookie', `sid=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
async function createSession(res, username) {
  const token = crypto.randomBytes(32).toString('hex');
  await redis(['SET', 'sess:' + sha(token), username, 'EX', SESSION_DAYS * 86400]);
  setSession(res, token, SESSION_DAYS * 86400);
}
async function getUser(req) {
  const t = cookies(req).sid; if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const u = await redis(['GET', 'sess:' + sha(t)]); if (!u) return null;
  const raw = await redis(['GET', 'user:' + u]); if (!raw) return null;
  const user = JSON.parse(raw);
  if (user.status !== 'active') return null;
  return user;
}
async function requireUser(req, res) {
  const u = await getUser(req);
  if (!u) { send(res, 401, { error: 'Please sign in.' }); return null; }
  return u;
}
async function requireAdmin(req, res) {
  const u = await requireUser(req, res); if (!u) return null;
  if (u.role !== 'admin') { send(res, 403, { error: 'Admins only.' }); return null; }
  return u;
}
async function destroySession(req, res) {
  const t = cookies(req).sid; if (t) await redis(['DEL', 'sess:' + sha(t)]);
  setSession(res, '', 0);
}
async function rateLimit(req, key, max, secs) {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const k = `rl:${key}:${ip}`;
  const [n] = await pipe([['INCR', k], ['EXPIRE', k, secs, 'NX']]);
  return n <= max;
}
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
function body(req) { return req.body && typeof req.body === 'object' ? req.body : {}; }
function isJson(req) { return (req.headers['content-type'] || '').includes('application/json'); }

const _data = {};
function trackData(track) {
  if (!TRACKS.includes(track)) return null;
  if (!_data[track]) _data[track] = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'private', track + '.json'), 'utf8'));
  return _data[track];
}
const publicUser = u => ({ username: u.username, role: u.role, status: u.status, created: u.created, last: u.last || null });

async function handle(req, res, fn) {
  try { await fn(); }
  catch (e) { send(res, e.status || 500, { error: e.status ? e.message : 'Server error. Please try again.' }); if (!e.status) console.error(e); }
}

module.exports = { redis, pipe, newPw, checkPw, checkSetup, createSession, getUser, requireUser, requireAdmin, destroySession, rateLimit, send, body, isJson, trackData, publicUser, handle, ADMIN_USER, TRACKS };
