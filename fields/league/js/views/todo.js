// To do: only field information still blank, by site. Worked out from the field and site records each time, so it
// empties itself as information is filled in. Each item opens the right edit sheet for people who may change it
// (a field's facts and gear: every board member, owner Dec 11; getting in: the crew and the Scheduler), or the site
// or field page for everyone else.
import { esc, icon } from '../ui.js';
import { openEdit, openGear } from './edit.js';
import { fieldLabel } from './fields.js';
import { todoWords } from './overview.js';

// A site's blanks (fs/db/206): the gate and the restrooms may never be known, so they are not asked for here. An
// address on file that nobody has checked at the site is listed to check (the Season setup's "Missing facts" counts it
// the same way).
const SITE = { address: 'address', address_check: 'address to check', parking: 'parking', storage: 'storage' };
const FIELD = { base_feet: 'base distance', rubber_feet: 'pitching rubber', bases: 'bases', lights: 'lights' };
const words = (list, map) => list.map((k) => map[k]).filter(Boolean).join(', ');
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// "Add" for a blank; "Check" when all that is left is an address to check.
const item = (open, id, title, what, label, edit, check = false) => `<button class="trow" data-open="${open}" data-id="${esc(id)}" data-title="${esc(title)}">
  <span class="body"><span class="t">${esc(label)}</span><span class="m">${esc(cap(what))}</span></span>
  ${edit ? `<span class="add">${check ? `${icon('check')}Check` : `${icon('plus')}Add`}</span>` : `<span class="go">${icon('go')}</span>`}</button>`;

export async function renderTodo(page, _p, ctx) {
  const d = await ctx.read('todo_list');
  const edit = !!d.can_edit;
  const facts = edit || !!ctx.me.facts;
  const may = (open) => (open === 'site' ? edit : facts);
  page.innerHTML = `
    <div class="hello"><h1 class="big">To do</h1>
      <div class="sub">${esc(todoWords(d.counts))}</div></div>
    ${d.sites.length ? `<div class="grid2">${d.sites.map((s) => {
      const blankFacts = s.fields.filter((f) => words(f.blanks, FIELD));
      const gear = s.fields.filter((f) => f.blanks.includes('gear'));
      return `<section class="card site todo-site">
        <button class="head" data-go="#/site/${esc(s.id)}">
          <span class="plate">${icon('site')}</span>
          <span class="nm"><span class="h3">${esc(s.name)}</span><span class="meta">${esc(s.owner.name)}</span></span>
          <span class="go">${icon('go')}</span></button>
        ${s.blanks.length ? item('site', s.id, s.name, words(s.blanks, SITE), 'Getting in', edit, s.blanks.every((b) => b === 'address_check')) : ''}
        ${blankFacts.map((f) => item('field', f.id, `${f.park} ${f.name}`, words(f.blanks, FIELD), fieldLabel(f.name), facts)).join('')}
        ${gear.map((f) => item('gear', f.id, `Gear: ${f.park} ${f.name}`, 'gear', fieldLabel(f.name), facts)).join('')}
      </section>`; }).join('')}</div>` : '<div class="card empty">Every field is filled in.</div>'}`;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-open]');
    if (t) {
      const { open, id, title } = t.dataset;
      if (!may(open)) return ctx.go(open === 'site' ? `#/site/${id}` : `#/field/${id}`);
      if (open === 'gear') return openGear(ctx, id, title);
      return openEdit(ctx, open, id, title);
    }
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
