// Local-first storage (IndexedDB) + Supabase login + background sync.
// Every entry is a "record": { id, kind, data, updated_at, deleted, dirty }.
// Saves go to the device first (instant, works offline) and are pushed to the
// cloud when online. The newest version of each record wins.

import { CONFIG } from '../config.js';

const DB_NAME = 'locksmith-tracker';
const STORE = 'records';
const LS_SESSION = 'lt_session';
const LS_META = 'lt_meta';
const LS_CONFIG = 'lt_config';

let idb = null;
const recs = new Map();
const kindCache = new Map();
const listeners = new Set();
const statusListeners = new Set();

export const syncState = { status: 'idle', pending: 0, lastSync: null, error: null };

/* ---------- config ---------- */
export function getConfig() {
  let url = CONFIG.SUPABASE_URL, key = CONFIG.SUPABASE_KEY;
  if (!url || !key) {
    try { const c = JSON.parse(localStorage.getItem(LS_CONFIG) || '{}'); url = c.url; key = c.key; } catch { /* ignore */ }
  }
  return url && key ? { url: url.replace(/\/+$/, ''), key } : null;
}
export function saveConfig(url, key) {
  localStorage.setItem(LS_CONFIG, JSON.stringify({ url: url.trim(), key: key.trim() }));
}

/* ---------- IndexedDB ---------- */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbAll() {
  return new Promise((resolve, reject) => {
    const req = idb.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function idbPut(rows) {
  if (!rows.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    for (const r of rows) st.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function meta() { try { return JSON.parse(localStorage.getItem(LS_META) || '{}'); } catch { return {}; } }
function setMeta(patch) { localStorage.setItem(LS_META, JSON.stringify({ ...meta(), ...patch })); }

export async function init() {
  idb = await openDB();
  for (const r of await idbAll()) recs.set(r.id, r);
  syncState.lastSync = meta().lastSync || null;
  updatePending();
  // Ask the browser to keep our data even when storage is low
  try { if (navigator.storage?.persist) navigator.storage.persist(); } catch { /* ignore */ }
}

/* ---------- reading ---------- */
export function list(kind) {
  if (!kindCache.has(kind)) {
    const out = [];
    for (const r of recs.values()) if (r.kind === kind && !r.deleted) out.push({ id: r.id, ...r.data });
    kindCache.set(kind, out);
  }
  return kindCache.get(kind);
}
export function get(id) {
  const r = recs.get(id);
  return r && !r.deleted ? { id: r.id, ...r.data } : null;
}
export function allRecords() { return [...recs.values()]; }

/* ---------- writing ---------- */
export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function nowIso(prev) {
  let t = Date.now();
  if (prev) t = Math.max(t, Date.parse(prev) + 1); // always newer than the last version
  return new Date(t).toISOString();
}

async function write(rows) {
  for (const r of rows) recs.set(r.id, r);
  kindCache.clear();
  updatePending();
  emit();
  await idbPut(rows);
  scheduleSync();
}

export async function put(kind, id, data) {
  id = id || uid();
  const { id: _drop, ...clean } = data;
  const prev = recs.get(id);
  await write([{ id, kind, data: clean, updated_at: nowIso(prev?.updated_at), deleted: false, dirty: 1 }]);
  return id;
}
export async function remove(id) {
  const prev = recs.get(id);
  if (!prev) return;
  await write([{ ...prev, updated_at: nowIso(prev.updated_at), deleted: true, dirty: 1 }]);
}
// Defaults created on a fresh device get an old timestamp so any real edit wins.
export async function seed(kind, id, data) {
  if (recs.has(id)) return;
  await write([{ id, kind, data, updated_at: '2000-01-01T00:00:00.000Z', deleted: false, dirty: 1 }]);
}
// Restore from a backup: backup versions win, newer entries made since are kept.
export async function restore(records) {
  const rows = [];
  for (const r of records) {
    if (!r || !r.id || !r.kind || typeof r.data !== 'object') continue;
    const prev = recs.get(r.id);
    rows.push({ id: r.id, kind: r.kind, data: r.data, updated_at: nowIso(prev?.updated_at), deleted: false, dirty: 1 });
  }
  await write(rows);
  return rows.length;
}

/* ---------- change events ---------- */
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }
let emitTimer = null;
function emit() {
  clearTimeout(emitTimer);
  emitTimer = setTimeout(() => listeners.forEach((f) => f()), 0);
}
function setStatus(status, error = null) {
  syncState.status = status;
  syncState.error = error;
  statusListeners.forEach((f) => f(syncState));
}
function updatePending() {
  let n = 0;
  for (const r of recs.values()) if (r.dirty) n++;
  syncState.pending = n;
  statusListeners.forEach((f) => f(syncState));
}

/* ---------- auth (Supabase email + password) ---------- */
export function session() {
  try { return JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); } catch { return null; }
}
function saveSession(s) {
  localStorage.setItem(LS_SESSION, JSON.stringify({
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: Date.now() + (s.expires_in || 3600) * 1000,
    user: { id: s.user?.id, email: s.user?.email },
  }));
}

async function http(path, opts = {}, timeoutMs = 20000) {
  const cfg = getConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.url + path, {
      ...opts,
      signal: ctrl.signal,
      headers: { apikey: cfg.key, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    return res;
  } finally { clearTimeout(timer); }
}

export async function login(email, password) {
  const res = await http('/auth/v1/token?grant_type=password', {
    method: 'POST', body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error_description || body.msg || body.message || 'Login failed');
  const prevUser = meta().userId;
  if (prevUser && prevUser !== body.user?.id) {
    // Different account on this device: start the sync over.
    setMeta({ lastPull: null });
  }
  setMeta({ userId: body.user?.id });
  saveSession(body);
  return body.user;
}

export function logout() {
  localStorage.removeItem(LS_SESSION);
}

async function token() {
  const s = session();
  if (!s) throw new Error('Not signed in');
  if (s.expires_at - 60000 > Date.now()) return s.access_token;
  const res = await http('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: JSON.stringify({ refresh_token: s.refresh_token }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      const err = new Error('Please sign in again'); err.auth = true; throw err;
    }
    throw new Error('Could not reach server');
  }
  saveSession(body);
  return body.access_token;
}

/* ---------- sync ---------- */
let syncing = false, again = false, syncTimer = null;

export function scheduleSync(delay = 800) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, delay);
}

export async function sync() {
  if (!getConfig() || !session()) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  syncing = true; again = false;
  setStatus('syncing');
  try {
    const tok = await token();
    const uidUser = session().user.id;
    const auth = { Authorization: `Bearer ${tok}` };

    // 1) Pull everything changed on the server since last time.
    //    (Overlap by 2 minutes; re-reading a row is harmless.)
    const m = meta();
    let since = m.lastPull ? new Date(Date.parse(m.lastPull) - 120000).toISOString() : '1970-01-01T00:00:00Z';
    let newest = m.lastPull || null;
    const changed = [];
    for (let page = 0; page < 200; page++) {
      const res = await http(`/rest/v1/records?select=id,kind,data,updated_at,deleted,server_ts&server_ts=gte.${encodeURIComponent(since)}&order=server_ts.asc&limit=1000`, { headers: auth });
      if (!res.ok) throw await apiError(res);
      const rows = await res.json();
      for (const row of rows) {
        const local = recs.get(row.id);
        const rt = Date.parse(row.updated_at);
        if (!local || rt > Date.parse(local.updated_at) || (rt === Date.parse(local.updated_at) && local.dirty)) {
          const rec = { id: row.id, kind: row.kind, data: row.data || {}, updated_at: row.updated_at, deleted: !!row.deleted, dirty: 0 };
          recs.set(row.id, rec); changed.push(rec);
        }
        if (!newest || Date.parse(row.server_ts) > Date.parse(newest)) newest = row.server_ts;
      }
      if (rows.length < 1000) break;
      since = rows[rows.length - 1].server_ts;
    }
    if (changed.length) { kindCache.clear(); await idbPut(changed); emit(); }

    // 2) Push local changes.
    const dirty = [...recs.values()].filter((r) => r.dirty);
    for (let i = 0; i < dirty.length; i += 200) {
      const batch = dirty.slice(i, i + 200);
      const res = await http('/rest/v1/records?on_conflict=user_id,id', {
        method: 'POST',
        headers: { ...auth, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(batch.map((r) => ({
          user_id: uidUser, id: r.id, kind: r.kind, data: r.data, updated_at: r.updated_at, deleted: r.deleted,
        }))),
      });
      if (!res.ok) throw await apiError(res);
      const done = [];
      for (const r of batch) {
        const cur = recs.get(r.id);
        if (cur && cur.updated_at === r.updated_at) { cur.dirty = 0; done.push(cur); }
      }
      await idbPut(done);
    }

    const lastSync = new Date().toISOString();
    setMeta({ lastPull: newest, lastSync });
    syncState.lastSync = lastSync;
    updatePending();
    setStatus('ok');
  } catch (e) {
    const offline = !navigator.onLine || e.name === 'AbortError' || e instanceof TypeError;
    setStatus(e.auth ? 'auth' : offline ? 'offline' : 'error', e.message);
  } finally {
    syncing = false;
    if (again) scheduleSync(200);
  }
}

async function apiError(res) {
  const body = await res.json().catch(() => ({}));
  const err = new Error(body.message || body.msg || `Server error ${res.status}`);
  if (res.status === 401) err.auth = true;
  return err;
}

// Keep syncing in the background while the app is open.
let autoStarted = false;
export function startAutoSync() {
  if (autoStarted) { scheduleSync(100); return; }
  autoStarted = true;
  window.addEventListener('online', () => scheduleSync(100));
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSync(100); });
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
  scheduleSync(100);
}
