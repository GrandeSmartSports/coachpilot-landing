// The Site page, board side: name and address, getting in, storage, the owner and its insurance chip, the
// owner's fix-it contact (crew and Schedulers), each field with its marker. An active site reads the design's own
// fs_api.site_page; a site not in use is read through the edit form (the design's site page opens active sites only).
import { esc, icon, pill } from '../ui.js';
import { openEdit } from './edit.js';
import { fieldRow } from './fields.js';

export async function renderSite(page, { id }, ctx) {
  const list = await ctx.read('fields_list', { chip: 'all' });
  let s = list.sites.find((x) => x.id === id);
  let inactive = false;
  if (!s) {
    const off = await ctx.read('fields_list', { chip: 'inactive' });
    s = off.sites.find((x) => x.id === id);
    inactive = true;
  }
  let site, canEdit = ctx.me.edits !== 'none';
  if (!inactive) {
    const sp = await ctx.read('site_page', { site: id });
    site = { ...sp.site, owner_name: sp.site.owner };
    canEdit = (sp.actions || []).includes('edit');
  } else {
    const form = await ctx.read('edit_form', { kind: 'site', id });
    const r = form.record;
    site = { id: r.id, name: r.name, address: r.address, address_confirmed: r.address_confirmed, access: r.access_note,
      parking: r.parking_note, restrooms: r.restrooms, storage: r.storage_note, owner_contact: r.owner_contact, owner_name: r.owner_name };
  }
  const fields = s ? s.fields || [] : [];
  const row = (label, v, empty = 'Not on file yet') => `<dt>${esc(label)}</dt><dd>${v ? esc(v) : `<span class="sub">${esc(empty)}</span>`}</dd>`;
  page.innerHTML = `
    <button class="back" data-go="#/fields">${icon('back')}Fields</button>
    <div class="cols"><div>
      <section class="card lift">
        <h1 class="big">${esc(site.name)}</h1>
        <div class="sub">${esc(site.owner_name || '')}${inactive ? ' · not in use' : ''}</div>
        <div class="ins pills">${site.address ? (site.address_confirmed ? pill('green', 'Address checked') : pill('amber', 'Address not confirmed')) : pill('amber', 'No address yet')}</div>
        <h2 class="sec">Getting in</h2>
        <dl class="kv">
          ${row('Address', site.address)}
          ${row('Gate and lot', site.access)}
          ${row('Parking', site.parking)}
          ${row('Restrooms', site.restrooms)}
          ${row('Storage', site.storage)}
          ${site.owner_contact !== undefined && ctx.me.edits !== 'none' ? row("Owner's contact", site.owner_contact) : ''}
        </dl>
        ${canEdit ? '<div class="btns"><button class="btn small" id="edit">Edit site</button></div>' : ''}
      </section>
    </div><div>
      <h2 class="sec">Fields<span class="n">${fields.length}</span></h2>
      <section class="card site">${fields.map((f) => fieldRow(f)).join('') || '<p class="sub">No fields.</p>'}</section>
    </div></div>`;
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) return ctx.go(b.dataset.go);
    if (e.target.closest('#edit')) return openEdit(ctx, 'site', id, site.name);
  });
}
