// Small shared pieces: escaping, dates in words, icons, chips, the bottom sheet, the toast, error words, links.
// Every value from the server is escaped before it reaches the page. No inline styles (the page's style policy).

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const asDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const dayWords = (iso) => { if (!iso) return ''; const d = asDate(iso); return `${D[d.getDay()]} ${M[d.getMonth()]} ${d.getDate()}`; };
export const dateWords = (iso) => { if (!iso) return ''; const d = asDate(iso); return `${M[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const timeWords = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const whenWords = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${D[d.getDay()]} ${M[d.getMonth()]} ${d.getDate()}, ${timeWords(d.getTime())}`;
};
export const stampWords = (ts) => { if (!ts) return ''; const d = new Date(ts); return `${M[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
// A day near today in words: 'today', 'yesterday', 'Mon Dec 7' within the week, 'Nov 2, 2026' before that.
export const agoWords = (iso, today) => {
  if (!iso) return '';
  const days = Math.round((asDate(today) - asDate(iso)) / 864e5);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : days > 1 && days < 7 ? dayWords(iso) : dateWords(iso);
};
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Filled shapes, one color, no thin outlines.
const P = {
  overview: '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" fill="currentColor"/>',
  fields: '<path d="M12 2 22 12 12 22 2 12z" fill="currentColor" opacity=".35"/><path d="M12 7l5 5-5 5-5-5z" fill="currentColor"/>',
  owners: '<path d="M3 10 12 4l9 6v2H3z" fill="currentColor"/><path d="M5 13h3v6H5zM10.5 13h3v6h-3zM16 13h3v6h-3zM3 20h18v2H3z" fill="currentColor" opacity=".75"/>',
  todo: '<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="currentColor" opacity=".3"/><path d="m7.5 12.5 3 3 6-7" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  site: '<path d="M4 4h16v9l-8 7-8-7z" fill="currentColor"/>',
  paper: '<path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="currentColor" opacity=".35"/><path d="M8 11h8v2H8zM8 15h8v2H8zM8 7h5v2H8z" fill="currentColor"/>',
  out: '<path d="M14 4h6v6h-2V7.4l-7.3 7.3-1.4-1.4L16.6 6H14z" fill="currentColor"/><path d="M5 6h6v2H6v10h10v-5h2v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z" fill="currentColor" opacity=".6"/>',
  more: '<circle cx="5" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="19" cy="12" r="2.4" fill="currentColor"/>',
  alert: '<path d="M12 2 23 21H1z" fill="currentColor"/><path d="M11 9h2v6h-2zM11 17h2v2h-2z" fill="#fff"/>',
  watch: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M11 6h2v7h-2zM11 15h2v2h-2z" fill="#fff"/>',
  info: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M11 10h2v8h-2zM11 6h2v2h-2z" fill="#fff"/>',
  go: '<path d="m9 5 7 7-7 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="m15 5-7 7 7 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  plate: '<path d="M4 4h16v9l-8 7-8-7z" fill="currentColor"/>',
  plus: '<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" fill="currentColor"/>',
  down: '<path d="m5 9 7 7 7-7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
  route: '<path d="M12 2 21 21 12 16.5 3 21z" fill="currentColor"/>',
  expand: '<path d="M4 4h6v2.4H6.4V10H4zM14 4h6v6h-2.4V6.4H14zM4 14h2.4v3.6H10V20H4zM17.6 14H20v6h-6v-2.4h3.6z" fill="currentColor"/>',
  // the fields card: one shape per fact
  divisions: '<circle cx="8" cy="7.5" r="3.3" fill="currentColor"/><circle cx="16.5" cy="8.5" r="2.8" fill="currentColor" opacity=".6"/><path d="M1.5 20c0-3.9 2.9-7 6.5-7s6.5 3.1 6.5 7z" fill="currentColor"/><path d="M13.6 20c0-1.9-.6-3.6-1.6-4.9.9-.9 2.6-1.6 4.5-1.6 3.3 0 6 2.9 6 6.5z" fill="currentColor" opacity=".6"/>',
  rubber: '<ellipse cx="12" cy="14" rx="10" ry="6.5" fill="currentColor" opacity=".35"/><rect x="6.5" y="11.6" width="11" height="3.4" rx="1" fill="currentColor"/>',
  use: '<rect x="3" y="4" width="18" height="17" rx="3" fill="currentColor" opacity=".35"/><rect x="3" y="4" width="18" height="5.5" rx="2.5" fill="currentColor"/><rect x="6.5" y="12.5" width="4.5" height="4.5" rx="1" fill="currentColor"/><rect x="13" y="12.5" width="4.5" height="4.5" rx="1" fill="currentColor" opacity=".6"/>',
  lights: '<rect x="10.8" y="10" width="2.4" height="12" rx="1" fill="currentColor" opacity=".6"/><rect x="4" y="2" width="16" height="8" rx="2" fill="currentColor"/><circle cx="8" cy="6" r="1.7" fill="#ffd38a"/><circle cx="12" cy="6" r="1.7" fill="#ffd38a"/><circle cx="16" cy="6" r="1.7" fill="#ffd38a"/>',
  surface: '<path d="M3 5a2 2 0 0 1 2-2h14L3 19z" fill="#3f8a5a"/><path d="M21 19a2 2 0 0 1-2 2H5L21 5z" fill="#c07a3a"/>',
  share: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 12.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  grid: '<path d="M3 3h5v5H3zM9.5 3h5v5h-5zM16 3h5v5h-5zM3 9.5h5v5H3zM9.5 9.5h5v5h-5zM16 9.5h5v5h-5zM3 16h5v5H3zM9.5 16h5v5h-5zM16 16h5v5h-5z" fill="currentColor" opacity=".8"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.3" stroke="currentColor" stroke-width="2.3" fill="none"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
  x: '<path d="M7 7l10 10M17 7 7 17" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

export const pill = (level, text) => `<span class="pill ${esc(level || 'grey')}">${esc(text)}</span>`;

export const chips = (list, on, counts = {}) => `<div class="chips" role="tablist">${list.map(([k, label]) =>
  `<button class="chip${k === on ? ' on' : ''}" data-chip="${esc(k)}" role="tab" aria-selected="${k === on}">${esc(label)}${counts[k] != null ? `<span class="n">${esc(counts[k])}</span>` : ''}</button>`).join('')}</div>`;

const WORDS = {
  offline: 'No signal. Try again when you are back online.',
  wrong_code: 'That code did not work. Use the newest code, or send a new one.',
  not_allowed: 'You can read this, but not change it.',
  not_found: 'That is not there any more.',
  bad_value: 'One of those values did not fit. Check it and save again.',
  bad_change: 'That cannot be changed here.',
  nothing_to_change: 'Nothing changed.',
  say_why: 'Add one line saying why.',
  say_something: 'Write the note first.',
  say_what: 'Say what it is first.',
  pick_a_kind: 'Pick a kind first.',
  pick_a_date: 'Pick a date first.',
  pick_someone: 'Pick someone first.',
  pick_an_owner: 'Pick the owner first.',
  not_open: 'That one is already closed.',
  still_open: 'That one is still open.',
  not_crew: 'Only the fields crew or a Scheduler can take it.',
  sign_in: 'Please sign in again.',
  updating: 'Getting the newest page.',
  failed: 'That did not go through. Try again.',
};
export const errWords = (e) => WORDS[e?.message] || WORDS.failed;

// A short line at the bottom. With undo, an Undo button that takes the change back (a change of its own, saved with
// who and when like any other) and stays a few seconds longer.
let toastTimer;
export function toast(text, { undo } = {}) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  const span = document.createElement('span');
  span.textContent = text;
  t.append(span);
  if (undo) {
    const b = document.createElement('button');
    b.className = 'undo';
    b.type = 'button';
    b.textContent = 'Undo';
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      t.remove();
      try { await undo(); } catch (x) { toast(errWords(x)); }
    });
    t.append(b);
  }
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), undo ? 6000 : 2600);
}
// Undo only ever takes back the latest change: a change saved with no toast of its own takes an open Undo away.
export function dropUndo() {
  const t = document.querySelector('.toast');
  if (t && t.querySelector('.undo')) { t.remove(); clearTimeout(toastTimer); }
}

// The phone's Back closes a sheet and stays on the page, as it does the full size picture: opening a sheet adds one
// step to the history (the same link), so Back takes that step and the sheet closes. Closing it any other way (Done,
// Cancel, a save, a tap outside, Escape) takes the step back too, so Back never needs a second press. A sheet opened
// in place of another keeps the step. A move to another page leaves the history alone (its own step is on top).
let stepped = false;                                           // the sheet open now added a history step
export const sheetOnTop = () => !!history.state?.sheet;
const takeStep = () => {
  if (!stepped) return;
  stepped = false;
  if (sheetOnTop()) history.back();
};
// (the tests also load this module outside a browser, where there is no window)
if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  if (!stepped || sheetOnTop()) return;
  stepped = false;
  document.querySelector('.scrim:not(.viewer)')?.dispatchEvent(new Event('back'));
});
// Whatever is over the page goes, with no change to the history. It hears "dismiss" first, so it can let go of its
// listeners.
const dropOver = () => {
  const s = document.querySelector('.scrim');
  if (s) { s.dispatchEvent(new Event('dismiss')); s.remove(); }
};

// A bottom sheet. build(el, close) fills it and wires its buttons. A toast still showing goes first, so it never
// sits over the sheet's Save button.
// onClose runs when the person closes it (a button, a tap outside, Escape, the phone's Back); a move to another page
// closes it without.
export function sheet(build, { onClose } = {}) {
  const keep = stepped && sheetOnTop();
  dropOver();
  if (!keep) stepped = false;
  clearTimeout(toastTimer);
  document.querySelector('.toast')?.remove();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div><div class="in"></div></div>';
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const gone = () => { document.removeEventListener('keydown', esc); document.body.classList.remove('sheet-open'); };
  const shut = () => {
    if (!scrim.isConnected) return false;
    scrim.remove();
    gone();
    return true;
  };
  const close = () => {
    if (!shut()) return;
    takeStep();
    if (onClose) onClose();
  };
  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
  scrim.addEventListener('dismiss', gone);
  scrim.addEventListener('back', () => { if (shut() && onClose) onClose(); });   // Back already took the step
  document.addEventListener('keydown', esc);
  document.body.append(scrim);
  document.body.classList.add('sheet-open');
  if (!keep) {
    history.pushState({ ...(history.state || {}), sheet: true }, '', location.href);
    stepped = true;
  }
  build(scrim.querySelector('.in'), close);
  return close;
}
// Closes whatever is over the page (a sheet, a full size picture), and a sheet's history step with it when that step
// is still on top (a save closed it; a move to another page has put its own step on top already).
export const closeSheet = () => {
  dropOver();
  takeStep();
};
// Share a page's own link: the phone's share sheet, or the link copied.
export function share() {
  const url = location.href;
  if (navigator.share) { navigator.share({ title: document.title, url }).catch(() => {}); return; }
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => toast('Link ready to copy'));
  else toast('Link ready to copy');
}

// "60, 70" <-> [60, 70]; empty = not known (null); "none" = []
export const feetText = (a) => (a == null ? '' : a.length ? a.join(', ') : 'none');
export function feetValue(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  if (t === 'none' || t === 'no') return [];
  const n = t.split(/[^0-9]+/).filter(Boolean).map(Number);
  return n.length ? n : null;
}

// A fact that may be blank: its value, or "Add" (a button that opens the right sheet) for people who may edit, or
// "Not on file" for everyone else.
export const blank = (canEdit, open) => (canEdit
  ? `<button class="addlink" data-open="${esc(open)}">${icon('plus')}Add</button>`
  : '<span class="nof">Not on file</span>');
export const factRow = (label, value, canEdit, open) => `<dt>${esc(label)}</dt><dd>${value ? esc(value) : blank(canEdit, open)}</dd>`;
// A fact that may never be known (a site's gate, its restrooms): its value, "Add" for people who may edit, and left
// out for everyone else.
export const optRow = (label, value, canEdit, open) => (value || canEdit ? factRow(label, value, canEdit, open) : '');

// Directions in the phone's maps app, headed to the address as written. Google Maps' directions address works on
// iPhone and Android alike (the app when it is there, the maps page when it is not).
export const directionsUrl = (address) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(String(address || '').trim())}`;
export const directionsLink = (address) => `<a class="btn small ghost dirs" href="${esc(directionsUrl(address))}" target="_blank" rel="noopener noreferrer">${icon('route')}Directions</a>`;

// Web addresses become links that open outside the page; everything else is plain text. A bare booking domain
// ("sblsd.gofmx.com") counts as an address; the domain of an email address does not. Group 1 is the character before
// the address (kept as text), group 2 the address. No lookbehind: older iPhone Safari cannot read one.
const URL_RE = /(^|[^@\w./-])(https?:\/\/[^\s;,)]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|gov|net)(?:\/[^\s;,)]*)?)/gi;
export const href = (u) => (/^https?:\/\//i.test(u) ? u : 'https://' + u);
// A link says where it goes in a word or two, never the raw address.
const PLACES = [[/rec1\.com/i, 'Rec1 catalog', 'Book in Rec1'], [/gofmx\.com/i, 'FMX', 'Book in FMX'],
  [/apps\.littleleague\.org\/dc/i, 'Data Center', 'Data Center']];
const hostOf = (u) => String(u).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0];
export const linkWords = (u) => (PLACES.find(([re]) => re.test(u)) || [])[1] || hostOf(u);
export const bookWords = (u) => (PLACES.find(([re]) => re.test(u)) || [])[2] || 'Booking page';
export const outLink = (u, words, cls = '') => `<a class="out${cls ? ` ${esc(cls)}` : ''}" href="${esc(href(u))}" target="_blank" rel="noopener noreferrer">${esc(words || linkWords(u))}</a>`;
export function linkify(text) {
  const s = String(text ?? '');
  let out = '', at = 0;
  for (const m of s.matchAll(URL_RE)) {
    const from = m.index + m[1].length;
    out += esc(s.slice(at, from)) + outLink(m[2]);
    at = from + m[2].length;
  }
  return out + esc(s.slice(at));
}
export const firstUrl = (text) => { const m = new RegExp(URL_RE.source, 'i').exec(String(text || '')); return m ? href(m[2]) : null; };
// The words without their web addresses: 'District system, sblsd.gofmx.com' reads 'District system'.
export const withoutUrls = (text) => String(text ?? '').replace(URL_RE, '$1').replace(/[\s,;:]+$/, '').trim();
export const telOf = (phone) => String(phone).replace(/[^0-9+]/g, '');

// Where an owner is booked: a contact marked as its booking system with an address in its note, or an address in
// "How to book" itself. Empty when neither is on file.
export function bookingLink(owner, contacts = []) {
  const sys = contacts.find((c) => /booking/i.test(c.role || '') && firstUrl(c.note));
  return sys ? firstUrl(sys.note) : firstUrl(owner?.how_to_book);
}

// The page keeps the trail of pages opened in it, so Back returns to where someone came from, and a link opened fresh
// (or a trail walked back with the phone's own back gesture) still has somewhere to go. A move to the page before the
// last one is a step back ('back': the page comes back where it was left); anything else is a step forward.
const trail = [];
export const nav = {
  moved(hash) {
    if (trail.length > 1 && trail[trail.length - 2] === hash) { trail.pop(); return 'back'; }
    if (trail[trail.length - 1] !== hash) { trail.push(hash); return 'forward'; }
    return 'same';
  },
  replaced(hash) { trail[Math.max(trail.length - 1, 0)] = hash; },
  back(fallback, go) { if (trail.length > 1) history.back(); else go(fallback); },
};
