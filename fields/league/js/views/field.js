// The Field page, board side: name and site, owner, the warning lines, one facts line, gear lines, its requests,
// its open needs and the last edits. Edit and Edit gear only when this person may change them.
// January's coach pages import this module's pieces instead of building them again.
import { esc, icon, pill, whenWords, dayWords } from '../ui.js';
import { openEdit, openGear, openPermit } from './edit.js';

export const warnBlock = (ws) => (ws.length ? `<div class="warns">${ws.map((w) =>
  `<div class="warn ${esc(w.level)}">${icon(w.level === 'red' ? 'alert' : 'watch')}<span>${esc(w.text)}</span></div>`).join('')}</div>` : '');

const PERMIT_LEVEL = { approved: 'green', asked: 'amber', to_confirm: 'amber', denied: 'red', cancelled: 'grey', what_if: 'grey' };
export const permitRow = (p, canEdit) => `<button class="listrow" ${canEdit ? `data-permit="${esc(p.id)}"` : ''}>
  <span class="body"><span class="t">${pill(PERMIT_LEVEL[p.status], p.word)} ${esc(p.title || 'Request')}${p.request_ref ? ` <span class="m">#${esc(p.request_ref)}</span>` : ''}</span>
  ${p.covers ? `<span class="m">${esc(p.covers)}</span>` : ''}${p.next_step ? `<span class="m">Next: ${esc(p.next_step)}</span>` : ''}</span>
  ${canEdit ? `<span class="go">${icon('go')}</span>` : ''}</button>`;

const KEYS = { use: 'use', surface: 'surface', base_feet: 'bases at', rubber_feet: 'rubber', bases: 'bases', has_lights: 'lights',
  lights_confirmed: 'lights checked', size_confirmed: 'sizes checked', notes: 'notes', state: 'gear', qty: 'count', kept_in: 'kept in', active: 'in use', name: 'name' };
const changeWords = (c) => Object.keys(c.after || {}).map((k) => KEYS[k] || k.replace(/_/g, ' ')).join(', ');

export async function renderField(page, { id }, ctx) {
  const f = await ctx.read('field_board', { field: id });
  const edit = (f.actions || []).includes('edit');
  const allPermits = ctx.me.edits === 'all';
  page.innerHTML = `
    <button class="back" data-go="#/fields">${icon('back')}Fields</button>
    <div class="cols"><div>
      <section class="card lift">
        <h1 class="big">${esc(f.park)} ${esc(f.name)}</h1>
        <div class="sub">${esc(f.site.name)} · ${esc(f.owner.name)}${f.active ? '' : ' · not in use'}</div>
        ${warnBlock(f.warnings)}
        <p class="note" id="facts">${esc(f.facts)}</p>
        ${f.notes ? `<p class="sub" id="notes">${esc(f.notes)}</p>` : ''}
        <div class="btns">${edit ? '<button class="btn small" id="edit">Edit field</button><button class="btn small ghost" id="gear">Edit gear</button>' : ''}
          <button class="btn small ghost" data-go="#/site/${esc(f.site.id)}">Site: ${esc(f.site.short_name)}</button></div>
      </section>
      <h2 class="sec">Gear</h2>
      <div class="card">${f.gear.length ? f.gear.map((g) => `<div class="listrow"><span class="body"><span class="t">${esc(g.text)}</span></span></div>`).join('') : '<p class="sub">Not on file yet.</p>'}</div>
    </div><div>
      <h2 class="sec">Requests<span class="n">${f.requests.length}</span></h2>
      <div class="card">${f.requests.map((p) => permitRow(p, allPermits)).join('') || '<p class="sub">No request names this field.</p>'}</div>
      <h2 class="sec">Open needs<span class="n">${f.open_needs.length}</span></h2>
      <div class="card">${f.open_needs.map((n) => `<button class="listrow" data-go="#/needs?need=${esc(n.id)}"><span class="body"><span class="t">${esc(n.title)}</span>
        <span class="m">Need ${esc(n.ref)}${n.due_on ? ' · due ' + esc(dayWords(n.due_on)) : ''}</span></span><span class="go">${icon('go')}</span></button>`).join('') || '<p class="sub">None open.</p>'}</div>
      ${f.changes.length ? `<h2 class="sec">Last changes</h2><div class="card">${f.changes.map((c) => `<div class="listrow"><span class="body">
        <span class="t">${esc(c.by || 'Setup')}: ${esc(changeWords(c))}</span><span class="m">${esc(whenWords(c.at))}</span></span></div>`).join('')}</div>` : ''}
    </div></div>`;
  page.addEventListener('click', (e) => {
    const p = e.target.closest('[data-permit]');
    if (p) return openPermit(ctx, f.requests.find((x) => x.id === p.dataset.permit));
    const b = e.target.closest('[data-go]');
    if (b) return ctx.go(b.dataset.go);
    if (e.target.closest('#edit')) return openEdit(ctx, 'field', f.id, `${f.park} ${f.name}`);
    if (e.target.closest('#gear')) return openGear(ctx, f.id, `Gear: ${f.park} ${f.name}`);
  });
}
