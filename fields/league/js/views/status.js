// Status: the field status board. Screen one is a picture of the season's fields (one diamond each: filled when
// agreed, amber while not agreed, a red ring where no certificate covers the season), then each warning line,
// only when true, each opening its list.
import { esc, icon, plural, dayWords } from '../ui.js';

export const opensTo = (o) => {
  const [view, chip] = String(o || '').split(':');
  if (!view) return null;
  return '#/' + view + (chip ? `?chip=${chip}` : '');
};

function diamond(f) {
  const agreed = !f.warnings.some((w) => w.key === 'not_agreed');
  const gap = f.warnings.some((w) => w.key === 'not_covered' && w.level === 'red');
  const fill = agreed ? '#f6efe0' : '#f2b65a';
  const ring = gap ? '<path d="M12 1.5 22.5 12 12 22.5 1.5 12z" fill="none" stroke="#ff5a7a" stroke-width="2.4"/>' : '';
  return `<svg viewBox="0 0 24 24" role="img" aria-label="${esc(f.park + ' ' + f.name)}"><path d="M12 4 20 12 12 20 4 12z" fill="${fill}"/>${ring}</svg>`;
}

export async function renderStatus(page, _p, ctx) {
  const [st, fl] = await Promise.all([ctx.read('board_status'), ctx.read('fields_list', { chip: 'all' })]);
  const fields = fl.sites.flatMap((s) => s.fields || []);
  const notAgreed = fields.filter((f) => f.warnings.some((w) => w.key === 'not_agreed')).length;
  const gaps = fields.filter((f) => f.warnings.some((w) => w.key === 'not_covered' && w.level === 'red'));
  const gapDay = gaps.map((f) => f.warnings.find((w) => w.key === 'not_covered').from).filter(Boolean).sort()[0];
  const gapFrom = gapDay ? `not covered from ${dayWords(gapDay)}` : 'not covered';
  const red = st.lines.filter((l) => l.level === 'red');
  const amber = st.lines.filter((l) => l.level === 'amber');
  const info = st.lines.filter((l) => l.level === 'info');
  const needs = st.lines.find((l) => l.key === 'needs');
  const needsN = needs ? Number((/(\d+)/.exec(needs.text) || [])[1] || 0) : 0;
  const season = st.season ? `${st.season.name}${st.season.status === 'setup' ? ', getting ready' : ''}` : 'No season yet';

  const line = (l, kind) => {
    const to = opensTo(l.opens);
    return `<button class="line ${esc(l.level)}" ${to ? `data-go="${esc(to)}"` : ''} data-key="${esc(l.key)}">
      <span class="ic">${icon(kind)}</span><span class="tx">${esc(l.text)}</span>${to ? `<span class="go">${icon('go')}</span>` : ''}</button>`;
  };
  const group = (title, lines, kind) => (lines.length ? `<h2 class="sec">${title}<span class="n">${lines.length}</span></h2>
    <div class="group">${lines.map((l) => line(l, kind)).join('')}</div>` : '');

  page.innerHTML = `
    <section class="hero" aria-label="Season at a glance">
      <div class="k">${esc(season)}</div>
      <h1>${notAgreed ? `<b>${notAgreed}</b> of ${fields.length} fields not agreed yet` : `All ${fields.length} fields agreed`}</h1>
      <p>${gaps.length ? `${esc(plural(gaps.length, 'field', 'fields'))} with a red ring: ${esc(gapFrom)}.` : 'Every field is covered by a certificate.'}</p>
      <div class="diamonds">${fields.map(diamond).join('')}</div>
      <div class="legend"><span class="ok"><i></i>Agreed ${fields.length - notAgreed}</span><span class="wait"><i></i>Not agreed yet ${notAgreed}</span><span class="gap"><i></i>Not covered ${gaps.length}</span></div>
      <div class="tiles">
        <button class="tile" data-go="#/owners"><b>${red.length}</b><span>Act now</span></button>
        <button class="tile" data-go="#/needs"><b>${needsN}</b><span>Open needs</span></button>
        <button class="tile" data-go="#/fields?chip=warnings"><b>${fl.counts.warnings}</b><span>With warnings</span></button>
      </div>
    </section>
    <div class="cols">
      <div>${group('Act now', red, 'alert')}${group('Watch', amber, 'watch')}</div>
      <div>${group('Good to know', info, 'info')}
        ${st.lines.length ? '' : '<div class="card empty">All clear. Nothing needs you today.</div>'}</div>
    </div>`;
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
