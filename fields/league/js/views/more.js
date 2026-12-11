// More: who is signed in, the look (as the phone is set, light or dark), the league's insurance (one line per
// policy year: its period), Season setup, Sign out, Sign out everywhere.
import { call } from '../api.js';
import { esc, icon, toast, errWords, dateWords } from '../ui.js';
import { PAGE_VERSION } from '../config.js';
import { applyTheme, signOut } from '../app.js';

const ROLE = { scheduler: 'Scheduler', fields_crew: 'Fields crew', viewer: 'Board viewer', umpire_lead: 'Umpire lead' };
const EDITS = { all: 'You can change everything here.', fields: 'You can change fields, sites, gear and owner contacts.', none: 'You can read everything here.' };

export async function renderMore(page, _p, ctx) {
  const me = ctx.me;
  const lp = await ctx.read('league_policies');
  const look = localStorage.getItem('fs.theme') || 'auto';
  page.innerHTML = `
    <div class="hello"><h1 class="big">More</h1></div>
    <section class="card lift">
      <h3>${esc(me.name)}</h3>
      <div class="meta">${esc(me.email || '')}</div>
      <div class="meta">${esc((me.roles || []).map((r) => ROLE[r] || r).join(', '))}</div>
      <p class="note" id="edits">${esc(EDITS[me.edits] || EDITS.none)}</p>
    </section>
    <h2 class="sec">Look</h2>
    <div class="card"><div class="seg" id="look">
      ${[['auto', 'As the phone is set'], ['light', 'Light'], ['dark', 'Dark']].map(([k, w]) => `<button type="button" data-v="${k}" class="${k === look ? 'on' : ''}">${w}</button>`).join('')}
    </div></div>
    <h2 class="sec">League insurance</h2>
    <div class="card" id="policies">${lp.policies.length ? `<dl class="kv">${lp.policies.map((p) => `<dt>${esc(p.year)} policy</dt>
      <dd>${esc(dateWords(p.covers_from))} to ${esc(dateWords(p.covers_to))}</dd>`).join('')}</dl>` : '<p class="sub">No policy on file.</p>'}</div>
    <button class="quiet" id="setup" data-go="#/setup">
      <span class="ic">${icon('paper')}</span>
      <span class="body"><span class="t">Season setup</span><span class="m">Requests and insurance</span></span>
      <span class="go">${icon('go')}</span></button>
    <h2 class="sec">Sign out</h2>
    <div class="card">
      <div class="btns"><button class="btn ghost" id="out">Sign out</button><button class="btn ghost" id="all">Sign out everywhere</button></div>
      <p class="sub">"Sign out everywhere" ends every phone and computer signed in as you.</p>
    </div>
    <p class="sub">Fields, the field scheduler of BLS Little League. Page ${esc(PAGE_VERSION)}.</p>`;
  page.querySelector('#setup').addEventListener('click', () => ctx.go('#/setup'));
  page.querySelector('#look').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    localStorage.setItem('fs.theme', b.dataset.v);
    page.querySelectorAll('#look button').forEach((x) => x.classList.toggle('on', x === b));
    applyTheme();
  });
  page.querySelector('#out').addEventListener('click', async () => {
    await call('sign_out').catch(() => {});
    signOut();
  });
  page.querySelector('#all').addEventListener('click', async () => {
    try {
      const r = (await call('sign_out_everywhere')).data;
      toast(`Signed out on ${r.sessions} ${r.sessions === 1 ? 'device' : 'devices'}`);
      signOut();
    } catch (x) { toast(errWords(x)); }
  });
}
