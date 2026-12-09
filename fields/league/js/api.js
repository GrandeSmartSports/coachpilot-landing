// Calls to the field scheduler's function. The session token lives in page storage (design section 7); every call
// carries the page version; every write carries a fresh request number, so a repeated tap changes nothing twice.
// With no signal, a read shows the last answer it got, marked "As of" that time.
import { API_URL, PAGE_VERSION } from './config.js';

const TOKEN = 'fs.token';
const PENDING = 'fs.pending';
const CACHE = 'fs.cache:';

export class ApiError extends Error {}

export const session = {
  get token() { return localStorage.getItem(TOKEN) || ''; },
  set(t) { localStorage.setItem(TOKEN, t); },
  clear() {
    localStorage.removeItem(TOKEN);
    for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE)) localStorage.removeItem(k);
  },
};

// The email a code was sent to, kept so a reload while reading Mail reopens on "Enter your code".
export const pending = {
  get() {
    try {
      const p = JSON.parse(localStorage.getItem(PENDING) || 'null');
      return p && Date.now() - p.at < 15 * 60 * 1000 ? p : null;
    } catch { return null; }
  },
  set(email) { localStorage.setItem(PENDING, JSON.stringify({ email, at: Date.now() })); },
  clear() { localStorage.removeItem(PENDING); },
};

const listeners = new Set();
export const onSignedOut = (fn) => listeners.add(fn);

const key = (name, args) => CACHE + name + ':' + JSON.stringify(args || {});

export async function call(name, args = {}, { write = false, rq } = {}) {
  const body = { call: name, args, v: PAGE_VERSION };
  if (session.token) body.token = session.token;
  if (write) body.rq = rq || crypto.randomUUID();
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  } catch {
    if (!write) {
      try {
        const c = JSON.parse(localStorage.getItem(key(name, args)) || 'null');
        if (c) return { data: c.data, stale: true, at: c.at };
      } catch { /* nothing cached */ }
    }
    throw new ApiError('offline');
  }
  const j = await res.json().catch(() => ({ ok: false, error: 'failed' }));
  if (!j.ok) {
    if (j.error === 'updating' && !sessionStorage.getItem('fs.reloaded')) {
      sessionStorage.setItem('fs.reloaded', '1');
      location.reload();
    }
    if (j.error === 'sign_in' && session.token) { session.clear(); listeners.forEach((fn) => fn()); }
    throw new ApiError(j.error || 'failed');
  }
  sessionStorage.removeItem('fs.reloaded');
  const at = Date.now();
  if (!write && session.token) {
    try { localStorage.setItem(key(name, args), JSON.stringify({ data: j.data, at })); } catch { /* storage full: no offline copy */ }
  }
  return { data: j.data, stale: false, at };
}
