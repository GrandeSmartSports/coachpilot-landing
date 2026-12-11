// The board side of the field scheduler: sign in, then Overview, Fields, Owners, To do and More.
// Up front: what rarely changes and what the board keeps current itself; paperwork waits behind Season setup.
// The Overview's fields card opens into lists (#/list/<fact>/<value>), each division's page (#/division/<id>) and the
// grid of every division by every field (#/grid), each with its own link.
// Pages draw only the buttons each read allows; the database decides who may change what.
import { call, session, onSignedOut } from './api.js';
import { LOGO } from './config.js';
import { esc, icon, toast, errWords, timeWords, closeSheet, nav, sheetOnTop } from './ui.js';
import { renderSignIn } from './views/signin.js';
import { renderOverview } from './views/overview.js';
import { renderFields } from './views/fields.js';
import { renderField } from './views/field.js';
import { renderSite } from './views/site.js';
import { renderOwners, renderOwner } from './views/owners.js';
import { renderTodo } from './views/todo.js';
import { renderSetup } from './views/setup.js';
import { renderMore } from './views/more.js';
import { renderList } from './views/thefields.js';
import { renderDivision, renderGrid } from './views/division.js';

const app = document.getElementById('app');
// tab, label, and the name the server's "me" gives the same tab (its list predates this pass)
const TABS = [['overview', 'Overview', 'status'], ['fields', 'Fields', 'fields'], ['owners', 'Owners', 'owners'], ['todo', 'To do', 'needs'], ['more', 'More', 'more']];
const VIEWS = { overview: renderOverview, fields: renderFields, field: renderField, site: renderSite, owners: renderOwners, owner: renderOwner,
  todo: renderTodo, setup: renderSetup, more: renderMore, list: renderList, division: renderDivision, grid: renderGrid };
const TAB_OF = { field: 'fields', site: 'fields', owner: 'owners', setup: 'overview', list: 'overview', division: 'overview', grid: 'overview' };
const OLD = { status: 'overview', needs: 'todo' };                    // links saved before this pass still land
const mayOpen = (tab) => { const t = TABS.find(([k]) => k === tab); return !!t && (me.tabs || []).some((x) => x === t[0] || x === t[2]); };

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
  let [view, id, sub] = path.split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  view = OLD[view] || view;
  return { view: VIEWS[view] ? view : 'overview', id: id || null, sub: sub || null, q: Object.fromEntries(new URLSearchParams(query)) };
}

// A sheet's history step on top (a sheet is open) is replaced by the new page, so Back from there skips the closed
// sheet and returns to the page it was over.
export function go(hash) {
  if (location.hash === hash) route();
  else if (sheetOnTop()) location.replace(hash);
  else location.hash = hash;
}

// Back lands where the page was left: each page's scroll place is kept by its link when the page is left, and a step
// back (the page's Back or the phone's) returns to it. A step forward starts at the top. The page sets every scroll
// place itself, the browser none.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const scrollAt = {};
let shown = null;                                              // the link of the page on screen
let stepBack = false;                                          // the move now under way is a step back

function shell() {
  app.innerHTML = `
    <header class="top"><div class="bar">
      <div class="mark"><img src="${LOGO}" alt="" /></div>
      <div class="who"><div class="league">BLS Little League</div><div class="tool">Field scheduler</div></div>
      <div class="asof hide" id="asof"></div>
    </div><div class="chalk"></div></header>
    <main id="main"></main>
    <nav class="tabs" aria-label="Fields">${TABS.filter(([k]) => mayOpen(k)).map(([k, label]) =>
      `<button data-tab="${k}" aria-label="${label}">${icon(k)}<span>${label}</span></button>`).join('')}</nav>`;
  app.querySelector('nav.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) go('#/' + b.dataset.tab);
  });
  measure();
}
// The top bar's height, so an open row's heading sticks just under it.
function measure() {
  const h = document.querySelector('header.top');
  if (h) document.documentElement.style.setProperty('--toph', `${h.offsetHeight}px`);
}
window.addEventListener('resize', measure);

// What every view gets: the signed-in person, a call that shows "As of" on a weak signal, navigation, refresh.
function ctx(main) {
  const c = {
    me,
    main,
    go,
    back: (fallback) => nav.back(fallback, go),
    // keepSheet: the page under an open sheet draws again and the sheet stays (a tap that saves at once).
    refresh: ({ keepSheet = false } = {}) => route(true, keepSheet),
    // Another view of the same list (a chip): the link changes, no step is added to Back.
    swap: (hash) => { nav.replaced(hash); location.replace(hash); },
    // The link changed in place (a row opened on Overview): Back still knows where it is.
    replaced: (hash) => { nav.replaced(hash); shown = hash; },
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
async function route(keepScroll = false, keepSheet = false) {
  if (!session.token) return renderSignIn(app, signedIn);
  if (!me) return boot();
  if (!keepSheet) closeSheet();
  const { view, id, sub, q } = parseHash();
  const tab = TAB_OF[view] || view;
  if (!mayOpen(tab)) return go('#/' + (TABS.find(([k]) => mayOpen(k))?.[0] || 'more'));
  app.querySelectorAll('nav.tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const main = document.getElementById('main');
  const y = window.scrollY;
  const back = stepBack;
  stepBack = false;
  const n = ++routing;
  if (!keepScroll) main.innerHTML = '<div class="loading">Loading</div>';
  try {
    const page = document.createElement('div');
    page.className = 'page';
    await VIEWS[view](page, { id, sub, q, again: keepScroll }, ctx(main));
    if (n !== routing) return;
    main.replaceChildren(page);
    window.scrollTo(0, keepScroll ? y : back ? (scrollAt[location.hash] || 0) : 0);
    shown = location.hash;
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
  if (!location.hash) { history.replaceState(null, '', '#/overview'); nav.replaced(location.hash); }
  boot();
}

onSignedOut(() => { me = null; renderSignIn(app, signedIn); });
export function signOut() { me = null; session.clear(); renderSignIn(app, signedIn); }

window.addEventListener('hashchange', () => {
  if (shown) scrollAt[shown] = window.scrollY;
  stepBack = nav.moved(location.hash) === 'back';
  route();
});
nav.moved(location.hash);
route();
