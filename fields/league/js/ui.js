// Small shared pieces: escaping, dates in words, icons, chips, the bottom sheet, the toast, error words.
// Every value from the server is escaped before it reaches the page. No inline styles (the page's style policy).

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const asDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const dayWords = (iso) => { if (!iso) return ''; const d = asDate(iso); return `${D[d.getDay()]} ${M[d.getMonth()]} ${d.getDate()}`; };
export const dateWords = (iso) => { if (!iso) return ''; const d = asDate(iso); return `${M[d.getMonth()]} ${d.getDate()} ${d.getFullYear()}`; };
export const timeWords = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const whenWords = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${D[d.getDay()]} ${M[d.getMonth()]} ${d.getDate()}, ${timeWords(d.getTime())}`;
};
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Filled shapes, one color, no thin outlines.
const P = {
  status: '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" fill="currentColor"/>',
  fields: '<path d="M12 2 22 12 12 22 2 12z" fill="currentColor" opacity=".35"/><path d="M12 7l5 5-5 5-5-5z" fill="currentColor"/>',
  owners: '<path d="M3 10 12 4l9 6v2H3z" fill="currentColor"/><path d="M5 13h3v6H5zM10.5 13h3v6h-3zM16 13h3v6h-3zM3 20h18v2H3z" fill="currentColor" opacity=".75"/>',
  needs: '<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="currentColor" opacity=".3"/><path d="m7.5 12.5 3 3 6-7" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  more: '<circle cx="5" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="19" cy="12" r="2.4" fill="currentColor"/>',
  alert: '<path d="M12 2 23 21H1z" fill="currentColor"/><path d="M11 9h2v6h-2zM11 17h2v2h-2z" fill="#fff"/>',
  watch: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M11 6h2v7h-2zM11 15h2v2h-2z" fill="#fff"/>',
  info: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M11 10h2v8h-2zM11 6h2v2h-2z" fill="#fff"/>',
  go: '<path d="m9 5 7 7-7 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="m15 5-7 7 7 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  plate: '<path d="M4 4h16v9l-8 7-8-7z" fill="currentColor"/>',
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

let toastTimer;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

// A bottom sheet. build(el, close) fills it and wires its buttons. A toast still showing goes first, so it never
// sits over the sheet's Save button.
export function sheet(build) {
  closeSheet();
  clearTimeout(toastTimer);
  document.querySelector('.toast')?.remove();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div><div class="in"></div></div>';
  const close = () => scrim.remove();
  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
  document.body.append(scrim);
  build(scrim.querySelector('.in'), close);
  return close;
}
export const closeSheet = () => document.querySelector('.scrim')?.remove();

// "60, 70" <-> [60, 70]; empty = not known (null); "none" = []
export const feetText = (a) => (a == null ? '' : a.length ? a.join(', ') : 'none');
export function feetValue(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  if (t === 'none' || t === 'no') return [];
  const n = t.split(/[^0-9]+/).filter(Boolean).map(Number);
  return n.length ? n : null;
}
