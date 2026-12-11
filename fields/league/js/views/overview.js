// Overview: the league's fields in five seconds. The season and its first and last day, fields and sites in use;
// "Closed now" and "Open problems" only when there are any (the board keeps those current); a picture of the
// fields that does not go stale; the sites; To do; and one quiet Season setup row for the paperwork.
import { esc, icon, plural, dayWords, agoWords } from '../ui.js';
import { aerialThumb } from '../aerial.js';

export const closedWords = (k) => (k.to_day ? `Through ${dayWords(k.to_day)}` : 'Until reopened');

// A problem in the reporter's words first ('Allan Yorke 3: Backstop net torn'), then its kind and when it came in.
const KIND = { safety: 'Safety', cannot_play: "Can't play", equipment: 'Equipment', supplies: 'Supplies' };
export const problemTitle = (p) => (p.details ? `${p.where}: ${p.details}` : p.subject);
export const problemMeta = (p, today) => [KIND[p.kind], `reported ${agoWords(p.since, today)}`, p.with_owner ? 'with the owner' : '']
  .filter(Boolean).join(' · ');
export const problemRow = (p, today) => `<button class="line amber" data-go="${p.field ? `#/field/${esc(p.field)}` : `#/site/${esc(p.site)}`}">
  <span class="ic">${icon('watch')}</span><span class="tx"><b>${esc(problemTitle(p))}</b>
  <span class="m">${esc(problemMeta(p, today))}</span></span>
  <span class="go">${icon('go')}</span></button>`;

// Next, this or last season, worked out from today and the season's own first and last day.
const seasonWord = (s, today) => (today < s.first_day ? 'Next season' : today > s.last_day ? 'Last season' : 'This season');

function picture(pic) {
  const bases = pic.bases.map((b) => `<button class="stat" data-go="#/fields?f=${esc(b.feet)}"><b>${esc(b.feet)} ft</b><span>${esc(plural(b.fields, 'field', 'fields'))}</span></button>`).join('');
  const multi = Number(pic.multi_bases) ? `<p class="sub multi">${esc(plural(pic.multi_bases, 'field fits', 'fields fit'))} more than one size</p>` : '';
  const rows = [
    ['Pitching rubber', pic.rubber ? `${plural(pic.rubber, 'field', 'fields')}: ${pic.rubber_feet.join(', ')} ft` : '', null],
    ['Nail down rubber', pic.nail_down ? plural(pic.nail_down, 'field', 'fields') : '', null],
    ['No base pegs', pic.no_pegs ? plural(pic.no_pegs, 'field', 'fields') : '', null],
    ['Lights', pic.lights ? plural(pic.lights, 'field', 'fields') : 'None on file', pic.lights ? '#/fields?f=lights' : null],
    ['Turf', pic.turf ? plural(pic.turf, 'field', 'fields') : '', null],
    ['Games and practice', plural(pic.games, 'field', 'fields'), null],
    ['Practice only', plural(pic.practice, 'field', 'fields'), pic.practice ? '#/fields?f=practice' : null],
  ].filter(([, v]) => v);
  return `<section class="card picture" aria-label="The league's fields">
    <h3>Base paths</h3>
    <div class="stats">${bases || '<span class="sub">Not on file yet.</span>'}</div>${multi}
    <dl class="kv tight">${rows.map(([k, v, to]) => `<dt>${esc(k)}</dt><dd>${to ? `<button class="inlink" data-go="${esc(to)}">${esc(v)}</button>` : esc(v)}</dd>`).join('')}</dl>
  </section>`;
}

// What To do holds, in the same words on Overview and on To do: every blank fact counted once.
export const todoWords = (c) => (Number(c.items) ? `${plural(Number(c.items), 'fact', 'facts')} to fill in` : 'Every field is filled in');

export async function renderOverview(page, _p, ctx) {
  const d = await ctx.read('league_overview');
  const s = d.season;
  const todo = d.todo || { items: 0 };
  page.innerHTML = `
    <section class="hero calm" aria-label="Season">
      <div class="k">${s ? seasonWord(s, d.today) : 'Season'}</div>
      <h1>${esc(s ? s.name : 'No season yet')}</h1>
      ${s ? `<p class="days">${esc(dayWords(s.first_day))} to ${esc(dayWords(s.last_day))}</p>` : ''}
      <p class="inuse"><b>${esc(plural(d.fields, 'field', 'fields'))}</b> in use at <b>${esc(plural(d.sites, 'site', 'sites'))}</b></p>
    </section>
    ${d.closed.length ? `<h2 class="sec">Closed now<span class="n">${d.closed.length}</span></h2>
      <div class="group">${d.closed.map((k) => `<button class="line red" data-go="#/field/${esc(k.field)}">
        <span class="ic">${icon('alert')}</span><span class="tx"><b>${esc(k.name)}</b>
        <span class="m">${esc(k.reason)} · ${esc(closedWords(k))}</span></span><span class="go">${icon('go')}</span></button>`).join('')}</div>` : ''}
    ${d.problems.length ? `<h2 class="sec">Open problems<span class="n">${d.problems.length}</span></h2>
      <div class="group">${d.problems.map((p) => problemRow(p, d.today)).join('')}</div>` : ''}
    <div class="cols"><div>
      <h2 class="sec">The fields</h2>
      ${picture(d.picture)}
      <button class="card rowcard todo" data-go="#/todo">
        <span class="ic">${icon('todo')}</span>
        <span class="body"><span class="t">To do</span><span class="m">${esc(todoWords(todo))}</span></span>
        <span class="go">${icon('go')}</span></button>
    </div><div>
      <h2 class="sec">Sites<span class="n">${d.site_rows.length}</span></h2>
      <div class="group sites">${d.site_rows.map((r) => `<button class="srow" data-go="#/site/${esc(r.id)}">
        ${aerialThumb(r.key)}<span class="body"><span class="t">${esc(r.name)}</span><span class="m">${esc(r.owner.name)} · ${esc(plural(r.fields, 'field', 'fields'))}</span></span>
        <span class="go">${icon('go')}</span></button>`).join('') || '<p class="sub pad">No sites in use yet.</p>'}</div>
    </div></div>
    <button class="quiet" id="setup" data-go="#/setup">
      <span class="ic">${icon('paper')}</span>
      <span class="body"><span class="t">Season setup</span><span class="m">Requests and insurance</span></span>
      <span class="go">${icon('go')}</span></button>`;
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
