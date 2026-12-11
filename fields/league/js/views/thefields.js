// The Overview's fields card and the lists it opens (approved design, Dec 11). Six closed rows, Divisions first, then
// base paths, pitching rubber, games or practice, lights and surface; one open at a time, its heading stays in view.
// A row opens into tiles with counts and a "Not known" row; a tile opens its list (own link, chips to switch, Share).
// A list of one value takes more fields ("Add a field": a search by site, one plain confirm saying what changes, Undo)
// and loses wrong ones ("Not this"); on a Not known list every row has Add. Every change goes to the database with a
// request number and is saved there with who and when. Board members may change field facts and divisions (the
// database says so in field_views' can_change); everyone else reads.
import { esc, icon, toast, sheet, closeSheet, errWords, share } from '../ui.js';
import * as FV from '../fieldviews.js';
import { openFieldDivisions } from './division.js';

const { plural } = FV;

// The newest model each view drew, so the words after a save can say what moved.
export const seen = { model: null, field: null };
let fresh = null;

// ---------- saving: one change, its words, a way back ----------

// After a save: the page draws again, the changed row flashes and comes into view, and a toast says what changed,
// with Undo (itself a change, saved with who and when).
async function finish(ctx, words, undo, freshId) {
  closeSheet();
  fresh = freshId || null;
  await ctx.refresh();
  fresh = null;
  const row = document.querySelector('.lrow.fresh');
  if (row) {
    const r = row.getBoundingClientRect(), toph = document.querySelector('header.top')?.offsetHeight || 0;
    if (r.top < toph || r.bottom > window.innerHeight - 110) window.scrollBy(0, r.top - Math.round(window.innerHeight / 3));
  }
  toast(typeof words === 'function' ? words() : words, undo ? { undo: async () => { await undo(); await ctx.refresh(); toast('Changed back'); } } : {});
}

// A field's facts: only the columns that change, through fs_api.edit_field. Undo sends the old values back.
export async function saveFact(ctx, f, fn, { text, fresh: flash = false } = {}) {
  const next = FV.changed(f, fn);
  const changes = FV.toChanges(f, next);
  if (!Object.keys(changes).length) { closeSheet(); return false; }
  await ctx.write('edit_field', { field: f.id, changes }, null);
  const back = FV.toChanges(next, f);
  await finish(ctx, text, () => ctx.write('edit_field', { field: f.id, changes: back }, null), flash ? f.id : null);
  return true;
}
// One division on one field, through fs_api.set_fit ('rec': back to recommended). Undo puts back what was there.
export async function saveFit(ctx, f, d, choice, { text, fresh: flash = false } = {}) {
  const was = FV.mine(f, d);
  await ctx.write('set_fit', { field: f.id, division: d.id, choice }, null);
  await finish(ctx, text, () => ctx.write('set_fit', { field: f.id, division: d.id, choice: was ? was.v : 'rec' }, null), flash ? f.id : null);
}
const tryIt = async (el, fn) => {
  try { await fn(); } catch (e) {
    const err = el?.querySelector('.err');
    if (err) { err.textContent = errWords(e); err.classList.remove('hide'); } else toast(errWords(e));
  }
};

// ---------- the Overview card ----------

export function fieldsCard(m, open) {
  return `<div class="acc" id="thefields">${FV.ORDER.map((k) => accRow(m, k, open)).join('')}</div>`;
}
function accRow(m, k, open) {
  const isOpen = open === k;
  let head, ic, label, panel = '';
  if (k === 'divisions') {
    const ls = FV.leagueStats(m);
    label = 'Divisions'; ic = 'divisions';
    head = !m.divisions.length ? 'None on file for this season yet'
      : `Recommended from field sizes${ls.changed ? ` · ${plural(ls.changed, 'field')} changed` : ''}${ls.sizes ? ` · <span class="gap">${ls.sizes} need sizes</span>` : ''}`;
    if (isOpen) panel = divisionsPanel(m, ls);
  } else {
    const v = FV.VIEWS[k], n = FV.count(m.fields, FV.unkGroup(v, m.fields));
    label = v.label; ic = v.icon;
    head = `${esc(v.head(m.fields))}${n ? ` · <span class="gap">${n} not known</span>` : ''}`;
    if (isOpen) panel = factPanel(m, k, v);
  }
  return `<div class="acc-row${isOpen ? ' open' : ''}${k === 'divisions' ? ' lead' : ''}" id="row-${k}">
    <button class="acc-h" data-toggle="${k}" aria-expanded="${isOpen}"><span class="ic">${icon(ic)}</span>
      <span class="body"><span class="t">${label}</span><span class="m">${head}</span></span><span class="go">${icon('down')}</span></button>
    ${panel ? `<div class="acc-p">${panel}</div>` : ''}</div>`;
}
function factPanel(m, k, v) {
  const gs = v.groups(m.fields).map((g) => ({ ...g, n: FV.count(m.fields, g) }));
  const known = gs.filter((g) => !g.unk && g.n), unk = gs.find((g) => g.unk);
  const note = v.note && v.note(m.fields);
  return `<div class="tiles${known.length === 2 || known.length === 4 ? ' two' : ''}">${known.map((g) => `<button class="stat" data-go="#/list/${k}/${g.val}">
      <b${g.word ? ' class="w"' : ''}>${esc(g.label)}</b><span>${plural(g.n, 'field')}</span></button>`).join('')}</div>
    ${note ? `<p class="note">${esc(note)}</p>` : ''}${unkLine(m, k, unk.n, unk.val)}`;
}
const unkLine = (m, k, n, v) => (n ? `<button class="unkrow" data-go="#/list/${k}/${v}"><span class="mk"></span><span class="body"><span class="t">Not known</span>
    <span class="m">${plural(n, 'field')} to fill in</span></span><span class="go">${icon('go')}</span></button>`
  : `<p class="okrow">${icon('check')}Known on all ${m.fields.length} fields</p>`);
// One tile per division: its name, its sizes and where it plays now. Then the grid, the fields whose base size comes
// first, and the fields with no base pegs, which are their own group: set by hand.
function divisionsPanel(m, ls) {
  if (!m.divisions.length) return '<p class="note">No divisions on file for this season yet.</p>';
  return FV.SPORTS.map(([sp, word]) => {
    const ds = m.divisions.filter((d) => d.sport === sp);
    if (!ds.length) return '';
    return `<div class="grp-h">${word}</div><div class="dtiles">${ds.map((d) => {
      const c = FV.divCounts(m.fields, d);
      return `<button class="dtile${sp === 'challenger' ? ' wide' : ''}" data-go="#/division/${esc(d.id)}"><b>${esc(d.name)}</b><span class="z">${esc(FV.sizeShort(d))}</span>
        <span class="s"><span class="nw">${c.games ? `Games ${c.games}` : '<span class="gap">Games 0</span>'},</span> <span class="nw">practice ${c.practice}</span></span></button>`;
    }).join('')}</div>`;
  }).join('')
    + `<button class="linkrow" data-go="#/grid"><span>${icon('grid')}</span><span class="body">See all in one grid<span class="m">${m.divisions.length} divisions by ${m.fields.length} fields</span></span><span class="go">${icon('go')}</span></button>`
    + (ls.sizes ? `<button class="unkrow" data-go="#/list/divisions/sizes"><span class="mk"></span><span class="body"><span class="t">Sizes needed</span>
        <span class="m">${plural(ls.sizes, 'field')} to fill in</span></span><span class="go">${icon('go')}</span></button>`
      : `<p class="okrow">${icon('check')}Base sizes known on all ${m.fields.length} fields</p>`)
    + (ls.pegs ? `<button class="linkrow pegs" data-go="#/list/divisions/pegs"><span>${icon('fields')}</span><span class="body">${plural(ls.pegs, 'field')} with no base pegs<span class="m">Set by hand</span></span><span class="go">${icon('go')}</span></button>` : '');
}
// The card's taps: a row opens (and the one open closes), its heading stays where it was; the link remembers which.
export function wireFieldsCard(page, m, open, ctx) {
  let now = open;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (!t) return;
    e.stopPropagation();
    const k = t.dataset.toggle, before = t.getBoundingClientRect().top;
    now = now === k ? null : k;
    const hash = now ? `#/overview?open=${now}` : '#/overview';
    history.replaceState(history.state, '', hash);
    ctx.replaced(hash);
    page.querySelector('#thefields').outerHTML = fieldsCard(m, now);
    const h = page.querySelector(`[data-toggle="${k}"]`);
    window.scrollBy(0, h.getBoundingClientRect().top - before);
    const toph = document.querySelector('header.top')?.offsetHeight || 0, top = h.parentNode.getBoundingClientRect().top;
    if (top < toph) window.scrollBy(0, top - toph);
  }, true);
}

// ---------- a list ----------

// Fact views, or the fields whose divisions wait (sizes needed first; no base pegs, set by hand).
function listSource(k) {
  if (FV.VIEWS[k]) {
    const v = FV.VIEWS[k];
    return { kind: 'fact', edit: v.edit, groups: (fields) => v.groups(fields) };
  }
  if (k === 'divisions') {
    return { kind: 'sizes', groups: () => [
      { val: 'sizes', label: 'Sizes needed', unk: true, title: 'Sizes needed', test: FV.needSizes },
      { val: 'pegs', label: 'No base pegs', word: true, title: 'No base pegs', test: FV.noPegs },
    ] };
  }
  return null;
}

export async function renderList(page, { id: k, sub: v }, ctx) {
  if (k && k.startsWith('div-')) { ctx.swap(`#/division/${k.slice(4)}`); return; }
  const m = FV.model(await ctx.read('field_views'));
  seen.model = m;
  const src = listSource(k);
  const groups = src ? src.groups(m.fields).map((x) => ({ ...x, n: FV.count(m.fields, x) })) : [];
  const g = groups.find((x) => x.val === v);
  if (!g) throw new Error('not_found');
  const list = FV.sorted(m, m.fields.filter(g.test));
  const can = m.canChange;
  const sizes = src.kind === 'sizes';
  // Not known lists (and Sizes needed) have an Add on every row, which opens that fact.
  const add = can && g.unk ? (sizes ? 'base' : src.edit) : null;
  // A list of one value can take more fields, and lose ones that are wrong.
  const op = can && !g.unk && !sizes ? FV.opFor(m, k, v) : null;
  // No base pegs: nothing is recommended there, so each row opens that field's divisions to set by hand.
  const set = can && sizes && v === 'pegs';
  const rows = list.map((f) => `<div class="lrow${fresh === f.id ? ' fresh' : ''}">
      <button class="frow" data-go="#/field/${esc(f.id)}"><span class="mk${add ? ' amber' : ''}"></span><span class="body"><span class="nm">${esc(FV.fieldName(f))}</span>
        <span class="facts">${FV.factsLine(f, null, sizes) || 'Sizes not on file'}</span></span>${add || op || set ? '' : `<span class="go">${icon('go')}</span>`}</button>
      ${add ? `<button class="addlink" data-fact="${add}" data-f="${esc(f.id)}">${icon('plus')}Add</button>` : ''}
      ${set ? `<button class="addlink" data-act="set-divs" data-f="${esc(f.id)}">Set divisions</button>` : ''}
      ${op ? `<button class="notthis" data-act="not-this" data-f="${esc(f.id)}">${icon('x')}Not this</button>` : ''}</div>`).join('');
  const none = g.unk ? `<div class="allset">${icon('check')}${sizes ? 'Sizes known on every field' : 'All known'}</div>`
    : `<p class="empty">${op ? 'No fields on this list yet.' : 'No fields here yet.'}</p>`;
  // A fact's lists switch by chips. Sizes needed and No base pegs are two different things (a size to fill in; a
  // field set by hand), so each stands alone with its own title.
  const chips = groups.length > 1 && !sizes ? `<div class="chips scroll" role="tablist">${groups.map((x) => `<button class="chip${x.unk ? ' unk' : ''}${x.val === v ? ' on' : ''}${x.n ? '' : ' zero'}"
      role="tab" aria-selected="${x.val === v}" data-swap="#/list/${k}/${x.val}">${esc(x.label)}<span class="n">${x.n}</span></button>`).join('')}</div>` : '';
  page.innerHTML = `<button class="back" data-back="#/overview?open=${k}">${icon('back')}Back</button>
    <div class="lhead"><div class="hello"><h1 class="big">${esc(g.title)}</h1><p class="sub">${esc(plural(list.length, 'field'))}${list.length ? ` at ${esc(plural(FV.siteCount(list), 'site'))}` : ''}</p></div>
      <button class="share" data-act="share">${icon('share')}Share</button></div>
    ${op ? `<div class="addbar"><button class="btn small addf" data-act="add-to">${icon('plus')}Add a field</button></div>` : ''}
    ${chips}<div class="group">${rows || none}</div>`;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-swap],[data-back],[data-fact],[data-act]');
    if (!t) return;
    if (t.dataset.back) return ctx.back(t.dataset.back);
    if (t.dataset.swap) return ctx.swap(t.dataset.swap);
    if (t.dataset.go) return ctx.go(t.dataset.go);
    if (t.dataset.fact) {
      const f = m.FBY[t.dataset.f];
      const left = () => { const mm = seen.model; const n = sizes ? mm.fields.filter(FV.needSizes).length : FV.count(mm.fields, FV.unkGroup(FV.VIEWS[k], mm.fields)); return `Saved. ${n} left.`; };
      return openFact(ctx, f, t.dataset.fact, { text: left });
    }
    const a = t.dataset.act;
    if (a === 'share') return share();
    if (a === 'set-divs') {
      const f = m.FBY[t.dataset.f];
      return ctx.read('field_divisions', { field: f.id }).then((fd) => openFieldDivisions(ctx, f, fd)).catch((x) => toast(errWords(x)));
    }
    if (a === 'add-to') return addSheet(ctx, m, op);
    if (a === 'not-this') return notThis(ctx, m, op, m.FBY[t.dataset.f]);
  });
  // A long chip row scrolls sideways: keep the one you are on in view.
  requestAnimationFrame(() => {
    const on = page.querySelector('.chips.scroll .chip.on');
    if (!on) return;
    const cr = on.parentNode.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (r.right > cr.right - 8) on.parentNode.scrollLeft += r.left - cr.left - 24;
  });
}

// ---------- sheets: one fact; add a field; take one off; which is right ----------

// One fact of one field: the field's answer picked; base paths and the rubber take more than one. Saving it as it was
// changes nothing.
export function openFact(ctx, f, k, { text = 'Saved.' } = {}) {
  const c = FV.CHOICES[k];
  let pick = FV.picked(f, k);
  sheet((el, close) => {
    const draw = () => {
      el.innerHTML = `<h2>${esc(c.title)}</h2><p class="sub">${esc(FV.fieldName(f))}</p>
        <div class="seg">${c.opts.map((o, i) => `<button type="button" data-opt="${i}" class="${pick.includes(o[0]) ? 'on' : ''}" aria-pressed="${pick.includes(o[0])}">${esc(o[1])}</button>`).join('')}</div>
        <p class="err hide"></p>
        <div class="btns"><button class="btn ghost" data-close="1">Cancel</button><button class="btn" id="save-fact"${pick.length ? '' : ' disabled'}>Save</button></div>`;
    };
    draw();
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-opt],[data-close],#save-fact');
      if (!b) return;
      if (b.dataset.close) return close();
      if (b.dataset.opt) {
        const v = c.opts[+b.dataset.opt][0];
        if (!c.multi) pick = [v];
        else if (v === 'none') pick = pick.includes('none') ? [] : ['none'];
        else { pick = pick.filter((x) => x !== 'none'); pick = pick.includes(v) ? pick.filter((x) => x !== v) : [...pick, v]; }
        return draw();
      }
      if (!pick.length) return;
      b.disabled = true;
      await tryIt(el, () => saveFact(ctx, f, FV.applyPick(k, pick), { text }));
      if (el.isConnected) b.disabled = false;
    });
  });
}

const fine = () => !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
// "Add a field": the fields not on this list, by site, with a search; tap one, then one confirm.
export function addSheet(ctx, m, op) {
  const st = { q: '', f: null, ch: op.dflt, top: 0 };
  const hay = (f) => `${FV.fieldName(f)} ${m.SITE[f.site]?.name || ''} ${f.key || ''}`.replace(/-/g, ' ').toLowerCase();
  sheet((el) => {
    const shell = el.parentNode;
    const draw = () => {
      shell.classList.toggle('tall', !st.f);
      if (st.f) return confirmStep();
      const cand = FV.sorted(m, m.fields.filter((f) => !op.has(f)));
      el.innerHTML = `<div class="addtop"><div class="shead"><h2>${esc(op.title)}</h2><button class="linkbtn" data-close="1">Close</button></div>
        <p class="sub">${cand.length ? esc(plural(cand.length, 'field')) + ' not on this list' : 'Every field is on this list'}</p>
        ${cand.length ? `<label class="search">${icon('search')}<input type="search" placeholder="Search fields or sites" aria-label="Search fields or sites" autocomplete="off" enterkeyhint="search" /></label>` : ''}
        </div><div class="picks"></div>`;
      const input = el.querySelector('input'), box = el.querySelector('.picks');
      const list = () => {
        const q = st.q.trim().toLowerCase();
        let html = '', last = null;
        for (const f of cand.filter((x) => !q || hay(x).includes(q))) {
          if (f.site !== last) { last = f.site; html += `<div class="grp-h">${esc(m.SITE[f.site]?.name || f.park)}</div>`; }
          // On a division list, the field's sizes too (the division's own distances in bold), so the fit shows first.
          html += `<button class="pick" data-pick="${esc(f.id)}"><span class="body"><span class="nm">${esc(FV.fieldName(f))}</span>
            ${op.kind === 'div' ? `<span class="fx">${FV.factsLine(f, op.d) || 'Sizes not on file'}</span>` : ''}
            <span class="v${op.unk(f) ? ' unk' : ''}">${esc(op.now(f))}</span></span><span class="plus">${icon('plus')}</span></button>`;
        }
        box.innerHTML = html || (cand.length ? `<p class="empty">No field matches "${esc(st.q.trim())}"</p>` : '');
      };
      if (input) {
        input.value = st.q;
        input.addEventListener('input', () => { st.q = input.value; list(); box.scrollTop = 0; });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') box.querySelector('[data-pick]')?.click(); });
        if (fine() && !st.top) setTimeout(() => input.focus(), 60);
      }
      list();
      // Back from the confirm: the list is where it was.
      if (st.top) { box.scrollTop = st.top; st.top = 0; }
    };
    const confirmStep = () => {
      const f = st.f;
      let head, btn, was, will, seg = '', text;
      if (op.kind === 'fact' && op.e === 'lights') {
        // "Bill Heath Field has lights?" reads better than a change to yes or no.
        const lit = op.v === 'yes';
        was = FV.rowWords('lights', f); will = FV.rowWords('lights', FV.changed(f, op.add));
        head = `${FV.fieldName(f)} ${lit ? 'has lights?' : 'has no lights?'}`;
        btn = lit ? 'Yes, it has lights' : 'Yes, no lights';
        text = `${FV.fieldName(f)} ${lit ? 'has lights' : 'has no lights'}`;
      } else if (op.kind === 'fact') {
        was = FV.bare(op.e, f); will = FV.bare(op.e, FV.changed(f, op.add));
        head = op.multi ? `Add ${op.word} to ${FV.fieldName(f)}?` : `Change ${FV.fieldName(f)} to ${op.word}?`;
        btn = op.multi ? `Add ${op.word}` : `Change to ${op.word}`;
        text = `${FV.fieldName(f)} ${op.multi || was === 'not known' ? `added to ${op.g.title.charAt(0).toLowerCase()}${op.g.title.slice(1)}` : `moved to ${op.word}`}`;
      } else {
        const three = [['p', 'Practice'], ['g', 'Games'], ['both', 'Both']], r = FV.recOf(f, op.d);
        was = FV.divWords(f, op.d); will = FV.CHW[st.ch];
        head = `Add ${FV.fieldName(f)} to ${FV.dname(op.d)}?`;
        btn = 'Add';
        text = `${FV.fieldName(f)} added to ${FV.dname(op.d)}, ${will}`;
        seg = `<div class="seg4 three">${three.map(([v, w]) => `<button type="button" class="${st.ch === v ? 'on' : ''}${r === v ? ' isrec' : ''}" aria-pressed="${st.ch === v}" data-ch="${v}">${w}</button>`).join('')}</div>
          ${r && r !== 'no' ? `<div class="recrow three" aria-hidden="true">${three.map(([v]) => `<span>${r === v ? 'Recommended' : ''}</span>`).join('')}</div>` : ''}`;
      }
      const note = op.kind === 'div' ? FV.fitNote(f, op.d, st.ch) : '';
      el.innerHTML = `<button class="back sback" data-sback="1">${icon('back')}All fields</button><h2>${esc(head)}</h2>${seg}
        <div class="chg"><span class="k">${esc(op.label)}</span><span class="t">${esc(FV.cap(was))} becomes <b>${esc(will)}</b></span></div>
        ${note ? `<p class="fitnote">${esc(note)}</p>` : ''}<p class="err hide"></p>
        <div class="btns"><button class="btn ghost" data-sback="1">Back</button><button class="btn" data-do="1">${esc(btn)}</button></div>`;
      st.text = text;
    };
    draw();
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-close],[data-pick],[data-sback],[data-ch],[data-do]');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.close) return closeSheet();
      if (b.dataset.pick) { st.top = el.querySelector('.picks')?.scrollTop || 0; st.f = m.FBY[b.dataset.pick]; st.ch = op.dflt; return draw(); }
      if (b.dataset.sback) { st.f = null; return draw(); }
      if (b.dataset.ch) { st.ch = b.dataset.ch; return draw(); }
      if (b.dataset.do) {
        b.disabled = true;
        await tryIt(el, () => (op.kind === 'fact' ? saveFact(ctx, st.f, op.add, { text: st.text, fresh: true })
          : saveFit(ctx, st.f, op.d, st.ch, { text: st.text, fresh: true })));
        if (el.isConnected) b.disabled = false;
      }
    });
  });
}

// "Not this": take one value off (one confirm), or ask which value is right.
export function notThis(ctx, m, op, f) {
  const fn = op.kind === 'fact' ? op.off(f) : null;
  if (fn) {
    const was = FV.bare(op.e, f), will = FV.bare(op.e, FV.changed(f, fn));
    return sheet((el, close) => {
      el.innerHTML = `<h2>${esc(`Take ${op.word} off ${FV.fieldName(f)}?`)}</h2>
        <div class="chg"><span class="k">${esc(op.label)}</span><span class="t">${esc(FV.cap(was))} becomes <b>${esc(will)}</b></span></div><p class="err hide"></p>
        <div class="btns"><button class="btn ghost" data-close="1">Cancel</button><button class="btn" data-do="1">${esc(`Take off ${op.word}`)}</button></div>`;
      el.querySelector('[data-close]').onclick = close;
      el.querySelector('[data-do]').onclick = (e) => tryIt(el, () => saveFact(ctx, f, fn, { text: `${FV.cap(op.word)} taken off ${FV.fieldName(f)}` }));
    });
  }
  if (op.kind === 'fact') {
    return askWhich(f, op.label, FV.bare(op.e, f), op.answers, (a, el) => tryIt(el, () => saveFact(ctx, f, a[2], {
      text: () => { const now = seen.model?.FBY[f.id] || FV.changed(f, a[2]); return `${FV.fieldName(f)}: ${FV.bare(op.e, now) === 'not known' ? `${op.label.toLowerCase()} not known` : FV.rowWords(op.e, now)}`; },
    })));
  }
  if (op.v === 'practice') return tryIt(null, () => saveFit(ctx, f, op.d, 'no', { text: `${FV.fieldName(f)} taken off ${FV.dname(op.d)}` }));
  return divAsk(ctx, f, op.d, op.answers);
}
// Not this on a Games row: a field too small for games may still work for practice, so it asks.
export function divAsk(ctx, f, d, opts) {
  return askWhich(f, FV.dname(d), FV.divWords(f, d), opts, (a, el) => tryIt(el, () => saveFit(ctx, f, d, a[0],
    { text: a[0] === 'no' ? `${FV.fieldName(f)} taken off ${FV.dname(d)}` : `${FV.fieldName(f)}: ${FV.dname(d)}, ${FV.CHW[a[0]]}` })));
}
function askWhich(f, label, now, opts, pick) {
  return sheet((el, close) => {
    el.innerHTML = `<h2>${esc(FV.fieldName(f))}</h2><p class="sub">${esc(`${label} now: ${now}. Which is right?`)}</p>
      <div class="seg opts">${opts.map((a, i) => `<button type="button" data-ans="${i}">${esc(a[1])}</button>`).join('')}</div><p class="err hide"></p>
      <div class="btns"><button class="btn ghost" data-close="1">Cancel</button></div>`;
    el.querySelector('[data-close]').onclick = close;
    el.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); pick(opts[+b.dataset.ans], el); }));
  });
}
