// The Edit sheets. Each opens on the record's raw values (fs_api.edit_form), shows only what this person may
// change (can_edit), and sends only what changed. The database logs every change with who, when, before and after.
import { esc, sheet, errWords, feetText, feetValue, todayIso, dayWords, pill } from '../ui.js';

// key, input, label, hint
const DEFS = {
  field: [
    ['name', 'text', 'Name'], ['active', 'bool', 'In use this season'],
    ['use', 'choice', 'Use'], ['surface', 'choice', 'Surface'],
    ['base_feet', 'feet', 'Base distances (feet)', 'For example 60, 70. Empty: not known. "none": no base pegs.'],
    ['rubber_feet', 'feet', 'Pitching rubber (feet)', 'For example 46. Empty: not known. "none": no rubber.'],
    ['rubber_nail_down', 'bool', 'Nail down rubber needed'],
    ['size_confirmed', 'bool', 'Sizes checked at the field'],
    ['bases', 'choice', 'Bases'],
    ['has_lights', 'bool', 'Has lights'], ['lights_confirmed', 'bool', 'Lights checked'],
    ['all_weather', 'bool', 'All weather (turf)'],
    ['owner_name', 'text', "The owner's name for it"],
    ['notes', 'area', 'Notes'],
  ],
  site: [
    ['name', 'text', 'Name'], ['short_name', 'text', 'Short name'], ['active', 'bool', 'In use this season'],
    ['address', 'text', 'Address'], ['address_confirmed', 'bool', 'Address checked'],
    ['access_note', 'area', 'Getting in', 'Which gate, which lot, what is locked.'],
    ['parking_note', 'text', 'Parking'], ['restrooms', 'text', 'Restrooms'], ['storage_note', 'text', 'Storage'],
    ['owner_contact', 'area', "Owner's contact for fixes", 'Fields crew and Schedulers only.'],
  ],
  owner: [
    ['name', 'text', 'Name'], ['kind', 'choice', 'Kind'], ['confirmed', 'bool', 'Owner confirmed'],
    ['how_to_book', 'text', 'How to book'], ['needs_insurance', 'bool', 'Wants a certificate'],
    ['insurance_rule_confirmed', 'bool', 'Certificate rule confirmed by the owner'], ['notes', 'area', 'Notes'],
  ],
  permit: [
    ['status', 'choice', 'Status'], ['next_step', 'text', 'Next step'], ['title', 'text', 'Title'],
    ['covers', 'text', 'What it covers'], ['request_ref', 'text', 'Request number'], ['note', 'area', 'Note'],
  ],
  certificate: [['covers_from', 'date', 'Covers from'], ['covers_to', 'date', 'Covers to'], ['delivered_on', 'date', 'Delivered to the owner on', 'Only a delivered certificate counts.']],
  need: [['title', 'area', 'What needs doing'], ['kind', 'choice', 'Kind'], ['due_on', 'date', 'Due'], ['note', 'area', 'Note']],
};
const SAVE = {
  field: (id, changes) => ['edit_field', { field: id, changes }],
  site: (id, changes) => ['edit_site', { site: id, changes }],
  owner: (id, changes) => ['edit_owner', { owner: id, changes }],
  permit: (id, changes) => ['set_permit', { permit: id, changes }],
  certificate: (id, changes) => ['set_certificate', { cert: id, changes }],
  need: (id, changes) => ['work_need', { need: id, action: 'edit', changes }],
};

function input(def, value, choices) {
  const [k, type, label, hint] = def;
  const h = hint ? `<small class="sub">${esc(hint)}</small>` : '';
  if (type === 'bool') return `<label class="tick"><input type="checkbox" data-k="${k}" ${value ? 'checked' : ''} />${esc(label)}</label>`;
  if (type === 'choice') {
    const opts = (choices[k] || []).map((c) => `<button type="button" data-v="${esc(c.value)}" class="${c.value === value ? 'on' : ''}">${esc(c.word)}</button>`).join('');
    return `<div class="fld"><span>${esc(label)}</span><div class="seg" data-k="${k}" data-v="${esc(value ?? '')}">${opts}</div>${h}</div>`;
  }
  if (type === 'area') return `<label class="fld"><span>${esc(label)}</span><textarea data-k="${k}">${esc(value ?? '')}</textarea>${h}</label>`;
  const v = type === 'feet' ? feetText(value) : value ?? '';
  const t = type === 'date' ? 'date' : type === 'email' ? 'email' : 'text';
  return `<label class="fld"><span>${esc(label)}</span><input type="${t}" data-k="${k}" data-type="${type}" value="${esc(v)}" ${type === 'feet' ? 'inputmode="numeric"' : ''} />${h}</label>`;
}

function wireSegs(el) {
  el.querySelectorAll('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    seg.dataset.v = b.dataset.v;
  }));
}

function readForm(el, defs, record) {
  const changes = {};
  for (const [k, type] of defs) {
    const node = el.querySelector(`[data-k="${k}"]`);
    if (!node) continue;
    let v;
    if (type === 'bool') v = node.checked;
    else if (type === 'choice') v = node.dataset.v || null;
    else if (type === 'feet') v = feetValue(node.value);
    else v = node.value.trim() === '' ? null : node.value.trim();
    const was = record[k] ?? null;
    if (JSON.stringify(v) !== JSON.stringify(was)) changes[k] = v;
  }
  return changes;
}

// One record: field, site, owner, permit, certificate or need.
export async function openEdit(ctx, kind, id, title) {
  let form;
  try {
    form = (await ctx.read('edit_form', { kind, id }));
  } catch (e) {
    return sheet((el, close) => { el.innerHTML = `<h2>Edit</h2><p class="err">${esc(errWords(e))}</p><button class="btn ghost wide" id="x">Close</button>`; el.querySelector('#x').onclick = close; });
  }
  const defs = DEFS[kind].filter(([k]) => form.can_edit.includes(k));
  const rec = form.record;
  sheet((el, close) => {
    el.innerHTML = `<h2>${esc(title || 'Edit')}</h2><p class="sub">${defs.length ? 'Every change is kept with your name and the time.' : 'You can read this, but not change it.'}</p>
      <form id="f" novalidate>${defs.map((d) => input(d, rec[d[0]], form.choices || {})).join('')}
      <div class="err hide" id="err"></div>
      ${defs.length ? '<button class="btn red wide" id="save">Save</button>' : ''}</form>
      <div class="btns"><button class="btn ghost wide" id="cancel">Cancel</button></div>`;
    wireSegs(el);
    el.querySelector('#cancel').onclick = close;
    el.querySelector('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const changes = readForm(el, defs, rec);
      const err = el.querySelector('#err');
      if (!Object.keys(changes).length) { close(); return; }
      const b = el.querySelector('#save');
      b.disabled = true;
      try {
        const [call, args] = SAVE[kind](id, changes);
        await ctx.write(call, args);
        close();
        ctx.refresh();
      } catch (x) {
        b.disabled = false;
        err.textContent = errWords(x); err.classList.remove('hide');
      }
    });
  });
}

// A field's gear: one line per item. Only the items that changed are sent, one call each.
export async function openGear(ctx, fieldId, title) {
  const form = await ctx.read('edit_form', { kind: 'gear', id: fieldId });
  const states = (form.choices.state || []);
  sheet((el, close) => {
    el.innerHTML = `<h2>${esc(title || 'Gear')}</h2><p class="sub">Where each thing is kept. "Not known" until someone checks.</p>
      <form id="f" novalidate>${form.record.items.map((it) => `
        <div class="gearrow" data-item="${esc(it.item)}">
          <div class="t">${esc(it.text.split(':')[0])}</div>
          <div class="seg" data-k="state" data-v="${esc(it.state)}">${states.map((s) => `<button type="button" data-v="${esc(s.value)}" class="${s.value === it.state ? 'on' : ''}">${esc(s.word)}</button>`).join('')}</div>
          <div class="two"><input data-k="qty" inputmode="numeric" placeholder="How many" value="${esc(it.qty ?? '')}" aria-label="How many" />
          <input data-k="kept_in" placeholder="Kept in (job box 2, AY shed)" value="${esc(it.kept_in ?? '')}" aria-label="Kept in" /></div>
        </div>`).join('')}
      <div class="err hide" id="err"></div>
      <button class="btn red wide" id="save">Save</button></form>
      <div class="btns"><button class="btn ghost wide" id="cancel">Cancel</button></div>`;
    wireSegs(el);
    el.querySelector('#cancel').onclick = close;
    el.querySelector('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el.querySelector('#err');
      const b = el.querySelector('#save');
      b.disabled = true;
      try {
        let n = 0;
        for (const row of el.querySelectorAll('.gearrow')) {
          const it = form.record.items.find((x) => x.item === row.dataset.item);
          const state = row.querySelector('[data-k="state"]').dataset.v;
          const qtyTxt = row.querySelector('[data-k="qty"]').value.trim();
          const qty = qtyTxt === '' ? null : Number(qtyTxt);
          const kept = row.querySelector('[data-k="kept_in"]').value.trim() || null;
          const changes = {};
          if (state !== it.state) changes.state = state;
          if (qty !== (it.qty ?? null)) changes.qty = qty;
          if (kept !== (it.kept_in ?? null)) changes.kept_in = kept;
          if (Object.keys(changes).length) { await ctx.write('edit_gear', { field: fieldId, item: it.item, changes }, null); n++; }
        }
        close();
        if (n) { ctx.refresh(); (await import('../ui.js')).toast('Saved'); }
      } catch (x) {
        b.disabled = false;
        err.textContent = errWords(x); err.classList.remove('hide');
      }
    });
  });
}

// A request: change its status, next step and note (Scheduler).
export async function openPermit(ctx, permit) {
  return openEdit(ctx, 'permit', permit.id, permit.title || 'Request');
}

// The insurance chip: the owner's certificates, and "Add certificate" (Scheduler).
export function openInsurance(ctx, owner, canEdit) {
  sheet((el, close) => {
    const certs = owner.insurance.certs || [];
    el.innerHTML = `<h2>${esc(owner.name)}</h2><p class="sub">${pill(owner.insurance.level, owner.insurance.text)}</p>
      <div class="inset"><h4>Certificates</h4>${certs.length ? certs.map((c) => `<div class="listrow"><div class="body"><div class="t">${esc(c.text)}</div>
        <div class="m">${c.counts ? 'Counts' : 'Does not count until delivered'}</div></div>
        ${canEdit ? `<button class="btn small ghost" data-cert="${esc(c.id)}">Edit</button>` : ''}</div>`).join('') : '<p class="sub">None on file.</p>'}</div>
      ${canEdit ? `<form id="f" novalidate><h2 class="sec">Add certificate</h2>
        <label class="fld"><span>Covers from</span><input type="date" id="from" /></label>
        <label class="fld"><span>Covers to</span><input type="date" id="to" /></label>
        <label class="fld"><span>Delivered to the owner on</span><input type="date" id="dl" /><small class="sub">Leave empty until the owner has it. Only a delivered certificate counts.</small></label>
        <div class="err hide" id="err"></div>
        <button class="btn red wide" id="save">Add certificate</button></form>` : ''}
      <div class="btns"><button class="btn ghost wide" id="cancel">Close</button></div>`;
    el.querySelector('#cancel').onclick = close;
    el.querySelectorAll('[data-cert]').forEach((b) => b.addEventListener('click', () => openEdit(ctx, 'certificate', b.dataset.cert, 'Certificate')));
    el.querySelector('#f')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el.querySelector('#err');
      try {
        await ctx.write('add_certificate', { owner: owner.id, from: el.querySelector('#from').value || null, to: el.querySelector('#to').value || null, delivered: el.querySelector('#dl').value || null });
        close(); ctx.refresh();
      } catch (x) { err.textContent = errWords(x); err.classList.remove('hide'); }
    });
  });
}

const NAME_WORDS = { add: 'Add', not_needed: 'Not needed', requested: 'Requested', approved: 'Approved', delivered: 'Delivered', to_decide: 'To decide', rejected: 'Rejected' };

// One additional insured: Add, Not needed, Requested, Approved, Delivered (Scheduler).
export function openInsuredName(ctx, n, canEdit) {
  sheet((el, close) => {
    el.innerHTML = `<h2>${esc(n.legal_name)}</h2><p class="sub">${esc(n.year)} additional insured · ${pill('grey', n.word)}${n.owner ? ' · ' + esc(n.owner.name) : ' · not matched to an owner'}</p>
      ${[n.requested_on && `Requested ${dayWords(n.requested_on)}`, n.approved_on && `Approved ${dayWords(n.approved_on)}`, n.delivered_on && `Delivered ${dayWords(n.delivered_on)}`].filter(Boolean).map((x) => `<div class="sub">${esc(x)}</div>`).join('')}
      ${canEdit ? `<div class="fld"><span>Change to</span><div class="seg" id="st">${n.choices.map((c) => `<button type="button" data-v="${esc(c)}">${esc(NAME_WORDS[c] || c)}</button>`).join('')}</div></div>
      <label class="fld hide" id="dlw"><span>Delivered on</span><input type="date" id="dl" value="${todayIso()}" /></label>
      <label class="fld"><span>Note</span><input id="note" value="${esc(n.note ?? '')}" /></label>
      <div class="err hide" id="err"></div>
      <button class="btn red wide" id="save">Save</button>` : ''}
      <div class="btns"><button class="btn ghost wide" id="cancel">Close</button></div>`;
    el.querySelector('#cancel').onclick = close;
    if (!canEdit) return;
    let status = null;
    el.querySelector('#st').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      status = b.dataset.v;
      el.querySelectorAll('#st button').forEach((x) => x.classList.toggle('on', x === b));
      el.querySelector('#dlw').classList.toggle('hide', status !== 'delivered');
    });
    el.querySelector('#save').addEventListener('click', async () => {
      const changes = {};
      if (status) changes.status = status;
      if (status === 'delivered') changes.delivered_on = el.querySelector('#dl').value || todayIso();
      const note = el.querySelector('#note').value.trim() || null;
      if (note !== (n.note ?? null)) changes.note = note;
      if (!Object.keys(changes).length) return close();
      try { await ctx.write('set_insured_name', { name: n.id, changes }); close(); ctx.refresh(); }
      catch (x) { const err = el.querySelector('#err'); err.textContent = errWords(x); err.classList.remove('hide'); }
    });
  });
}

// One owner contact: add (owner only) or change (owner and contact). Scheduler and fields crew. "No longer the
// contact" keeps the row for the history and takes it off the card; nothing is deleted.
const CONTACT = [['name', 'text', 'Name', 'A person, or a shared mailbox or booking system.'], ['role', 'text', 'Role'],
  ['email', 'email', 'Email'], ['phone', 'text', 'Phone'], ['note', 'area', 'Note', 'Hours, a booking link, when to call.']];
export function openContact(ctx, { owner, contact = null }) {
  const rec = contact || {};
  sheet((el, close) => {
    el.innerHTML = `<h2>${esc(contact ? contact.name : 'Add contact')}</h2><p class="sub">${esc(owner.name)} · board side only, never shown to coaches</p>
      <form id="f" novalidate>${CONTACT.map((d) => input(d, rec[d[0]], {})).join('')}
      ${contact ? '<label class="tick"><input type="checkbox" data-k="gone" />No longer the contact</label>' : ''}
      <div class="err hide" id="err"></div>
      <button class="btn red wide" id="save">${contact ? 'Save' : 'Add contact'}</button></form>
      <div class="btns"><button class="btn ghost wide" id="cancel">Cancel</button></div>`;
    el.querySelector('#cancel').onclick = close;
    el.querySelector('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el.querySelector('#err');
      const b = el.querySelector('#save');
      const changes = readForm(el, CONTACT, rec);
      if (contact && el.querySelector('[data-k="gone"]').checked) changes.active = false;
      if (!Object.keys(changes).length) { close(); return; }
      b.disabled = true;
      try {
        if (contact) await ctx.write('edit_owner_contact', { contact: contact.id, changes });
        else await ctx.write('add_owner_contact', { owner: owner.id, contact: changes }, 'Added');
        close();
        ctx.refresh();
      } catch (x) {
        b.disabled = false;
        err.textContent = errWords(x); err.classList.remove('hide');
      }
    });
  });
}
