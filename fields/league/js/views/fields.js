// Fields: chips All, Warnings, Missing facts, Inactive. Each site with its fields; each field with its marker
// (green fine, amber a warning, red not covered, grey not in use), its facts line and its warnings.
import { esc, icon, chips, pill, plural } from '../ui.js';

const CHIPS = [['all', 'All'], ['warnings', 'Warnings'], ['missing', 'Missing facts'], ['inactive', 'Inactive']];
const MISSING = { address: 'address', sizes: 'sizes', lights: 'lights', bases: 'bases' };

export const mark = (f) => (!f.active ? 'grey' : f.warnings.some((w) => w.level === 'red') ? 'red' : f.warnings.length ? 'amber' : '');

// Warnings every field of a site shares show once on the site; a field row shows only its own.
export function sharedWarnings(fields) {
  if (!fields.length) return [];
  return fields[0].warnings.filter((w) => fields.every((f) => f.warnings.some((x) => x.key === w.key && x.text === w.text)));
}

export function fieldRow(f, { showSite = false, shared = [] } = {}) {
  const warn = f.warnings.filter((w) => !shared.some((s) => s.key === w.key && s.text === w.text)).map((w) => pill(w.level, w.text)).join('');
  const miss = f.missing?.length ? pill('grey', 'Missing: ' + f.missing.map((m) => MISSING[m] || m).join(', ')) : '';
  const needs = f.needs ? pill('navy', plural(Number(f.needs), 'need', 'needs')) : '';
  return `<button class="frow" data-go="#/field/${esc(f.id)}">
    <span class="mk ${mark(f)}"></span>
    <span class="body"><span class="nm">${esc(showSite ? `${f.park} ${f.name}` : f.name)}</span>${f.active ? '' : ' ' + pill('grey', 'Not in use')}
      <span class="facts">${esc(f.facts || '')}</span>
      ${warn || miss || needs ? `<span class="pills">${warn}${miss}${needs}</span>` : ''}</span>
    <span class="go">${icon('go')}</span></button>`;
}

export async function renderFields(page, { q }, ctx) {
  const chip = CHIPS.some(([k]) => k === q.chip) ? q.chip : 'all';
  const d = await ctx.read('fields_list', { chip });
  const n = d.sites.reduce((s, x) => s + (x.fields || []).length, 0);
  page.innerHTML = `
    <div class="hello"><h1 class="big">Fields</h1><div class="sub">${esc(plural(n, 'field', 'fields'))} at ${esc(plural(d.sites.length, 'site', 'sites'))}</div></div>
    ${chips(CHIPS, chip, d.counts)}
    <div class="grid2">${d.sites.map((s) => { const shared = sharedWarnings(s.fields || []); return `
      <section class="card site">
        <button class="head" data-go="#/site/${esc(s.id)}">
          <span class="plate">${icon('plate')}</span>
          <span class="nm"><span class="h3">${esc(s.name)}</span><span class="meta">${esc(s.owner.name)}${s.active ? '' : ' · not in use'}${s.address ? ' · ' + esc(s.address) : ''}</span></span>
          <span class="go">${icon('go')}</span>
        </button>
        ${shared.length ? `<div class="sitewarn pills">${shared.map((w) => pill(w.level, w.text)).join('')}</div>` : ''}
        ${(s.fields || []).map((f) => fieldRow(f, { shared })).join('')}
      </section>`; }).join('') || '<div class="card empty">Nothing here.</div>'}</div>`;
  page.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]');
    if (c) return ctx.go('#/fields' + (c.dataset.chip === 'all' ? '' : `?chip=${c.dataset.chip}`));
    const b = e.target.closest('[data-go]');
    if (b) ctx.go(b.dataset.go);
  });
}
