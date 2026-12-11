// Fields: every field in use, grouped by site. Each row: the field's name, one facts line, and a mark only for what
// the board sets itself (closed now, an open problem). Filters only to find a field: base distance, lights,
// practice only, not in use.
import { esc, icon, chips, plural } from '../ui.js';
import { aerialThumb } from '../aerial.js';

// '1' reads 'Field 1'; a field with a name of its own keeps it ('West', 'Turf North').
export const fieldLabel = (name) => (/^\d/.test(name) ? `Field ${name}` : name);

// The board's own status on a field: closed now (red), an open problem (amber), or nothing.
export const status = (f) => (f.closed ? ['red', 'Closed'] : Number(f.problems) ? ['amber', 'Problem'] : null);

export function fieldRow(f, { showSite = false } = {}) {
  const st = status(f);
  return `<button class="frow" data-go="#/field/${esc(f.id)}">
    <span class="body"><span class="nm">${esc(showSite ? `${f.park} ${f.name}` : fieldLabel(f.name))}</span>
      <span class="facts">${esc(f.facts || '')}</span></span>
    ${st ? `<span class="st ${st[0]}"><i></i>${st[1]}</span>` : ''}
    <span class="go">${icon('go')}</span></button>`;
}

// A site's head: its aerial picture small (the plate when there is none), name and owner.
export const siteHead = (s, { owner = true } = {}) => `<button class="head" data-go="#/site/${esc(s.id)}">
  ${aerialThumb(s.key) || `<span class="plate">${icon('site')}</span>`}
  <span class="nm"><span class="h3">${esc(s.name)}</span>${owner ? `<span class="meta">${esc(s.owner.name)}</span>` : ''}</span>
  ${Number(s.problems) ? '<span class="st amber"><i></i>Problem</span>' : ''}
  <span class="go">${icon('go')}</span></button>`;

const PICK = {
  all: (f) => f.active,
  lights: (f) => f.active && f.lights,
  practice: (f) => f.active && f.use === 'practice',
  off: (f) => !f.active,
};

export async function renderFields(page, { q }, ctx) {
  const d = await ctx.read('fields_page');
  const every = d.sites.flatMap((s) => s.fields);
  const feet = [...new Set(every.filter(PICK.all).flatMap((f) => f.base_feet || []))].sort((a, b) => a - b);
  const list = [['all', 'All'], ...feet.map((n) => [String(n), `${n} ft`]), ['lights', 'Lights'], ['practice', 'Practice only'], ['off', 'Not in use']]
    .filter(([k]) => k === 'all' || every.some((f) => (PICK[k] || ((x) => x.active && (x.base_feet || []).includes(Number(k))))(f)));
  const pick = list.some(([k]) => k === q.f) ? q.f : 'all';
  const keep = PICK[pick] || ((f) => f.active && (f.base_feet || []).includes(Number(pick)));
  const sites = d.sites.map((s) => ({ ...s, shown: s.fields.filter(keep) })).filter((s) => s.shown.length);
  const live = every.filter(PICK.all);
  const n = sites.reduce((a, s) => a + s.shown.length, 0);
  page.innerHTML = `
    <div class="hello"><h1 class="big">Fields</h1>
      <div class="sub">${pick === 'all' ? `${esc(plural(live.length, 'field', 'fields'))} at ${esc(plural(d.sites.filter((x) => x.fields.some(PICK.all)).length, 'site', 'sites'))}` : esc(plural(n, 'field', 'fields'))}</div></div>
    ${chips(list, pick)}
    <div class="grid2">${sites.map((s) => `
      <section class="card site">${siteHead(s)}${s.shown.map((f) => fieldRow(f)).join('')}</section>`).join('')
      || '<div class="card empty">No field here.</div>'}</div>`;
  page.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]');
    if (c) return ctx.go('#/fields' + (c.dataset.chip === 'all' ? '' : `?f=${c.dataset.chip}`));
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
