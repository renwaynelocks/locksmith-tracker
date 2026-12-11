// Test-only stand-in for Supabase (auth + records table) and a static file server.
// Usage: node tests/mock-server.mjs  -> app on :8080, fake Supabase on :8090
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const USER = { id: '11111111-1111-1111-1111-111111111111', email: 'me@test.com', password: 'pass1234' };
const rows = new Map(); // key user|id
let tokenN = 0;
const tokens = new Set();
let lastTs = 0;
const clock = () => { let t = Date.now() * 1000; if (t <= lastTs) t = lastTs + 1; lastTs = t; return t; };
const iso = (us) => new Date(Math.floor(us / 1000)).toISOString().replace('Z', '') + String(us % 1000).padStart(3, '0') + '+00:00';
const parseTs = (s) => { const m = s.match(/\.(\d+)/); const base = Date.parse(s.replace(/\.(\d+)/, '.' + (m ? m[1].slice(0, 3).padEnd(3, '0') : '000'))); const extra = m && m[1].length > 3 ? +m[1].slice(3, 6).padEnd(3, '0') : 0; return base * 1000 + extra; };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
export const stats = { pulls: 0, pushes: 0 };

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204);
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/_reset') { rows.clear(); return send(res, 200, { ok: true }); }
  if (u.pathname === '/_debug') return send(res, 200, { count: rows.size, rows: [...rows.values()] });
  if (!req.headers.apikey) return send(res, 401, { message: 'No API key' });
  if (u.pathname === '/auth/v1/token') {
    const body = JSON.parse(await readBody(req) || '{}');
    const gt = u.searchParams.get('grant_type');
    if (gt === 'password' && (body.email !== USER.email || body.password !== USER.password)) return send(res, 400, { error_description: 'Invalid login credentials' });
    if (gt === 'refresh_token' && !tokens.has(body.refresh_token)) return send(res, 400, { error_description: 'Invalid Refresh Token' });
    const t = 'tok' + ++tokenN; tokens.add('r' + t); tokens.add(t);
    return send(res, 200, { access_token: t, refresh_token: 'r' + t, expires_in: 3600, user: { id: USER.id, email: USER.email } });
  }
  const auth = (req.headers.authorization || '').replace('Bearer ', '');
  if (!tokens.has(auth)) return send(res, 401, { message: 'JWT expired' });
  if (u.pathname === '/rest/v1/records' && req.method === 'GET') {
    stats.pulls++;
    const f = u.searchParams.get('server_ts') || 'gte.1970-01-01T00:00:00Z';
    const since = parseTs(f.slice(4));
    const lim = +(u.searchParams.get('limit') || 1000);
    const out = [...rows.values()].filter((r) => r.user_id === USER.id && r._ts >= since).sort((a, b) => a._ts - b._ts).slice(0, lim)
      .map(({ _ts, user_id, ...r }) => ({ ...r, server_ts: iso(_ts) }));
    return send(res, 200, out);
  }
  if (u.pathname === '/rest/v1/records' && req.method === 'POST') {
    stats.pushes++;
    const list = JSON.parse(await readBody(req));
    for (const r of list) {
      if (r.user_id !== USER.id) return send(res, 403, { message: 'RLS violation' });
      const key = r.user_id + '|' + r.id;
      const old = rows.get(key);
      if (old && Date.parse(r.updated_at) < Date.parse(old.updated_at)) continue; // trigger: keep newer
      rows.set(key, { ...r, _ts: clock() });
    }
    return send(res, 201);
  }
  if (u.pathname === '/_debug') return send(res, 200, { count: rows.size, rows: [...rows.values()] });
  send(res, 404, { message: 'not found' });
}).listen(8090);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/config.js') { // tests never touch the real database
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
    return res.end("export const CONFIG = { SUPABASE_URL: '', SUPABASE_KEY: '' };");
  }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}).listen(8080);
console.log('servers up');
