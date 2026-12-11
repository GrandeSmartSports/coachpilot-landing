// Owners: one short row per owner (name, what it has, how it is booked). Tap one for its page: contacts first, then
// how to book with its link, the owner's yearly rules, its sites and fields, and a folded Paperwork section (closed
// by default) with its requests, insurance and additional insureds, each dated, each with where the truth lives.
// Contacts: added and changed by the Scheduler and the fields crew (tap a contact to change it). Paperwork edits: the
// Scheduler. Board side only.
import { esc, icon, plural, linkify, outLink, telOf, bookingLink, blank, bookWords, withoutUrls } from '../ui.js';
import { openContact, openEdit, openInsurance, openInsuredName, openPermit } from './edit.js';
import { fieldRow, siteHead } from './fields.js';
import { requestRow, certBlock, nameRow, source, dataCenter } from './paperwork.js';

// One contact. For people who may change it the whole row opens its sheet (its email and phone links still work).
export const contactRow = (c, canEdit) => `<div class="listrow contact${canEdit ? ' tap' : ''}"${canEdit ? ` data-contact="${esc(c.id)}" role="button" tabindex="0" aria-label="Change ${esc(c.name)}"` : ''}>
  <span class="body"><span class="t">${esc(c.name)}</span>${c.role ? `<span class="m">${esc(c.role)}</span>` : ''}
  ${c.email || c.phone ? `<span class="links">${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${c.phone ? `<a href="tel:${esc(telOf(c.phone))}">${esc(c.phone)}</a>` : ''}</span>` : ''}
  ${c.note ? `<span class="m">${linkify(c.note)}</span>` : ''}</span>
  ${canEdit ? `<span class="go">${icon('go')}</span>` : ''}</div>`;

export const contactsBlock = (o, contacts, canEdit) => `<div class="contacts">
  ${contacts.map((c) => contactRow(c, canEdit)).join('') || '<p class="sub">No contact on file yet.</p>'}
  ${canEdit ? `<button class="btn small ghost addc" data-add-contact="${esc(o.id)}">Add contact</button>` : ''}</div>`;

const KIND = { school_district: 'School district', city: 'City', hoa: 'HOA', school: 'School', club: 'Club', other: 'Owner' };

// What an owner has, in a few words: 'Allan Yorke Park, 5 fields' or '13 sites, 16 fields'.
export function holds(o) {
  const sites = (o.sites || []).filter((s) => s.active && Number(s.fields) > 0);
  const n = sites.reduce((a, s) => a + Number(s.fields), 0);
  if (!sites.length) return 'No field in use';
  return sites.length === 1 ? `${sites[0].name}, ${plural(n, 'field', 'fields')}` : `${plural(sites.length, 'site', 'sites')}, ${plural(n, 'field', 'fields')}`;
}
const openFolds = new Set();                                       // Paperwork stays open across a save, closed on a fresh visit
const liveFields = (o) => (o.sites || []).filter((s) => s.active).reduce((a, s) => a + Number(s.fields), 0);

export async function renderOwners(page, _p, ctx) {
  const d = await ctx.read('owners_board');
  const owners = [...d.owners].sort((a, b) => liveFields(b) - liveFields(a) || a.name.localeCompare(b.name));
  page.innerHTML = `
    <div class="hello"><h1 class="big">Owners</h1><div class="sub">${esc(plural(owners.length, 'owner', 'owners'))}</div></div>
    <div class="group owners">${owners.map((o) => `<button class="srow owner" data-go="#/owner/${esc(o.id)}" id="o-${esc(o.id)}">
      <span class="body"><span class="t">${esc(o.name)}</span><span class="m">${esc(holds(o))}</span>
      ${withoutUrls(o.how_to_book) ? `<span class="m book">${esc(withoutUrls(o.how_to_book))}</span>` : ''}</span>
      <span class="go">${icon('go')}</span></button>`).join('')}</div>`;
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}

export async function renderOwner(page, { id, q, again }, ctx) {
  if (!again) openFolds.delete(id);
  const [d, oc, fp, cd] = await Promise.all([ctx.read('owners_board'), ctx.read('owner_contacts'), ctx.read('fields_page'), ctx.read('cert_dates')]);
  const o = d.owners.find((x) => x.id === id);
  if (!o) throw new Error('not_found');
  const canEdit = !!d.can_edit;
  const canContact = !!oc.can_edit;
  const contacts = (oc.owners.find((x) => x.id === id) || {}).contacts || [];
  const link = bookingLink(o, contacts);
  const sites = fp.sites.filter((s) => s.owner.id === id && s.active && s.fields.some((f) => f.active));
  const names = new Map((o.insured || []).flatMap((y) => (y.names || []).map((n) => [n.id, n])));
  const permits = new Map(o.permits.map((p) => [p.id, p]));
  const open = q.paperwork === 'open' || openFolds.has(id);
  const bookText = withoutUrls(o.how_to_book);
  const entered = new Map((cd.certs || []).map((c) => [c.id, c.entered_on]));
  page.innerHTML = `
    <button class="back" data-back="#/owners">${icon('back')}Back</button>
    <div class="cols"><div>
      <section class="card lift owner-page">
        <div class="top2"><div class="nm"><h1 class="big">${esc(o.name)}</h1><div class="sub">${esc(KIND[o.kind] || 'Owner')} · ${esc(holds(o))}</div></div>
          ${canEdit ? `<button class="btn small ghost" data-edit-owner="${esc(o.id)}">Edit</button>` : ''}</div>
        <h2 class="sec">Contacts</h2>
        ${contactsBlock(o, contacts, canContact)}
      </section>
      <h2 class="sec">How to book</h2>
      <div class="card">${bookText ? `<p class="bookhow">${esc(bookText)}</p>` : link ? '' : `<p class="bookhow">${blank(canEdit, 'owner')}</p>`}
        ${link ? `<p class="booklink">${outLink(link, bookWords(link), 'btn small ghost')}</p>` : ''}</div>
      ${o.rules.length ? `<h2 class="sec">Rules</h2>
        <div class="card">${o.rules.map((r) => `<div class="listrow"><span class="body"><span class="t">${esc(r.said)}</span></span></div>`).join('')}</div>` : ''}
    </div><div>
      <h2 class="sec">Sites and fields<span class="n">${sites.length}</span></h2>
      ${sites.map((s) => `<section class="card site">${siteHead(s, { owner: false })}${s.fields.filter((f) => f.active).map((f) => fieldRow(f)).join('')}</section>`).join('')
        || '<div class="card empty">No field in use.</div>'}
    </div></div>
    <details class="fold" id="paperwork"${open ? ' open' : ''}>
      <summary><span class="ic">${icon('paper')}</span><span class="body"><span class="t">Paperwork</span><span class="m">Requests and insurance</span></span><span class="go">${icon('down')}</span></summary>
      <div class="foldin">
        <h3>Requests<span class="n">${o.permits.length}</span></h3>
        <div class="card">${o.permits.map((p) => requestRow(p, canEdit)).join('') || '<p class="sub">No request this season.</p>'}
          ${source(link)}</div>
        <h3>Insurance</h3>
        <div class="card">${certBlock(o, entered)}${dataCenter()}</div>
        ${(o.insured || []).map((y) => `<h3>${esc(y.year)} additional insureds</h3>
          <div class="card">${(y.names || []).map((n) => nameRow(n, canEdit)).join('')}${dataCenter()}</div>`).join('')}
        ${o.notes || !o.confirmed ? `<h3>Notes</h3><div class="card">
          ${o.confirmed ? '' : '<p class="m">Owner not confirmed yet.</p>'}${o.notes ? `<p class="m">${esc(o.notes)}</p>` : ''}
          <p class="src">Date not on file</p></div>` : ''}
      </div>
    </details>`;
  page.addEventListener('keydown', (e) => {
    const ec = e.target.closest?.('[data-contact]');
    if (ec && e.target === ec && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ec.click(); }
  });
  page.querySelector('#paperwork').addEventListener('toggle', (e) => {
    if (e.target.open) openFolds.add(id); else openFolds.delete(id);
  });
  page.addEventListener('click', (e) => {
    const bk = e.target.closest('[data-back]');
    if (bk) return ctx.back(bk.dataset.back);
    const ac = e.target.closest('[data-add-contact]');
    if (ac) return openContact(ctx, { owner: o });
    const ec = e.target.closest('[data-contact]');
    if (ec && !e.target.closest('a')) return openContact(ctx, { owner: o, contact: contacts.find((c) => c.id === ec.dataset.contact) });
    const p = e.target.closest('[data-permit]');
    if (p) return openPermit(ctx, permits.get(p.dataset.permit));
    const i = e.target.closest('[data-ins]');
    if (i) return openInsurance(ctx, o, canEdit);
    const n = e.target.closest('[data-name]');
    if (n) return openInsuredName(ctx, names.get(n.dataset.name), canEdit);
    if (e.target.closest('[data-edit-owner]') || e.target.closest('[data-open="owner"]')) return openEdit(ctx, 'owner', o.id, o.name);
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
