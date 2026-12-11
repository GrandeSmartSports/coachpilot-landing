// To do: only field information still blank, by site. Worked out from the field and site records each time, so it
// empties itself as information is filled in. Each item opens the right edit sheet (people who may edit) or the
// site or field page (everyone else).
import { esc, icon, plural } from '../ui.js';
import { openEdit, openGear } from './edit.js';
import { fieldLabel } from './fields.js';

const SITE = { address: 'address', access: 'gate and lot', parking: 'parking', restrooms: 'restrooms', storage: 'storage' };
const FIELD = { base_feet: 'base distance', rubber_feet: 'pitching rubber', bases: 'bases', lights: 'lights' };
const words = (list, map) => list.map((k) => map[k]).filter(Boolean).join(', ');
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const item = (open, id, title, what, label, edit) => `<button class="trow" data-open="${open}" data-id="${esc(id)}" data-title="${esc(title)}">
  <span class="body"><span class="t">${esc(label)}</span><span class="m">${esc(cap(what))}</span></span>
  <span class="add">${edit ? 'Add' : icon('go')}</span></button>`;

export async function renderTodo(page, _p, ctx) {
  const d = await ctx.read('todo_list');
  const edit = !!d.can_edit;
  const n = d.counts.fields;
  page.innerHTML = `
    <div class="hello"><h1 class="big">To do</h1>
      <div class="sub">${n ? `${esc(plural(n, 'field needs', 'fields need'))} information` : 'Every field is filled in.'}</div></div>
    ${d.sites.length ? `<div class="grid2">${d.sites.map((s) => {
      const facts = s.fields.filter((f) => words(f.blanks, FIELD));
      const gear = s.fields.filter((f) => f.blanks.includes('gear'));
      return `<section class="card site todo-site">
        <button class="head" data-go="#/site/${esc(s.id)}">
          <span class="plate">${icon('site')}</span>
          <span class="nm"><span class="h3">${esc(s.name)}</span><span class="meta">${esc(s.owner.name)}</span></span>
          <span class="go">${icon('go')}</span></button>
        ${s.blanks.length ? item('site', s.id, s.name, words(s.blanks, SITE), 'Getting in', edit) : ''}
        ${facts.map((f) => item('field', f.id, `${f.park} ${f.name}`, words(f.blanks, FIELD), fieldLabel(f.name), edit)).join('')}
        ${gear.map((f) => item('gear', f.id, `Gear: ${f.park} ${f.name}`, 'gear', fieldLabel(f.name), edit)).join('')}
      </section>`; }).join('')}</div>` : '<div class="card empty">Every field is filled in.</div>'}`;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-open]');
    if (t) {
      const { open, id, title } = t.dataset;
      if (!edit) return ctx.go(open === 'site' ? `#/site/${id}` : `#/field/${id}`);
      if (open === 'gear') return openGear(ctx, id, title);
      return openEdit(ctx, open, id, title);
    }
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
