// Overview: the league's fields in five seconds. The season and its first and last day, fields and sites in use;
// "Closed now" and "Open problems" only when there are any (the board keeps those current); a picture of the
// fields that does not go stale; the sites; To do; and one quiet Season setup row for the paperwork.
import { esc, icon, plural, dayWords } from '../ui.js';

const art = `<svg class="field-art" viewBox="0 0 520 240" aria-hidden="true">
  <path d="M260 20 480 240H40z" fill="#f6efe0"/><path d="M260 90 330 160 260 230 190 160z" fill="#cd163f"/></svg>`;

export const closedWords = (k) => (k.to_day ? `Through ${dayWords(k.to_day)}` : 'Until the fields crew reopens it');

export const problemRow = (p) => `<button class="line amber" data-go="${p.field ? `#/field/${esc(p.field)}` : `#/site/${esc(p.site)}`}">
  <span class="ic">${icon('watch')}</span><span class="tx"><b>${esc(p.subject)}</b>
  <span class="m">Report ${esc(p.ref)} · since ${esc(dayWords(p.since))}${p.with_owner ? ' · with the owner' : ''}</span></span>
  <span class="go">${icon('go')}</span></button>`;

function picture(pic) {
  const bases = pic.bases.map((b) => `<button class="stat" data-go="#/fields?f=${esc(b.feet)}"><b>${esc(b.feet)} ft</b><span>${esc(plural(b.fields, 'field', 'fields'))}</span></button>`).join('');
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
    <div class="stats">${bases || '<span class="sub">Not on file yet.</span>'}</div>
    <dl class="kv tight">${rows.map(([k, v, to]) => `<dt>${esc(k)}</dt><dd>${to ? `<button class="inlink" data-go="${esc(to)}">${esc(v)}</button>` : esc(v)}</dd>`).join('')}</dl>
  </section>`;
}

export async function renderOverview(page, _p, ctx) {
  const d = await ctx.read('league_overview');
  const s = d.season;
  const todo = d.todo || { fields: 0 };
  page.innerHTML = `
    <section class="hero calm" aria-label="Season">
      ${art}
      <div class="k">${s ? (s.status === 'setup' ? 'Next season' : 'This season') : 'Season'}</div>
      <h1>${esc(s ? s.name : 'No season yet')}</h1>
      ${s ? `<p class="days">${esc(dayWords(s.first_day))} to ${esc(dayWords(s.last_day))}</p>` : ''}
      <p class="inuse"><b>${esc(plural(d.fields, 'field', 'fields'))}</b> in use at <b>${esc(plural(d.sites, 'site', 'sites'))}</b></p>
    </section>
    ${d.closed.length ? `<h2 class="sec">Closed now<span class="n">${d.closed.length}</span></h2>
      <div class="group">${d.closed.map((k) => `<button class="line red" data-go="#/field/${esc(k.field)}">
        <span class="ic">${icon('alert')}</span><span class="tx"><b>${esc(k.name)}</b>
        <span class="m">${esc(k.reason)} · ${esc(closedWords(k))}</span></span><span class="go">${icon('go')}</span></button>`).join('')}</div>` : ''}
    ${d.problems.length ? `<h2 class="sec">Open problems<span class="n">${d.problems.length}</span></h2>
      <div class="group">${d.problems.map(problemRow).join('')}</div>` : ''}
    <div class="cols"><div>
      <h2 class="sec">The fields</h2>
      ${picture(d.picture)}
      <button class="card rowcard todo" data-go="#/todo">
        <span class="ic">${icon('todo')}</span>
        <span class="body"><span class="t">To do</span><span class="m">${todo.fields ? `${esc(plural(todo.fields, 'field needs', 'fields need'))} information` : 'Every field is filled in'}</span></span>
        <span class="go">${icon('go')}</span></button>
    </div><div>
      <h2 class="sec">Sites<span class="n">${d.site_rows.length}</span></h2>
      <div class="group">${d.site_rows.map((r) => `<button class="srow" data-go="#/site/${esc(r.id)}">
        <span class="body"><span class="t">${esc(r.name)}</span><span class="m">${esc(r.owner.name)} · ${esc(plural(r.fields, 'field', 'fields'))}</span></span>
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
