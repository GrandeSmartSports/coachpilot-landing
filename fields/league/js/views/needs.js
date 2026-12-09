// Needs: the open needs as one working list, by kind. Chips Open, Overdue, Mine, Done, All. Tap a need: Doing,
// Done, Drop (one line why), a note, a due date, Edit. "Add a need" at the top.
import { esc, icon, chips, pill, sheet, errWords, whenWords } from '../ui.js';
import { openEdit } from './edit.js';

const CHIPS = [['open', 'Open'], ['overdue', 'Overdue'], ['mine', 'Mine'], ['done', 'Done'], ['all', 'All']];
const KINDS = [['insurance', 'Insurance'], ['paperwork', 'Paperwork'], ['access', 'Access'], ['gear', 'Gear'], ['field_facts', 'Field facts'],
  ['decision', 'Decisions'], ['project', 'Projects'], ['upkeep', 'Upkeep']];

function needRow(n) {
  const cls = [n.status, n.overdue ? 'overdue' : ''].join(' ');
  return `<button class="need ${esc(cls)}" data-need="${esc(n.id)}">
    <span class="box">${['done', 'dropped'].includes(n.status) ? icon('check') : ''}</span>
    <span class="body"><span class="t">${esc(n.title)}</span>
      ${n.where ? `<span class="m">${esc(n.where)}</span>` : ''}
      <span class="pills">${n.status === 'doing' ? pill('amber', 'Doing' + (n.assigned ? ': ' + n.assigned.name : '')) : ''}${n.due_text ? pill(n.overdue ? 'red' : 'grey', n.due_text) : ''}${n.status === 'dropped' ? pill('grey', 'Dropped') : ''}${n.status === 'done' ? pill('green', 'Done') : ''}</span>
    </span></button>`;
}

function openNeed(ctx, n) {
  const can = n.actions || [];
  sheet((el, close) => {
    el.innerHTML = `<h2>${esc(n.title)}</h2>
      <p class="sub">Need ${esc(n.ref)} · ${esc(n.kind_word)} · ${esc(n.word)}${n.due_text ? ' · ' + esc(n.due_text) : ''}</p>
      ${n.where ? `<p class="note">${esc(n.where)}</p>` : ''}
      ${n.note ? `<div class="inset"><h4>Note</h4>${esc(n.note)}</div>` : ''}
      ${n.closed_note ? `<div class="inset"><h4>${n.status === 'dropped' ? 'Why dropped' : 'Done'}</h4>${esc(n.closed_note)}</div>` : ''}
      ${n.last ? `<p class="sub">Last: ${esc(n.last.what)}${n.last.by ? ' by ' + esc(n.last.by) : ''}, ${esc(whenWords(n.last.at))}</p>` : ''}
      ${can.length ? `
        <label class="fld"><span>Note</span><textarea id="note" placeholder="What happened, who you asked"></textarea></label>
        <div class="err hide" id="err"></div>
        <div class="btns">
          ${can.includes('doing') ? '<button class="btn small" data-a="doing">Doing</button>' : ''}
          ${can.includes('done') ? '<button class="btn small red" data-a="done">Done</button>' : ''}
          ${can.includes('note') ? '<button class="btn small ghost" data-a="note">Save note</button>' : ''}
          ${can.includes('drop') ? '<button class="btn small ghost" data-a="drop">Drop</button>' : ''}
          ${can.includes('open_again') ? '<button class="btn small ghost" data-a="open_again">Open again</button>' : ''}
        </div>
        ${can.includes('due') ? `<label class="fld"><span>Due</span><input type="date" id="due" value="${esc(n.due_on || '')}" /></label>
          <button class="btn small ghost" data-a="due">Set due date</button>` : ''}
        ${can.includes('edit') ? ' <button class="btn small ghost" data-a="edit">Edit</button>' : ''}` : '<p class="sub">You can read this, but not change it.</p>'}
      <div class="btns"><button class="btn ghost wide" id="cancel">Close</button></div>`;
    el.querySelector('#cancel').onclick = close;
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const action = b.dataset.a;
      if (action === 'edit') { close(); return openEdit(ctx, 'need', n.id, `Need ${n.ref}`); }
      const note = el.querySelector('#note')?.value.trim() || null;
      const err = el.querySelector('#err');
      const args = { need: n.id, action, note };
      if (action === 'due') args.changes = { due_on: el.querySelector('#due').value || null };
      if (action === 'drop' && !note) { err.textContent = 'Add one line in the note saying why.'; err.classList.remove('hide'); return; }
      if (action === 'note' && !note) { err.textContent = 'Write the note first.'; err.classList.remove('hide'); return; }
      try {
        await ctx.write('work_need', args, { doing: 'Marked Doing', done: 'Done', drop: 'Dropped', note: 'Note saved', due: 'Due date set', open_again: 'Open again' }[action]);
        close();
        ctx.refresh();
      } catch (x) { err.textContent = errWords(x); err.classList.remove('hide'); }
    });
  });
}

function addNeed(ctx) {
  sheet((el, close) => {
    el.innerHTML = `<h2>Add a need</h2><p class="sub">One thing someone has to do.</p>
      <label class="fld"><span>What needs doing</span><textarea id="t" placeholder="Confirm the lights at Maple Lawn East"></textarea></label>
      <div class="fld"><span>Kind</span><div class="seg" id="k">${KINDS.map(([k, w]) => `<button type="button" data-v="${k}">${w}</button>`).join('')}</div></div>
      <label class="fld"><span>Due (optional)</span><input type="date" id="due" /></label>
      <label class="fld"><span>Note (optional)</span><textarea id="note"></textarea></label>
      <div class="err hide" id="err"></div>
      <button class="btn red wide" id="save">Add</button>
      <div class="btns"><button class="btn ghost wide" id="cancel">Cancel</button></div>`;
    let kind = null;
    el.querySelector('#k').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      kind = b.dataset.v;
      el.querySelectorAll('#k button').forEach((x) => x.classList.toggle('on', x === b));
    });
    el.querySelector('#cancel').onclick = close;
    el.querySelector('#save').addEventListener('click', async () => {
      const err = el.querySelector('#err');
      const need = { title: el.querySelector('#t').value.trim(), kind };
      if (el.querySelector('#due').value) need.due_on = el.querySelector('#due').value;
      if (el.querySelector('#note').value.trim()) need.note = el.querySelector('#note').value.trim();
      try { await ctx.write('add_need', { need }, 'Added'); close(); ctx.refresh(); }
      catch (x) { err.textContent = errWords(x); err.classList.remove('hide'); }
    });
  });
}

export async function renderNeeds(page, { q }, ctx) {
  const chip = CHIPS.some(([k]) => k === q.chip) ? q.chip : 'open';
  const d = await ctx.read('needs_list', { chip: q.need ? 'all' : chip });
  // overdue first, then by due date (none last), then by number
  const rank = (n) => [n.overdue ? 0 : 1, n.due_on || '9999-12-31', n.ref];
  for (const k of d.kinds) k.needs.sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; });
  const all = d.kinds.flatMap((k) => k.needs);
  const total = all.length;
  const half = [];
  let acc = 0;
  for (const k of d.kinds) { (acc < total / 2 ? (half[0] ||= []) : (half[1] ||= [])).push(k); acc += k.needs.length; }
  const col = (ks = []) => ks.map((k) => `<h2 class="sec">${esc(k.label)}<span class="n">${esc(k.count)}</span></h2>
    <div class="group">${k.needs.map(needRow).join('')}</div>`).join('');
  page.innerHTML = `
    <div class="hello"><h1 class="big">Needs</h1><div class="sub">${d.counts.open} open${d.counts.overdue ? `, <b>${d.counts.overdue} overdue</b>` : ''}</div></div>
    ${chips(CHIPS, q.need ? '' : chip, d.counts)}
    ${(d.actions || []).includes('add_need') ? '<div class="btns"><button class="btn red" id="add">Add a need</button></div>' : ''}
    ${total ? `<div class="grid2"><div>${col(half[0])}</div><div>${col(half[1])}</div></div>` : '<div class="card empty">Nothing on this list.</div>'}`;
  page.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]');
    if (c) return ctx.go('#/needs' + (c.dataset.chip === 'open' ? '' : `?chip=${c.dataset.chip}`));
    if (e.target.closest('#add')) return addNeed(ctx);
    const n = e.target.closest('[data-need]');
    if (n) return openNeed(ctx, all.find((x) => x.id === n.dataset.need));
  });
  if (q.need) { const n = all.find((x) => x.id === q.need); if (n) setTimeout(() => openNeed(ctx, n), 0); }
}

