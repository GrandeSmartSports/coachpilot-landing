// The Site page, board side: its aerial picture on top (tap for full size, the credit line under it), name and owner,
// getting in (the address with Directions, parking, storage, the gate and restrooms when known, and the owner's
// fix-it contact for the crew and Schedulers), open problems when there are any, the owner's contacts, then its fields
// with their facts. A blank fact says "Add" to people who may edit and "Not on file" to everyone else; a gate or
// restrooms nobody knows is left out for them.
import { esc, icon, plural } from '../ui.js';
import { aerialFigure, aerialTaps } from '../aerial.js';
import { openEdit } from './edit.js';
import { fieldRow } from './fields.js';
import { gettingIn, readSite, problemList } from './field.js';
import { contactRow } from './owners.js';

export async function renderSite(page, { id }, ctx) {
  const [list, oc, sp] = await Promise.all([ctx.read('fields_page'), ctx.read('owner_contacts'), ctx.read('site_problems', { site: id })]);
  const s = list.sites.find((x) => x.id === id);
  if (!s) throw new Error('not_found');
  const si = await readSite(ctx, id, s.active);
  const crew = ctx.me.edits !== 'none';
  const fields = s.fields.filter((f) => f.active || !s.active);
  const off = s.active ? s.fields.filter((f) => !f.active) : [];
  const contacts = (oc.owners.find((o) => o.id === s.owner.id) || {}).contacts || [];
  page.innerHTML = `
    <button class="back" data-back="#/fields">${icon('back')}Back</button>
    <div class="cols"><div>
      <section class="card lift sitecard">${aerialFigure(s.key, s.name)}
        <h1 class="big">${esc(s.name)}</h1>
        <div class="sub links"><button class="inlink" data-go="#/owner/${esc(s.owner.id)}">${esc(s.owner.name)}</button>
          <span>${esc(plural(fields.length, 'field', 'fields'))}</span>${s.active ? '' : ' <span class="nof">Not in use</span>'}</div>
      </section>
      <h2 class="sec">Getting in</h2>
      <div class="card">${gettingIn(si.site, crew, { fixIt: crew })}
        ${crew ? '<div class="btns"><button class="btn small" id="edit">Edit site</button></div>' : ''}</div>
      ${sp.problems.length ? `<h2 class="sec">Open problems<span class="n">${sp.problems.length}</span></h2><div class="card">${problemList(sp.problems, sp.today)}</div>` : ''}
      <h2 class="sec">Contacts</h2>
      <div class="card contacts">${contacts.map((c) => contactRow(c, false)).join('') || '<p class="sub">No contact on file yet.</p>'}
        <button class="inlink more" data-go="#/owner/${esc(s.owner.id)}">All about ${esc(s.owner.name)}</button></div>
    </div><div>
      <h2 class="sec">Fields<span class="n">${fields.length}</span></h2>
      <section class="card site">${fields.map((f) => fieldRow(f)).join('') || '<p class="sub pad">No fields.</p>'}</section>
      ${off.length ? `<h2 class="sec">Not in use<span class="n">${off.length}</span></h2><section class="card site">${off.map((f) => fieldRow(f)).join('')}</section>` : ''}
    </div></div>`;
  page.addEventListener('click', (e) => {
    const bk = e.target.closest('[data-back]');
    if (bk) return ctx.back(bk.dataset.back);
    const b = e.target.closest('[data-go]');
    if (b) return ctx.go(b.dataset.go);
    if (e.target.closest('#edit') || e.target.closest('[data-open="site"]')) return openEdit(ctx, 'site', id, s.name);
  });
  aerialTaps(page);
}
