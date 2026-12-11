// The Field page, board side: name, site and owner; the field's facts; getting in (from its site: the address and
// Directions first, so they show on the first screen on the way to a field, then its aerial picture); gear; open
// problems when there are any; Edit field and Edit gear for people who may edit. A blank fact says "Add" to them and
// "Not on file" to everyone else. Requests, needs and insurance are not here: they live on Season setup and in the
// owner's Paperwork. The field's notes (copied from the sheet, often status that goes stale) wait in a folded Notes
// section at the bottom, with the day they last changed. January's coach pages import this module's pieces instead
// of building them again.
import { esc, icon, pill, stampWords, factRow, optRow, blank, directionsLink } from '../ui.js';
import { aerialFigure, aerialTaps } from '../aerial.js';
import { openEdit, openGear } from './edit.js';
import { problemTitle, problemMeta } from './overview.js';

export const warnBlock = (ws) => (ws.length ? `<div class="warns">${ws.map((w) =>
  `<div class="warn ${esc(w.level)}">${icon(w.level === 'red' ? 'alert' : 'watch')}<span>${esc(w.text)}</span></div>`).join('')}</div>` : '');

const PERMIT_LEVEL = { approved: 'green', asked: 'amber', to_confirm: 'amber', denied: 'red', cancelled: 'grey', what_if: 'grey' };
export const permitRow = (p, canEdit) => `<button class="listrow" ${canEdit ? `data-permit="${esc(p.id)}"` : ''}>
  <span class="body"><span class="t">${pill(PERMIT_LEVEL[p.status], p.word)} ${esc(p.title || 'Request')}${p.request_ref ? ` <span class="m">#${esc(p.request_ref)}</span>` : ''}</span>
  ${p.covers ? `<span class="m">${esc(p.covers)}</span>` : ''}${p.next_step ? `<span class="m">Next: ${esc(p.next_step)}</span>` : ''}</span>
  ${canEdit ? `<span class="go">${icon('go')}</span>` : ''}</button>`;

// Each fact in words, or empty when nobody has filled it in.
const BASES = { new_double_first: 'New, double first base', old_double_first: 'Old, double first base', old: 'Old', none: 'None' };
export const factWords = {
  base: (f) => (f.base_feet == null ? '' : f.base_feet.length ? `${f.base_feet.join(', ')} ft` : 'No base pegs'),
  rubber: (f) => (f.rubber_feet == null ? (f.nail_down ? 'Nail down' : '')
    : f.rubber_feet.length ? `${f.rubber_feet.join(', ')} ft${f.nail_down ? ', or nail down' : ''}` : f.nail_down ? 'Nail down' : 'None'),
  bases: (f) => BASES[f.bases] || '',
  lights: (f) => (f.lights ? 'Yes' : f.lights_confirmed || f.lights_known ? 'No' : ''),
  surface: (f) => ({ grass_dirt: 'Grass and dirt', turf: 'Turf', grass: 'Grass' }[f.surface] || ''),
  use: (f) => ({ game_practice: 'Games and practice', practice: 'Practice only' }[f.use] || ''),
};

export const factsList = (f, canEdit) => `<dl class="kv">
  ${factRow('Base paths', factWords.base(f), canEdit, 'field')}
  ${factRow('Pitching rubber', factWords.rubber(f), canEdit, 'field')}
  ${factRow('Bases', factWords.bases(f), canEdit, 'field')}
  ${factRow('Lights', factWords.lights(f), canEdit, 'field')}
  ${factRow('Surface', factWords.surface(f), canEdit, 'field')}
  ${factRow('Use', factWords.use(f), canEdit, 'field')}</dl>`;

// The address as plain text with Directions under it, and for people who may edit "Not checked" beside Directions
// while nobody has checked the address at the site (a tap opens Edit site; To do lists it too); parking; the gate and
// the restrooms only when known (or Add for people who may edit: they may never be known); storage; the owner's fix-it
// contact for the crew.
// January's coach pages reuse this: before an address goes on a family page, it must be checked (address_confirmed),
// and Lake Jane Park's waits for the HOA's OK (a private park); leave the address and Directions off until then.
const addressRow = (s, canEdit) => (s.address
  ? `<dt>Address</dt><dd><span class="addr">${esc(s.address)}</span><span class="addr-acts">${directionsLink(s.address)}${
    canEdit && s.address_confirmed === false ? '<button class="addlink tocheck" data-open="site">Not checked</button>' : ''}</span></dd>`
  : factRow('Address', '', canEdit, 'site'));
export const gettingIn = (s, canEdit, { fixIt = false } = {}) => `<dl class="kv">
  ${addressRow(s, canEdit)}
  ${factRow('Parking', s.parking, canEdit, 'site')}
  ${optRow('Gate and lot', s.access, canEdit, 'site')}
  ${optRow('Restrooms', s.restrooms, canEdit, 'site')}
  ${factRow('Storage', s.storage, canEdit, 'site')}
  ${fixIt ? factRow('Fix-it contact', s.owner_contact, canEdit, 'site') : ''}</dl>`;

// The site's getting-in facts: the design's site page for a site in use; the edit form for one that is not.
export async function readSite(ctx, id, active) {
  if (active) {
    const sp = await ctx.read('site_page', { site: id });
    return { site: sp.site, fields: sp.fields, problems: sp.problems, actions: sp.actions || [] };
  }
  const r = (await ctx.read('edit_form', { kind: 'site', id })).record;
  return { site: { id: r.id, name: r.name, address: r.address, address_confirmed: r.address_confirmed, access: r.access_note, parking: r.parking_note,
    restrooms: r.restrooms, storage: r.storage_note, owner_contact: r.owner_contact }, fields: [], problems: [], actions: [] };
}

// Open problems as the Overview words them (fs_api.site_problems: the same reports, the same words).
export const problemList = (ps, today) => ps.map((p) => `<div class="listrow"><span class="body">
  <span class="t">${esc(problemTitle(p))}</span><span class="m">${esc(problemMeta(p, today))}</span></span></div>`).join('');

// The notes' date: the last change to them made in the tool, or "Date not on file" (the sheet's copy carries none).
const notesDate = (changes) => {
  const c = (changes || []).find((x) => x.action === 'field_edited' && x.after && 'notes' in x.after);
  return c ? `Changed ${stampWords(c.at)}` : 'Date not on file';
};

export async function renderField(page, { id }, ctx) {
  const f = await ctx.read('field_board', { field: id });
  const [si, sp] = await Promise.all([readSite(ctx, f.site.id, f.site.active), ctx.read('site_problems', { site: f.site.id })]);
  const edit = (f.actions || []).includes('edit');
  const crew = ctx.me.edits !== 'none';
  const closed = (si.fields.find((x) => x.id === f.id) || {}).closed;
  const problems = sp.problems.filter((p) => !p.field || p.field === f.id);
  const last = (f.changes || [])[0];
  page.innerHTML = `
    <button class="back" data-back="#/fields">${icon('back')}Back</button>
    <div class="cols"><div>
      <section class="card lift">
        <h1 class="big">${esc(f.park)} ${esc(f.name)}</h1>
        <div class="sub links"><button class="inlink" data-go="#/site/${esc(f.site.id)}">${esc(f.site.name)}</button>
          <button class="inlink" data-go="#/owner/${esc(f.owner.id)}">${esc(f.owner.name)}</button>${f.active ? '' : ' <span class="nof">Not in use</span>'}</div>
        ${closed ? `<div class="warns"><div class="warn red">${icon('alert')}<span>Closed now: ${esc(closed)}</span></div></div>` : ''}
        <div id="facts">${factsList(f, edit)}</div>
        ${edit ? '<div class="btns"><button class="btn small" id="edit">Edit field</button><button class="btn small ghost" id="gear">Edit gear</button></div>' : ''}
      </section>
      ${problems.length ? `<h2 class="sec">Open problems<span class="n">${problems.length}</span></h2><div class="card">${problemList(problems, sp.today)}</div>` : ''}
    </div><div>
      <h2 class="sec">Getting in</h2>
      <div class="card getin">${gettingIn(si.site, crew, { fixIt: crew && !!si.site.owner_contact })}${aerialFigure(f.site.key, f.site.name)}</div>
      <h2 class="sec">Gear</h2>
      <div class="card" id="gearlist">${f.gear.filter((g) => g.state !== 'unknown').map((g) => `<div class="listrow"><span class="body"><span class="t">${esc(g.text)}</span></span></div>`).join('')
        || `<p class="sub">${blank(edit, 'gear')}</p>`}</div>
    </div></div>
    ${f.notes ? `<details class="fold" id="notes">
      <summary><span class="ic">${icon('paper')}</span><span class="body"><span class="t">Notes</span><span class="m">${esc(notesDate(f.changes))}</span></span><span class="go">${icon('down')}</span></summary>
      <div class="foldin"><p class="notes-text">${esc(f.notes)}</p></div></details>` : ''}
    ${last ? `<p class="sub lastchg" id="lastchg">Last changed ${esc(stampWords(last.at))} by ${esc(last.by || 'the setup')}</p>` : ''}`;
  page.addEventListener('click', (e) => {
    const bk = e.target.closest('[data-back]');
    if (bk) return ctx.back(bk.dataset.back);
    const b = e.target.closest('[data-go]');
    if (b) return ctx.go(b.dataset.go);
    const o = e.target.closest('[data-open]');
    if (o?.dataset.open === 'site') return openEdit(ctx, 'site', f.site.id, f.site.name);
    if (o?.dataset.open === 'gear' || e.target.closest('#gear')) return openGear(ctx, f.id, `Gear: ${f.park} ${f.name}`);
    if (o?.dataset.open === 'field' || e.target.closest('#edit')) return openEdit(ctx, 'field', f.id, `${f.park} ${f.name}`);
  });
  aerialTaps(page);
}
