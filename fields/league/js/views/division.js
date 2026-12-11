// A division's page, the grid of every division by every field, and a field's Divisions (approved design, Dec 11).
// Divisions come from field sizes on every read (the database works them out; nothing is stored or confirmed). People
// change only what is wrong: Not this, Add a field, Put back on a division's page; Change on a field's page (No,
// Practice, Games or Both per division, the recommended answer labelled, Back to recommended). A person's choice is
// saved with who and when and stays through size changes. A field with no base pegs, or a nail down rubber and no
// distance, is its own category: its divisions (or its games) are set by hand.
import { esc, icon, sheet, dropUndo, toast, errWords, share } from '../ui.js';
import * as FV from '../fieldviews.js';
import { addSheet, notThis, saveFit, seen } from './thefields.js';

const { plural } = FV;
const whoTag = (x) => (x ? `<span class="st navy"><i></i>${esc(FV.byWho(x))}</span>` : '');
const sizesRow = (n) => (n ? `<button class="unkrow" data-go="#/list/divisions/sizes"><span class="mk"></span><span class="body"><span class="t">Sizes needed</span>
  <span class="m">${plural(n, 'field')} to fill in</span></span><span class="go">${icon('go')}</span></button>` : '');

// ---------- a division's page ----------

export async function renderDivision(page, { id }, ctx) {
  const m = FV.model(await ctx.read('field_views'));
  seen.model = m;
  const d = m.DBY[id];
  if (!d) throw new Error('not_found');
  const can = m.canChange;
  const c = FV.divCounts(m.fields, d);
  const pick = (test) => FV.sorted(m, m.fields.filter((f) => test(f, d)));
  const games = pick(FV.onGames), prac = pick(FV.onPracticeOnly), off = pick(FV.takenOff);
  // One row: the field, its sizes (the division's own distances in bold), a mark if a person changed it, Not this.
  // Taken off: Put back (back to what the sizes say); on a field with no base pegs nothing is recommended, so Clear.
  const row = (f, v) => `<div class="lrow"><button class="frow" data-go="#/field/${esc(f.id)}"><span class="body"><span class="nm">${esc(FV.fieldName(f))}</span>
      <span class="facts">${FV.factsLine(f, d) || 'Sizes not on file'}</span>${whoTag(FV.mine(f, d))}</span></button>
      ${!can ? '' : v === 'off' ? `<button class="notthis" data-act="put-back" data-f="${esc(f.id)}">${icon('back')}${FV.noPegs(f) ? 'Clear' : 'Put back'}</button>`
        : `<button class="notthis" data-act="not-this" data-v="${v}" data-f="${esc(f.id)}">${icon('x')}Not this</button>`}</div>`;
  const block = (title, list, v, empty) => `<h2 class="sec">${title}<span class="n">${list.length}</span></h2>
    ${v === 'off' || !can ? '' : `<div class="addbar"><button class="btn small addf" data-act="add-to" data-v="${v}">${icon('plus')}Add a field</button></div>`}
    <div class="group">${list.map((f) => row(f, v)).join('') || `<p class="empty">${empty}</p>`}</div>`;
  // No games field yet, or no field lists the division's own size (softball Juniors, 43 ft): one tap to that size's
  // list, where a board member can add the field they know.
  const fk = d.rubber_feet ? 'rubber' : 'bases', ft = d.rubber_feet || d.base_feet;
  const have = FV.count(m.fields, FV.VIEWS[fk].groups(m.fields).find((x) => x.val === String(ft)) || { test: () => false });
  const link = !games.length || !have ? `<button class="linkrow" data-go="#/list/${fk}/${ft}"><span>${icon(fk === 'rubber' ? 'rubber' : 'fields')}</span><span class="body">
      ${d.rubber_feet ? `Fields with a ${esc(FV.rubberWords(d))} rubber` : `Fields with ${ft} ft base paths`}<span class="m">${have ? plural(have, 'field') : 'None yet. Add a field'}</span></span>
      <span class="go">${icon('go')}</span></button>` : '';
  page.innerHTML = `<button class="back" data-back="#/overview?open=divisions">${icon('back')}Back</button>
    <section class="hero" aria-label="Division"><div class="k">${esc(FV.SPORT[d.sport])}</div><button class="share" data-act="share">${icon('share')}Share</button>
      <h1>${esc(d.name)}${d.also ? `<span class="also">${esc(d.also)}</span>` : ''}</h1>
      <div class="sizes">${FV.sizeWords(d).map((w) => `<span>${esc(w)}</span>`).join('')}</div>
      <p class="fitby">Plays on <b>${c.games + c.pracOnly}</b> ${c.games + c.pracOnly === 1 ? 'field' : 'fields'}, games on <b>${c.games}</b></p>
      <p class="pl">Recommended from field sizes${c.changed ? ` · ${plural(c.changed, 'field')} changed` : ''}</p></section>
    <div class="cols divlists"><div>${block('Games here', games, 'games', 'No games fields yet')}${link}</div>
      <div>${block('Practice only here', prac, 'practice', 'No practice only fields')}${off.length ? block('Taken off', off, 'off') : ''}</div></div>
    ${sizesRow(m.fields.filter(FV.needSizes).length)}`;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-back],[data-act]');
    if (!t) return;
    if (t.dataset.back) return ctx.back(t.dataset.back);
    if (t.dataset.go) return ctx.go(t.dataset.go);
    const a = t.dataset.act, f = m.FBY[t.dataset.f];
    if (a === 'share') return share();
    if (a === 'add-to') return addSheet(ctx, m, FV.opFor(m, `div-${d.id}`, t.dataset.v));
    if (a === 'not-this') return notThis(ctx, m, FV.opFor(m, `div-${d.id}`, t.dataset.v), f);
    if (a === 'put-back') {
      const text = FV.noPegs(f) ? `${FV.fieldName(f)}: ${FV.dname(d)} cleared` : `${FV.fieldName(f)} back to recommended for ${FV.dname(d)}`;
      return saveFit(ctx, f, d, 'rec', { text }).catch((x) => toast(errWords(x)));
    }
  });
}

// ---------- see all: every division on every field, read only ----------

const WORD = { both: 'Both', p: 'Practice', g: 'Games', no: 'No' };
export async function renderGrid(page, { q }, ctx) {
  const m = FV.model(await ctx.read('field_views'));
  seen.model = m;
  const sport = FV.SPORT[q.sport] ? q.sport : 'baseball';
  const ds = m.divisions.filter((d) => d.sport === sport);
  const head = `<tr><th class="fc">Field</th>${ds.map((d) => `<th><button class="dh" data-go="#/division/${esc(d.id)}"><b>${esc(d.name)}</b>
    <span>${esc(d.rubber_feet ? `${d.base_feet} / ${d.rubber_feet}` : `${d.base_feet} ft`)}</span></button></th>`).join('')}</tr>`;
  let body = '', last = null;
  for (const f of FV.sorted(m, m.fields)) {
    if (f.site !== last) { last = f.site; body += `<tr class="site"><th colspan="${ds.length + 1}" scope="rowgroup"><span>${esc(m.SITE[f.site]?.name || f.park)}</span></th></tr>`; }
    const sz = `${f.base_feet ? (f.base_feet.length ? f.base_feet.join(', ') : 'no pegs') : '?'} / ${f.rubber_feet && f.rubber_feet.length ? f.rubber_feet.join(', ') : f.nail_down ? 'nail' : f.rubber_feet ? 'none' : '?'}`;
    body += `<tr><th class="fc" scope="row"><button class="fn" data-go="#/field/${esc(f.id)}"><b>${esc(f.name)}</b><span>${esc(sz)}</span></button></th>${ds.map((d) => {
      const v = FV.eff(f, d), x = FV.mine(f, d);
      if (v == null) return FV.needSizes(f) ? '<td><span class="gc need" aria-label="Sizes needed">?</span></td>' : '<td><span class="gc hand" aria-label="Set by hand">Hand</span></td>';
      return `<td><span class="gc ${v === 'no' ? 'n' : 'y'}${x ? ' mine' : ''}"${x ? ` title="${esc(FV.byWho(x))}"` : ''}>${WORD[v]}</span></td>`;
    }).join('')}</tr>`;
  }
  page.innerHTML = `<button class="back" data-back="#/overview?open=divisions">${icon('back')}Back</button>
    <div class="lhead"><div class="hello"><h1 class="big">Every division</h1><p class="sub">${m.fields.length} fields, ${esc(plural(ds.length, 'division'))}</p></div>
      <button class="share" data-act="share">${icon('share')}Share</button></div>
    <div class="chips" role="tablist">${FV.SPORTS.map(([k, w]) => `<button class="chip${k === sport ? ' on' : ''}" role="tab" aria-selected="${k === sport}" data-swap="#/grid?sport=${k}">${w}</button>`).join('')}</div>
    <div class="legend"><span><i class="gc y">Both</i>Recommended</span><span><i class="gc y mine">Both</i>Changed</span><span><i class="gc need">?</i>Sizes needed</span><span><i class="gc hand">Hand</i>Set by hand</span></div>
    <div class="gridwrap"><table class="dg"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  page.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-back],[data-swap],[data-act]');
    if (!t) return;
    if (t.dataset.back) return ctx.back(t.dataset.back);
    if (t.dataset.swap) return ctx.swap(t.dataset.swap);
    if (t.dataset.go) return ctx.go(t.dataset.go);
    if (t.dataset.act === 'share') share();
  });
  // The grid scrolls inside itself, down to just above the tab bar.
  requestAnimationFrame(() => {
    const g = page.querySelector('.gridwrap');
    if (g && g.isConnected) g.style.maxHeight = `${Math.max(260, window.innerHeight - g.getBoundingClientRect().top - 104)}px`;
  });
}

// ---------- a field's Divisions ----------

// The divisions that play here, Games and Practice only, as short chips; who changed what; one Change.
export function divisionsCard(f, fd) {
  const divs = fd.divisions;
  const chips = (ds) => (!ds.length ? '<span class="nolist">None</span>' : FV.SPORTS.map(([sp, w]) => {
    const xs = ds.filter((d) => d.sport === sp);
    if (!xs.length) return '';
    // Challenger is its own sport and its chip says so: it stands on a row of its own, set apart, never under Softball.
    return `<div class="sp${sp === 'challenger' ? ' solo' : ''}">${sp === 'challenger' ? '' : `<em>${w}</em>`}${xs.map((d) => {
      const x = FV.mine(f, d);
      return `<span class="pill ${x ? 'mine' : 'rec'}"${x ? ` title="${esc(FV.byWho(x))}"` : ''}>${esc(d.name)}</span>`;
    }).join('')}</div>`;
  }).join(''));
  if (!divs.length) return '<section class="card divcard"><p class="recnote">No divisions on file for this season yet.</p></section>';
  const games = divs.filter((d) => FV.onGames(f, d)), prac = divs.filter((d) => FV.onPracticeOnly(f, d)), off = divs.filter((d) => FV.takenOff(f, d));
  const ch = FV.changedOn(f, divs);
  const who = [...new Set(ch.map((d) => FV.mine(f, d).by || 'someone'))];
  const mineNote = ch.length ? `<span class="minew"><i></i>${esc(plural(ch.length, 'change'))} by ${esc(who.join(' and '))}</span>` : '';
  const can = !!fd.can_change;
  const need = FV.needSizes(f);
  let head;
  if (need) {
    head = `<div class="warn amber">${can ? `Add the base path size to see divisions<button class="addlink" data-fact="base">${icon('plus')}Add</button>` : 'Base path size not on file yet'}</div>`;
  } else if (FV.noPegs(f)) {
    head = `<p class="recnote">No base pegs: divisions set by hand${mineNote}</p>`;
  } else {
    head = `<p class="recnote">Recommended from field sizes${mineNote}</p>${FV.nailHand(f) ? '<p class="handnote">Nail down rubber: games set by hand</p>' : ''}`;
  }
  const inner = !need || games.length || prac.length || off.length ? `<dl class="dline"><dt>Games</dt><dd>${chips(games)}</dd><dt>Practice only</dt><dd>${chips(prac)}</dd>
    ${off.length ? `<dt>Taken off</dt><dd><span class="nolist">${esc(off.map(FV.dname).join(', '))}</span></dd>` : ''}</dl>` : '';
  return `<section class="card divcard" id="divcard">${head}${inner}
    ${can ? '<div class="btns"><button class="btn small" data-act="field-divs">Change</button></div>' : ''}</section>`;
}

// Each division with No, Practice, Games or Both. The recommended answer has a small label under it; a person's choice
// shows who, with Back to recommended (Clear where nothing is recommended: no base pegs). A tap saves at once (and
// takes away an Undo still showing: it can never reach past this change); the page under the sheet follows. Under the
// list, one button for the whole field: All back to recommended (Clear all on a no pegs field); Done stays in view.
const DIVANS = [['no', 'No'], ['p', 'Practice'], ['g', 'Games'], ['both', 'Both']];
export function openFieldDivisions(ctx, facts, fd0) {
  let fd = fd0, f = FV.fieldOf(fd, facts), busy = false;
  sheet((el, close) => {
    const draw = () => {
      const divs = fd.divisions, ch = FV.changedOn(f, divs);
      const top = FV.needSizes(f) ? `<div class="warn amber sizehint">Add the base path size to see divisions</div>`
        : FV.noPegs(f) ? '<p class="handnote">No base pegs: divisions set by hand</p>'
        : FV.nailHand(f) ? '<p class="handnote">Nail down rubber: games set by hand</p>' : '';
      el.innerHTML = `<div class="shead"><h2>${esc(FV.fieldName(f))}</h2><button class="linkbtn" data-close="1">Done</button></div>
        <p class="sub">${FV.factsLine(f, null, true) || 'No sizes yet'}</p>${top}<p class="err hide"></p>
        ${FV.SPORTS.map(([sp, w]) => {
          const ds = divs.filter((d) => d.sport === sp);
          if (!ds.length) return '';
          return `<div class="grp-h">${w}</div>${ds.map((d) => {
            const x = FV.mine(f, d), v = FV.eff(f, d), r = FV.recOf(f, d);
            return `<div class="drow${x ? ' changed' : ''}"><div class="dt"><b>${esc(d.name)}</b><span class="z">${esc(FV.sizeLine(d))}</span>${whoTag(x)}</div>
              <div class="seg4">${DIVANS.map(([o, word]) => `<button type="button" class="${v === o ? 'on' : ''}${r === o ? ' isrec' : ''}" aria-pressed="${v === o}"
                aria-label="${word}${r === o ? ', recommended' : ''}" data-set="${o}" data-d="${esc(d.id)}">${word}</button>`).join('')}</div>
              ${r ? `<div class="recrow" aria-hidden="true">${DIVANS.map(([o]) => `<span>${r === o ? 'Recommended' : ''}</span>`).join('')}</div>` : ''}
              ${x ? `<button class="linkbtn backrec" data-unset="${esc(d.id)}">${r ? 'Back to recommended' : 'Clear'}</button>` : ''}</div>`;
          }).join('')}`;
        }).join('')}
        ${ch.length ? `<div class="allrec"><button class="btn ghost wide" data-act="unset-field">${FV.noPegs(f) ? 'Clear all' : 'All back to recommended'}</button></div>` : ''}
        <div class="sfoot"><button class="btn" data-close="1">Done</button></div>`;
    };
    const again = async () => {
      fd = await ctx.read('field_divisions', { field: f.id });
      f = FV.fieldOf(fd, facts);
      const sh = el.parentNode, y = sh.scrollTop;
      draw();
      sh.scrollTop = y;
      await ctx.refresh({ keepSheet: true });
    };
    draw();
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-close],[data-set],[data-unset],[data-act]');
      if (!b || busy) return;
      e.stopPropagation();
      if (b.dataset.close) return close();
      const err = el.querySelector('.err');
      busy = true;
      try {
        if (b.dataset.set || b.dataset.unset) {
          const d = fd.divisions.find((x) => x.id === (b.dataset.set ? b.dataset.d : b.dataset.unset));
          const choice = b.dataset.set || 'rec';
          if (choice !== 'rec' && FV.eff(f, d) === choice) return;
          if (choice === 'rec' && !FV.mine(f, d)) return;
          await ctx.write('set_fit', { field: f.id, division: d.id, choice }, null);
          dropUndo();
          await again();
        } else if (b.dataset.act === 'unset-field') {
          // Back to recommended for the whole field: one Undo puts every choice back.
          const had = FV.changedOn(f, fd.divisions).map((d) => [d.id, FV.mine(f, d).v]);
          await ctx.write('clear_fits', { field: f.id }, null);
          await again();
          toast(FV.noPegs(f) ? `${FV.fieldName(f)}: divisions cleared` : `${FV.fieldName(f)}: all back to recommended`, { undo: async () => {
            for (const [d, v] of had) await ctx.write('set_fit', { field: f.id, division: d, choice: v }, null);
            if (el.isConnected) await again(); else await ctx.refresh();
            toast('Changed back');
          } });
        }
      } catch (x) {
        err.textContent = errWords(x); err.classList.remove('hide');
      } finally { busy = false; }
    });
  });
}

// ---------- who changed it, and when ----------

const timeOf = (ts) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = (iso, today) => {
  if (iso === today) return 'today';
  const [y, mo, d] = String(iso).split('-').map(Number);
  const t = String(today).split('-').map(Number);
  if (Date.UTC(t[0], t[1] - 1, t[2]) - Date.UTC(y, mo - 1, d) === 864e5) return 'yesterday';
  return `${M[mo - 1]} ${d}, ${y}`;
};
// "Changed today by Pat" and what changed, at the foot of the facts; a tap lists every change.
export function lastLine(fd) {
  const c = (fd.changes || [])[0];
  if (!c) return '';
  return `<button class="lastline" id="lastchg" data-act="changes"><span class="body"><span class="t">Changed ${esc(dayOf(c.on, fd.today))} by ${esc(c.by || 'the setup')}</span>
    <span class="m">${esc(FV.changeWords(c))}</span></span><span class="go">${icon('go')}</span></button>`;
}
export function openChanges(fd, title) {
  sheet((el, close) => {
    el.innerHTML = `<div class="shead"><h2>Changes</h2><button class="linkbtn" data-close="1">Done</button></div><p class="sub">${esc(title)}</p>
      <div class="chlist">${(fd.changes || []).map((c) => `<div class="listrow"><div class="body"><span class="t">${esc(FV.changeWords(c))}</span>
        <span class="m">${esc(FV.cap(dayOf(c.on, fd.today)))} at ${esc(timeOf(c.at))} by ${esc(c.by || 'the setup')}</span></div></div>`).join('')}</div>`;
    el.querySelector('[data-close]').onclick = close;
  });
}
