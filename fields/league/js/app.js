// The board side of the field scheduler: sign in, then Status, Fields, Owners, Needs and More.
// Pages draw only the buttons each read allows; the database decides who may change what.
import { call, session, onSignedOut } from './api.js';
import { LOGO } from './config.js';
import { esc, icon, toast, errWords, timeWords, closeSheet } from './ui.js';
import { renderSignIn } from './views/signin.js';
import { renderStatus } from './views/status.js';
import { renderFields } from './views/fields.js';
import { renderField } from './views/field.js';
import { renderSite } from './views/site.js';
import { renderOwners } from './views/owners.js';
import { renderNeeds } from './views/needs.js';
import { renderMore } from './views/more.js';

const app = document.getElementById('app');
const TABS = [['status', 'Status'], ['fields', 'Fields'], ['owners', 'Owners'], ['needs', 'Needs'], ['more', 'More']];
const VIEWS = { status: renderStatus, fields: renderFields, field: renderField, site: renderSite, owners: renderOwners, needs: renderNeeds, more: renderMore };
const TAB_OF = { field: 'fields', site: 'fields' };

// Light, dark, or as the phone is set
export function applyTheme() {
  const t = localStorage.getItem('fs.theme') || 'auto';
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#03052a' : '#00013a');
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

let me = null;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const [view, id] = path.split('/');
  return { view: VIEWS[view] ? view : 'status', id: id || null, q: Object.fromEntries(new URLSearchParams(query)) };
}

export function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function shell() {
  app.innerHTML = `
    <header class="top"><div class="bar">
      <div class="mark"><img src="${LOGO}" alt="" /></div>
      <div class="who"><div class="league">BLS Little League</div><div class="tool">Field scheduler</div></div>
      <div class="asof hide" id="asof"></div>
    </div><div class="chalk"></div></header>
    <main id="main"></main>
    <nav class="tabs" aria-label="Fields">${TABS.filter(([k]) => (me.tabs || []).includes(k)).map(([k, label]) =>
      `<button data-tab="${k}" aria-label="${label}">${icon(k)}<span>${label}</span></button>`).join('')}</nav>`;
  app.querySelector('nav.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) go('#/' + b.dataset.tab);
  });
}

// What every view gets: the signed-in person, a call that shows "As of" on a weak signal, navigation, refresh.
function ctx(main) {
  const c = {
    me,
    main,
    go,
    refresh: () => route(true),
    async read(name, args) {
      const r = await call(name, args);
      const asof = document.getElementById('asof');
      if (asof) {
        asof.classList.toggle('hide', !r.stale);
        asof.textContent = r.stale ? `As of ${timeWords(r.at)}` : '';
      }
      return r.data;
    },
    async write(name, args, done = 'Saved') {
      const r = await call(name, args, { write: true });
      if (done) toast(done);
      return r.data;
    },
  };
  return c;
}

let routing = 0;
async function route(keepScroll = false) {
  if (!session.token) return renderSignIn(app, signedIn);
  if (!me) return boot();
  closeSheet();
  const { view, id, q } = parseHash();
  const tab = TAB_OF[view] || view;
  if (!(me.tabs || []).includes(tab)) return go('#/' + (me.tabs[0] || 'more'));
  app.querySelectorAll('nav.tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const main = document.getElementById('main');
  const y = window.scrollY;
  const n = ++routing;
  if (!keepScroll) main.innerHTML = '<div class="loading">Loading</div>';
  try {
    const page = document.createElement('div');
    page.className = 'page';
    await VIEWS[view](page, { id, q }, ctx(main));
    if (n !== routing) return;
    main.replaceChildren(page);
    window.scrollTo(0, keepScroll ? y : 0);
  } catch (e) {
    if (n !== routing) return;
    if (e.message === 'sign_in') return;
    main.innerHTML = `<div class="card lift"><h3>That did not load</h3><p class="sub">${esc(errWords(e))}</p>
      <div class="btns"><button class="btn" id="again">Try again</button></div></div>`;
    main.querySelector('#again').addEventListener('click', () => route());
  }
}

async function boot() {
  try {
    me = (await call('me')).data;
  } catch (e) {
    if (!session.token) return renderSignIn(app, signedIn);
    app.innerHTML = `<div class="signin"><div class="panel"><h2>That did not load</h2><p class="sub">${esc(errWords(e))}</p>
      <button class="btn wide" id="again">Try again</button></div></div>`;
    app.querySelector('#again').addEventListener('click', boot);
    return;
  }
  if (!me || !me.board) {
    app.innerHTML = `<div class="signin"><div class="hero2"><h1>Signed in</h1><div class="tool">Field scheduler</div></div>
      <div class="panel"><h2>Nothing here for you yet</h2><p class="sub">This part of the field scheduler is for the league board and the fields crew.</p>
      <button class="btn wide ghost" id="out">Sign out</button></div></div>`;
    app.querySelector('#out').addEventListener('click', async () => { await call('sign_out').catch(() => {}); session.clear(); me = null; route(); });
    return;
  }
  shell();
  route();
}

function signedIn() {
  me = null;
  if (!location.hash) history.replaceState(null, '', '#/status');
  boot();
}

onSignedOut(() => { me = null; renderSignIn(app, signedIn); });
export function signOut() { me = null; session.clear(); renderSignIn(app, signedIn); }

window.addEventListener('hashchange', () => route());
route();
