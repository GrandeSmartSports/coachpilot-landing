// Season setup: everything that left the front. The old status lines, the league's policies, requests by owner,
// certificates, additional insureds and the stored needs. Plain lists, each with its date and where the truth
// lives. One tap from Overview and from More; out of the way, so it may stay detailed. The stored needs are read only,
// so the summary leaves out their counts (nobody can close one here; the counts would never change).
import { esc, icon, chips, bookingLink } from '../ui.js';
import { openInsurance, openInsuredName, openPermit } from './edit.js';
import { requestRow, certBlock, nameRow, policyRow, needRow, source, dataCenter } from './paperwork.js';

const PARTS = [['summary', 'Summary'], ['policies', 'League insurance'], ['requests', 'Requests'], ['certs', 'Certificates'],
  ['names', 'Additional insureds'], ['needs', 'Stored needs']];

export async function renderSetup(page, _p, ctx) {
  const [st, ob, lp, nl, oc, cd] = await Promise.all([ctx.read('board_status'), ctx.read('owners_board'), ctx.read('league_policies'),
    ctx.read('needs_list', { chip: 'all' }), ctx.read('owner_contacts'), ctx.read('cert_dates')]);
  const lines = st.lines.filter((l) => l.key !== 'needs' && l.key !== 'needs_overdue');
  const entered = new Map((cd.certs || []).map((c) => [c.id, c.entered_on]));
  const canEdit = !!ob.can_edit;
  const contactsOf = new Map(oc.owners.map((o) => [o.id, o.contacts || []]));
  const owners = [...ob.owners].sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(owners.map((o) => [o.id, o]));
  const names = new Map();
  for (const o of owners) for (const y of o.insured || []) for (const n of y.names || []) names.set(n.id, n);
  for (const n of ob.unmatched || []) names.set(n.id, n);
  const years = [...new Set([...names.values()].map((n) => n.year))].sort((a, b) => b - a);
  const permits = new Map(owners.flatMap((o) => o.permits.map((p) => [p.id, p])));
  const needs = nl.kinds.flatMap((k) => k.needs.map((n) => ({ ...n, kind_label: k.label })));
  const level = { red: 'red', amber: 'amber', info: 'grey' };

  page.innerHTML = `
    <button class="back" data-back="#/overview">${icon('back')}Back</button>
    <div class="hello"><h1 class="big">Season setup</h1><div class="sub">Requests and insurance</div></div>
    ${chips(PARTS, '')}
    <h2 class="sec" id="summary">Summary</h2>
    <div class="card">${lines.map((l) => `<div class="listrow"><span class="dot ${level[l.level] || 'grey'}"></span><span class="body"><span class="t">${esc(l.text)}</span></span></div>`).join('')
      || '<p class="sub">Nothing to report.</p>'}</div>

    <h2 class="sec" id="policies">League insurance</h2>
    <div class="card">${lp.policies.map((p) => `${policyRow(p)}<p class="src">${esc(p.source || 'Date not on file')}</p>`).join('') || '<p class="sub">No policy on file.</p>'}
      ${dataCenter()}</div>

    <h2 class="sec" id="requests">Requests</h2>
    ${owners.filter((o) => o.permits.length).map((o) => `<div class="card paper">
      <h3>${esc(o.name)}</h3>${o.permits.map((p) => requestRow(p, canEdit)).join('')}${source(bookingLink(o, contactsOf.get(o.id)))}</div>`).join('')
      || '<div class="card empty">No request this season.</div>'}

    <h2 class="sec" id="certs">Certificates</h2>
    <div class="card paper">${owners.filter((o) => o.insurance.needed || (o.insurance.certs || []).length).map((o) => `<h3>${esc(o.name)}</h3>${certBlock(o, entered)}`).join('')}
      ${dataCenter()}</div>

    <h2 class="sec" id="names">Additional insureds</h2>
    ${years.map((y) => `<div class="card paper"><h3>${esc(y)}</h3>
      ${[...names.values()].filter((n) => n.year === y).sort((a, b) => a.legal_name.localeCompare(b.legal_name)).map((n) => nameRow(n, canEdit, { owner: true })).join('')}
      ${dataCenter()}</div>`).join('') || '<div class="card empty">None on file.</div>'}

    <h2 class="sec" id="needs">Stored needs<span class="n">${needs.length}</span></h2>
    ${nl.kinds.map((k) => `<div class="card paper"><h3>${esc(k.label)}<span class="n">${esc(k.count)}</span></h3>${k.needs.map(needRow).join('')}</div>`).join('')
      || '<div class="card empty">None stored.</div>'}`;

  page.addEventListener('click', (e) => {
    const bk = e.target.closest('[data-back]');
    if (bk) return ctx.back(bk.dataset.back);
    const c = e.target.closest('[data-chip]');
    if (c) return page.querySelector('#' + c.dataset.chip)?.scrollIntoView({ block: 'start' });
    const p = e.target.closest('[data-permit]');
    if (p) return openPermit(ctx, permits.get(p.dataset.permit));
    const i = e.target.closest('[data-ins]');
    if (i) return openInsurance(ctx, byId.get(i.dataset.ins), canEdit);
    const n = e.target.closest('[data-name]');
    if (n) return openInsuredName(ctx, names.get(n.dataset.name), canEdit);
  });
}
