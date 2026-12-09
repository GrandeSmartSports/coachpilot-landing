// Owners and permits: "Needs you", the league's policies, then one card per owner: how to book, the insurance
// chip, its contacts ("Contact needed" when none), each request with its status and what it covers, its additional
// insureds by year, the owner's rules in its own words, the request window. Tap a request, the insurance chip or a
// name to change it (Scheduler). Contacts: added and changed by the Scheduler and the fields crew. Board side only.
import { esc, icon, pill, plural } from '../ui.js';
import { openContact, openEdit, openInsurance, openInsuredName, openPermit } from './edit.js';
import { permitRow } from './field.js';

// Web addresses in a contact's note become links; everything else is plain text.
const URL_RE = /(https?:\/\/[^\s;,)]+)/g;
const linkify = (text) => String(text).split(URL_RE).map((part, i) => (i % 2
  ? `<a href="${esc(part)}" target="_blank" rel="noopener noreferrer">${esc(part.replace(/^https?:\/\//, ''))}</a>`
  : esc(part))).join('');
const telOf = (phone) => String(phone).replace(/[^0-9+]/g, '');

export const contactRow = (c, canEdit) => `<div class="listrow contact">
  <span class="body"><span class="t">${esc(c.name)}</span>${c.role ? `<span class="m">${esc(c.role)}</span>` : ''}
  ${c.email || c.phone ? `<span class="links">${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${c.phone ? `<a href="tel:${esc(telOf(c.phone))}">${esc(c.phone)}</a>` : ''}</span>` : ''}
  ${c.note ? `<span class="m">${linkify(c.note)}</span>` : ''}</span>
  ${canEdit ? `<button class="btn small ghost" data-contact="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">Edit</button>` : ''}</div>`;

export const contactsBlock = (o, contacts, canEdit) => `<div class="inset contacts"><h4>Contacts</h4>
  ${contacts.length ? contacts.map((c) => contactRow(c, canEdit)).join('')
    : `<div class="listrow"><span class="body">${pill('amber', 'Contact needed')}<span class="m">Nobody on file yet</span></span></div>`}
  ${canEdit ? `<button class="btn small ghost addc" data-add-contact="${esc(o.id)}">Add contact</button>` : ''}</div>`;

const REASON = { insurance: 'Insurance', request: 'Request', window: 'Request window', insured_names: 'Additional insureds', overdue: 'Overdue need' };
const NAME_LEVEL = { to_decide: 'amber', add: 'amber', requested: 'navy', approved: 'navy', delivered: 'green', rejected: 'red', not_needed: 'grey' };

function ownerCard(o, canEdit, contacts, canContact) {
  const ins = o.insurance;
  const names = (o.insured || []).map((y) => `<div class="inset"><h4>${esc(y.year)} additional insureds</h4>${(y.names || []).map((n) =>
    `<button class="listrow" ${canEdit ? '' : 'disabled'} data-name="${esc(n.id)}"><span class="body"><span class="t">${esc(n.legal_name)}</span></span>${pill(NAME_LEVEL[n.status], n.word)}</button>`).join('')}</div>`).join('');
  const sites = (o.sites || []).filter((s) => s.active);
  const fieldsN = sites.reduce((a, s) => a + Number(s.fields), 0);
  const notAgreed = sites.reduce((a, s) => a + Number(s.not_agreed), 0);
  return `<section class="card owner${o.needs_you ? ' needs' : ''}" id="o-${esc(o.id)}">
    <div class="top2"><div class="nm"><h3>${esc(o.name)}</h3>
      <div class="meta">${esc(o.how_to_book || 'How to book: not known yet')}</div></div>
      ${canEdit ? `<button class="btn small ghost" data-edit-owner="${esc(o.id)}">Edit</button>` : ''}</div>
    <div class="ins">
      <button class="pill ${esc(ins.level)}" data-ins="${esc(o.id)}">${esc(ins.text)}</button>
      ${o.confirmed ? '' : pill('amber', 'Owner to confirm')}
      ${(o.reasons || []).map((r) => pill('red', 'Needs you: ' + (REASON[r] || r))).join('')}
    </div>
    <div class="meta">${esc(plural(sites.length, 'site', 'sites'))}, ${esc(plural(fieldsN, 'field', 'fields'))}${notAgreed ? `, ${notAgreed} not agreed yet` : ''}${o.needs_open ? ` · ${esc(plural(Number(o.needs_open), 'open need', 'open needs'))}` : ''}</div>
    ${o.window ? `<div class="warns"><div class="warn ${esc(o.window.level === 'info' ? 'amber' : o.window.level)}">${icon('watch')}<span>${esc(o.window.text)}</span></div></div>` : ''}
    ${contactsBlock(o, contacts, canContact)}
    ${o.permits.length ? `<div class="inset"><h4>Requests</h4>${o.permits.map((p) => permitRow(p, canEdit)).join('')}</div>` : ''}
    ${names}
    ${o.rules.length ? `<div class="inset"><h4>The owner's rules</h4>${o.rules.map((r) => `<div class="listrow"><span class="body"><span class="t">${esc(r.said)}</span></span></div>`).join('')}</div>` : ''}
    ${o.notes ? `<p class="sub">${esc(o.notes)}</p>` : ''}
  </section>`;
}

export async function renderOwners(page, _p, ctx) {
  const [d, oc] = await Promise.all([ctx.read('owners_board'), ctx.read('owner_contacts')]);
  const canEdit = !!d.can_edit;
  const canContact = !!oc.can_edit;
  const contactsOf = new Map(oc.owners.map((o) => [o.id, o.contacts || []]));
  const contactById = new Map(oc.owners.flatMap((o) => (o.contacts || []).map((c) => [c.id, c])));
  const card = (o) => ownerCard(o, canEdit, contactsOf.get(o.id) || [], canContact);
  const byId = new Map(d.owners.map((o) => [o.id, o]));
  const names = new Map();
  for (const o of d.owners) for (const y of o.insured || []) for (const n of y.names || []) names.set(n.id, n);
  for (const n of d.unmatched || []) names.set(n.id, n);
  const permits = new Map(d.owners.flatMap((o) => o.permits.map((p) => [p.id, p])));
  const half = Math.ceil(d.owners.length / 2);
  page.innerHTML = `
    <div class="hello"><h1 class="big">Owners and permits</h1>
      <div class="sub">${d.needs_you ? `<b>Needs you: ${esc(d.needs_you)}</b> of ${esc(d.owners.length)} owners` : `${esc(d.owners.length)} owners, nothing needs you`}${oc.needed ? ` · Contact needed: ${esc(oc.needed)}` : ''}</div></div>
    ${d.policies.map((p) => `<div class="card"><div class="listrow"><span class="body"><span class="t">${esc(p.text)}</span>
      <span class="m">${esc(plural(Number(p.names), 'additional insured', 'additional insureds'))} listed, ${esc(p.added)} added, ${esc(p.to_do)} to decide · $${esc((p.fee_cents / 100).toFixed(0))} each</span></span></div></div>`).join('')}
    <div class="grid2"><div>${d.owners.slice(0, half).map(card).join('')}</div>
      <div>${d.owners.slice(half).map(card).join('')}
      ${d.unmatched.length ? `<section class="card"><h3>Not matched to an owner</h3><div class="meta">Additional insureds with no owner on file</div>
        <div class="inset">${d.unmatched.map((n) => `<button class="listrow" data-name="${esc(n.id)}" ${canEdit ? '' : 'disabled'}><span class="body"><span class="t">${esc(n.legal_name)}</span>
        <span class="m">${esc(n.year)}</span></span>${pill(NAME_LEVEL[n.status], n.word)}</button>`).join('')}</div></section>` : ''}</div></div>`;
  page.addEventListener('click', (e) => {
    const ac = e.target.closest('[data-add-contact]');
    if (ac) return openContact(ctx, { owner: byId.get(ac.dataset.addContact) });
    const ec = e.target.closest('[data-contact]');
    if (ec) return openContact(ctx, { owner: byId.get(contactById.get(ec.dataset.contact).owner), contact: contactById.get(ec.dataset.contact) });
    const p = e.target.closest('[data-permit]');
    if (p) return openPermit(ctx, permits.get(p.dataset.permit));
    const i = e.target.closest('[data-ins]');
    if (i) return openInsurance(ctx, byId.get(i.dataset.ins), canEdit);
    const n = e.target.closest('[data-name]');
    if (n) return openInsuredName(ctx, names.get(n.dataset.name), canEdit);
    const o = e.target.closest('[data-edit-owner]');
    if (o) return openEdit(ctx, 'owner', o.dataset.editOwner, byId.get(o.dataset.editOwner).name);
  });
}
