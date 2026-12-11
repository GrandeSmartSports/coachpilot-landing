// The fields and their divisions as the board reads them (fs_api.field_views, fs_api.field_divisions): each fact's
// groups with live counts, a field's facts in words, what holds now for each division (a person's choice, else the
// recommendation the database worked out from the sizes; the page never works one out itself), and how an answer
// becomes the edit the database takes. No page, no document in here: the tests read the same code the page runs.

export const SPORTS = [['baseball', 'Baseball'], ['softball', 'Softball'], ['challenger', 'Challenger']];
export const SPORT = { baseball: 'Baseball', softball: 'Softball', challenger: 'Challenger' };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || `${one}s`)}`;
export const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const low = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// ---------- the model: one read, every view counts from it ----------

// '1' reads 'Field 1'; a field with a name of its own keeps it.
export const fieldName = (f) => `${f.park} ${f.name}`;
export function model(d) {
  const SITE = Object.fromEntries((d.sites || []).map((s) => [s.id, s]));
  const fields = (d.fields || []).map((f) => ({ ...f, rec: f.rec || {}, mine: f.mine || {} }));
  return {
    today: d.today, season: d.season, canChange: !!d.can_change, divisions: d.divisions || [], sites: d.sites || [], SITE, fields,
    FBY: Object.fromEntries(fields.map((f) => [f.id, f])), DBY: Object.fromEntries((d.divisions || []).map((x) => [x.id, x])),
  };
}
// One field from fs_api.field_divisions, in the same shape (facts from its board read).
export function fieldOf(fd, facts) {
  const rec = {}, mine = {};
  for (const x of fd.divisions) {
    rec[x.id] = x.rec;
    if (x.mine) mine[x.id] = { v: x.mine, by: x.by, at: x.at };
  }
  return { ...factsOf({ ...fd.field, ...facts }), id: fd.field.id, key: fd.field.key, name: fd.field.name, park: fd.field.park,
    why: fd.why, rec, mine };
}
// The fields of a list in board order: by site name, then the fields' own names, numbers in number order.
export const sorted = (m, list) => list.slice().sort((a, b) => {
  const sa = m.SITE[a.site]?.name || a.park, sb = m.SITE[b.site]?.name || b.park;
  return sa < sb ? -1 : sa > sb ? 1 : String(a.name).localeCompare(String(b.name), 'en', { numeric: true });
});
export const siteCount = (list) => new Set(list.map((f) => f.site)).size;

// ---------- facts in words ----------

const BASES = { new_double_first: 'New, double first base', old_double_first: 'Old, double first base', old: 'Old', none: 'None' };
export const lightsKnown = (f) => !!(f.lights || f.lights_confirmed || f.lights_known);
export const W = {
  base: (f) => (f.base_feet == null ? '' : f.base_feet.length ? `${f.base_feet.join(', ')} ft` : 'No base pegs'),
  rubber: (f) => (f.rubber_feet == null ? (f.nail_down ? 'Nail down' : '')
    : f.rubber_feet.length ? `${f.rubber_feet.join(', ')} ft${f.nail_down ? ', or nail down' : ''}` : f.nail_down ? 'Nail down' : 'None'),
  bases: (f) => BASES[f.bases] || '',
  lights: (f) => (f.lights ? 'Yes' : lightsKnown(f) ? 'No' : ''),
  surface: (f) => ({ grass_dirt: 'Grass and dirt', turf: 'Turf', grass: 'Grass' }[f.surface] || ''),
  use: (f) => ({ game_practice: 'Games and practice', practice: 'Practice only' }[f.use] || ''),
};
// One short line of facts. On a division's pages its own distances are in bold, and a missing size that would change
// where it plays is in amber: bases, or the rubber on a games field for a division with a pitcher. A nail down rubber
// is known (it is its own category), never "not known". Numbers and fixed words only, so it is safe as markup.
const hl = (list, want) => list.map((n) => (n === want ? `<b>${n}</b>` : String(n))).join(', ');
const gap = (w) => `<span class="gap">${w}</span>`;
export function factsLine(f, d, baseWord) {
  const p = [];
  if (f.use === 'practice') p.push('practice only');
  if (f.base_feet) p.push(f.base_feet.length ? `${hl(f.base_feet, d && d.base_feet)} ft bases` : 'no base pegs');
  else if (d || baseWord) p.push(gap('bases not known'));
  if (f.rubber_feet && f.rubber_feet.length) p.push(`rubber ${hl(f.rubber_feet, d && d.rubber_feet)}${f.nail_down ? ' or nail down' : ''}`);
  else if (f.nail_down) p.push('nail down rubber');
  else if (f.rubber_feet) p.push('no rubber');
  else if (d && d.rubber_feet && f.use !== 'practice') p.push(gap('rubber not known'));
  if (f.lights) p.push('lights');
  if (f.surface === 'turf') p.push('turf'); else if (f.surface === 'grass') p.push('grass');
  return p.join(' · ');
}

// ---------- the fact views: each fact's groups, counted from the fields ----------

const uniq = (arr) => arr.filter((v, i) => arr.indexOf(v) === i).sort((a, b) => a - b);
const flat = (fields, k) => [].concat(...fields.map((f) => f[k] || []));
export const count = (fields, g) => fields.filter(g.test).length;
// The distances a board member can pick. Each has its list, even with no field on it yet (a 43 ft rubber), so a field
// can be added to it. Overview tiles show only the ones in use; list chips show them all.
export const DIST = { base: [50, 60, 70, 80, 90], rubber: [35, 40, 43, 46, 50, 54, 60] };
export const VIEWS = {
  bases: {
    label: 'Base paths', icon: 'fields', edit: 'base',
    groups: (fields) => [
      ...uniq(flat(fields, 'base_feet').concat(DIST.base)).map((ft) => ({ val: String(ft), label: `${ft} ft`, title: `${ft} ft base paths`,
        test: (f) => !!f.base_feet && f.base_feet.includes(ft) })),
      { val: 'none', label: 'No base pegs', word: true, title: 'No base pegs', test: (f) => !!f.base_feet && !f.base_feet.length },
      { val: 'unknown', label: 'Not known', unk: true, title: 'Base paths not known', test: (f) => f.base_feet == null },
    ],
    head: (fields) => `${uniq(flat(fields, 'base_feet')).join(', ')} ft`,
    note: (fields) => { const n = fields.filter((f) => f.base_feet && f.base_feet.length > 1).length; return n ? `${plural(n, 'field fits', 'fields fit')} more than one size` : ''; },
  },
  rubber: {
    label: 'Pitching rubber', icon: 'rubber', edit: 'rubber',
    groups: (fields) => [
      ...uniq(flat(fields, 'rubber_feet').concat(DIST.rubber)).map((ft) => ({ val: String(ft), label: `${ft} ft`, title: `${ft} ft rubber`,
        test: (f) => !!f.rubber_feet && f.rubber_feet.includes(ft) })),
      { val: 'nail', label: 'Nail down', word: true, title: 'Nail down rubber', test: (f) => !!f.nail_down },
      { val: 'none', label: 'No rubber', word: true, title: 'No rubber', test: (f) => !!f.rubber_feet && !f.rubber_feet.length && !f.nail_down },
      { val: 'unknown', label: 'Not known', unk: true, title: 'Rubber not known', test: (f) => f.rubber_feet == null && !f.nail_down },
    ],
    head: (fields) => `${uniq(flat(fields, 'rubber_feet')).join(', ')} ft`,
    note: (fields) => { const n = fields.filter((f) => f.rubber_feet && f.rubber_feet.length > 1).length; return n ? `${plural(n, 'field has', 'fields have')} more than one rubber` : ''; },
  },
  use: {
    label: 'Games or practice', icon: 'use', edit: 'use',
    groups: () => [
      { val: 'games', label: 'Games and practice', word: true, title: 'Games and practice', test: (f) => f.use === 'game_practice' },
      { val: 'practice', label: 'Practice only', word: true, title: 'Practice only', test: (f) => f.use === 'practice' },
      { val: 'unknown', label: 'Not known', unk: true, title: 'Use not known', test: (f) => !f.use },
    ],
    head: (fields) => `${fields.filter((f) => f.use === 'game_practice').length} games, ${fields.filter((f) => f.use === 'practice').length} practice only`,
  },
  lights: {
    label: 'Lights', icon: 'lights', edit: 'lights',
    groups: () => [
      { val: 'yes', label: 'Lights', word: true, title: 'Lights', test: (f) => !!f.lights },
      { val: 'no', label: 'No lights', word: true, title: 'No lights', test: (f) => !f.lights && lightsKnown(f) },
      { val: 'unknown', label: 'Not known', unk: true, title: 'Lights not known', test: (f) => !lightsKnown(f) },
    ],
    head: (fields) => `${fields.filter((f) => f.lights).length} with lights`,
  },
  surface: {
    label: 'Surface', icon: 'surface', edit: 'surface',
    groups: () => [
      { val: 'grass_dirt', label: 'Grass and dirt', word: true, title: 'Grass and dirt', test: (f) => f.surface === 'grass_dirt' },
      { val: 'turf', label: 'Turf', word: true, title: 'Turf', test: (f) => f.surface === 'turf' },
      { val: 'grass', label: 'Grass', word: true, title: 'Grass', test: (f) => f.surface === 'grass' },
      { val: 'unknown', label: 'Not known', unk: true, title: 'Surface not known', test: (f) => !f.surface },
    ],
    head(fields) {
      return this.groups().filter((g) => !g.unk).map((g) => [count(fields, g), g.label.toLowerCase()]).filter((x) => x[0])
        .sort((a, b) => b[0] - a[0]).map((x) => x.join(' ')).join(', ');
    },
  },
};
export const ORDER = ['divisions', 'bases', 'rubber', 'use', 'lights', 'surface'];
export const unkGroup = (v, fields) => v.groups(fields).find((x) => x.unk);

// ---------- divisions on fields ----------

// Values: 'no', 'p' (practice only), 'g' (games only), 'both'. Empty: nothing recommended (sizes needed first, or no
// base pegs: set by hand).
export const recOf = (f, d) => f.rec[d.id] ?? null;
export const mine = (f, d) => f.mine[d.id] || null;
export const eff = (f, d) => { const m = mine(f, d); return m ? m.v : recOf(f, d); };
export const GAMES = (v) => v === 'g' || v === 'both';
export const PRACTICE = (v) => v === 'p' || v === 'both';
export const onGames = (f, d) => GAMES(eff(f, d));
export const onPracticeOnly = (f, d) => { const v = eff(f, d); return PRACTICE(v) && !GAMES(v); };
export const takenOff = (f, d) => { const m = mine(f, d); return !!m && m.v === 'no'; };
export const needSizes = (f) => f.why === 'sizes';
export const noPegs = (f) => f.why === 'pegs';
export const nailHand = (f) => f.why === 'nail';
export function divCounts(fields, d) {
  const s = { games: 0, practice: 0, pracOnly: 0, changed: 0 };
  for (const f of fields) {
    const v = eff(f, d);
    if (GAMES(v)) s.games++;
    if (PRACTICE(v)) { s.practice++; if (!GAMES(v)) s.pracOnly++; }
    if (mine(f, d)) s.changed++;
  }
  return s;
}
export const changedOn = (f, divs) => divs.filter((d) => mine(f, d));
export const leagueStats = (m) => ({
  changed: m.fields.filter((f) => changedOn(f, m.divisions).length).length,
  sizes: m.fields.filter(needSizes).length,
  pegs: m.fields.filter(noPegs).length,
});
export const byWho = (x) => `Changed by ${x.by || 'someone'}`;
export const dname = (d) => (d.sport === 'challenger' ? d.name : `${SPORT[d.sport]} ${d.name}`);
export const rubberWords = (d) => `${d.rubber_feet} ft${d.rubber_inches ? ` ${d.rubber_inches} in` : ''}`;
export const sizeWords = (d) => [`${d.base_feet} ft bases`, d.rubber_feet ? `${rubberWords(d)} rubber` : 'No pitcher'];
export const sizeLine = (d) => `${d.base_feet} ft bases, ${d.rubber_feet ? `${rubberWords(d)} rubber` : 'no pitcher'}`;
export const sizeShort = (d) => (d.rubber_feet ? `${d.base_feet}/${d.rubber_feet} ft` : `${d.base_feet} ft bases`);
// 'no' reads 'not here': a division that does not play on a field, never a bare No that reads like a refusal.
export const CHW = { no: 'not here', p: 'practice only', g: 'games only', both: 'games and practice' };
// A division on a field in words: 'practice only', 'not here', or 'not set' (nothing recommended and nobody has chosen).
export const divWords = (f, d) => { const v = eff(f, d); return v == null ? 'not set' : CHW[v]; };
export const divNow = (f, d) => { const v = eff(f, d), x = mine(f, d); return v == null ? (needSizes(f) ? 'Sizes needed first' : 'Set by hand') : cap(CHW[v]) + (x ? `, ${low(byWho(x))}` : ''); };

// ---------- one fact's answers, and the edit the database takes ----------

// The facts a board member may change, as the page holds them.
const FKEYS = ['base_feet', 'rubber_feet', 'nail_down', 'lights', 'lights_confirmed', 'surface', 'use', 'bases'];
export function factsOf(f) {
  const o = {};
  for (const k of FKEYS) o[k] = f[k] === undefined ? null : f[k];
  o.nail_down = !!o.nail_down; o.lights = !!o.lights;
  o.lights_confirmed = !!(f.lights_confirmed || (f.lights_known && !f.lights));
  o.lights_known = o.lights || o.lights_confirmed;
  return o;
}
// The same field with one change made (the page's copy only), for words before anything is saved.
export const changed = (f, fn) => { const x = { ...f, ...factsOf(f) }; fn(x); x.lights_known = !!(x.lights || x.lights_confirmed); return x; };
// Only the columns that differ, under the database's names: what fs_api.edit_field takes.
const COL = { base_feet: 'base_feet', rubber_feet: 'rubber_feet', nail_down: 'rubber_nail_down', lights: 'has_lights',
  lights_confirmed: 'lights_confirmed', surface: 'surface', use: 'use', bases: 'bases' };
export function toChanges(before, after) {
  const a = factsOf(before), b = factsOf(after), out = {};
  for (const k of FKEYS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[COL[k]] = b[k];
  return out;
}

export const LABEL = { base: 'Base paths', rubber: 'Rubber', use: 'Games or practice', lights: 'Lights', surface: 'Surface', bases: 'Bases' };
export function bare(e, f) {
  if (e === 'base') return f.base_feet == null ? 'not known' : f.base_feet.length ? `${f.base_feet.join(', ')} ft` : 'no base pegs';
  if (e === 'rubber') return f.rubber_feet && f.rubber_feet.length ? `${f.rubber_feet.join(', ')} ft${f.nail_down ? ' or nail down' : ''}` : f.nail_down ? 'nail down' : f.rubber_feet ? 'no rubber' : 'not known';
  if (e === 'lights') return f.lights ? 'yes' : lightsKnown(f) ? 'no' : 'not known';
  if (e === 'surface') return { grass_dirt: 'grass and dirt', turf: 'turf', grass: 'grass' }[f.surface] || 'not known';
  if (e === 'bases') return (BASES[f.bases] || 'not known').toLowerCase();
  return { game_practice: 'games and practice', practice: 'practice only' }[f.use] || 'not known';
}
// A field's value for one fact, read on its own: 'rubber 35, 46 ft', '60 ft bases', 'no lights'.
export function rowWords(e, f) {
  const b = bare(e, f);
  if (b === 'not known') return b;
  if (e === 'base' && f.base_feet.length) return `${b} bases`;
  if (e === 'rubber') return f.rubber_feet && f.rubber_feet.length ? `rubber ${b}` : f.nail_down ? 'nail down rubber' : b;
  if (e === 'lights') return f.lights ? 'lights' : 'no lights';
  return b;
}
// Every answer a fact can take: [list value, words, what it sets]. Surface and games or practice are always on file
// (the database keeps one), so they have no "Not known".
export function answers(e) {
  const a = [];
  if (e === 'base') {
    for (const d of DIST.base) a.push([String(d), `${d} ft`, (f) => { f.base_feet = [d]; }]);
    a.push(['none', 'No base pegs', (f) => { f.base_feet = []; }]);
    a.push(['unknown', 'Not known', (f) => { f.base_feet = null; }]);
  } else if (e === 'rubber') {
    for (const d of DIST.rubber) a.push([String(d), `${d} ft`, (f) => { f.rubber_feet = [d]; f.nail_down = false; }]);
    a.push(['nail', 'Nail down', (f) => { f.rubber_feet = []; f.nail_down = true; }]);
    a.push(['none', 'No rubber', (f) => { f.rubber_feet = []; f.nail_down = false; }]);
    a.push(['unknown', 'Not known', (f) => { f.rubber_feet = null; f.nail_down = false; }]);
  } else if (e === 'use') {
    a.push(['games', 'Games and practice', (f) => { f.use = 'game_practice'; }]);
    a.push(['practice', 'Practice only', (f) => { f.use = 'practice'; }]);
  } else if (e === 'lights') {
    a.push(['yes', 'Yes', (f) => { f.lights = true; f.lights_confirmed = true; }]);
    a.push(['no', 'No', (f) => { f.lights = false; f.lights_confirmed = true; }]);
    a.push(['unknown', 'Not known', (f) => { f.lights = false; f.lights_confirmed = false; }]);
  } else if (e === 'surface') {
    for (const [v, w] of [['grass_dirt', 'Grass and dirt'], ['turf', 'Turf'], ['grass', 'Grass']]) a.push([v, w, (f) => { f.surface = v; }]);
  } else if (e === 'bases') {
    for (const [v, w] of Object.entries(BASES)) a.push([v, w, (f) => { f.bases = v; }]);
    a.push(['unknown', 'Not known', (f) => { f.bases = 'unknown'; }]);
  }
  return a;
}

// The choices on a field's Change and Add sheets: several distances at once for base paths and the rubber.
export const CHOICES = {
  base: { title: 'Base paths', multi: true, opts: [[50, '50 ft'], [60, '60 ft'], [70, '70 ft'], [80, '80 ft'], [90, '90 ft'], ['none', 'No base pegs']] },
  rubber: { title: 'Pitching rubber', multi: true, opts: [[35, '35 ft'], [40, '40 ft'], [43, '43 ft'], [46, '46 ft'], [50, '50 ft'], [54, '54 ft'], [60, '60 ft'], ['nail', 'Nail down'], ['none', 'No rubber']] },
  lights: { title: 'Lights', opts: [[true, 'Yes'], [false, 'No']] },
  surface: { title: 'Surface', opts: [['grass_dirt', 'Grass and dirt'], ['turf', 'Turf'], ['grass', 'Grass']] },
  use: { title: 'Games or practice', opts: [['game_practice', 'Games and practice'], ['practice', 'Practice only']] },
  bases: { title: 'Bases', opts: Object.entries(BASES) },
};
// What a field's sheet opens with picked, and what a pick sets.
export function picked(f, k) {
  if (k === 'base') return f.base_feet == null ? [] : f.base_feet.length ? f.base_feet.slice() : ['none'];
  if (k === 'rubber') {
    if (f.rubber_feet && !f.rubber_feet.length && !f.nail_down) return ['none'];
    return [...(f.rubber_feet || []), ...(f.nail_down ? ['nail'] : [])];
  }
  if (k === 'lights') return lightsKnown(f) ? [!!f.lights] : [];
  if (k === 'bases') return f.bases && f.bases !== 'unknown' ? [f.bases] : [];
  return f[k] ? [f[k]] : [];
}
export function applyPick(k, pick) {
  const nums = pick.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return (x) => {
    if (k === 'base') x.base_feet = pick[0] === 'none' ? [] : nums;
    else if (k === 'rubber') { x.nail_down = pick.includes('nail'); x.rubber_feet = pick[0] === 'none' ? [] : nums.length ? nums : x.nail_down ? [] : null; }
    else if (k === 'lights') { x.lights = pick[0]; x.lights_confirmed = true; }
    else x[k] = pick[0];
  };
}

// ---------- a list's rules: who is on it, adding a field, taking one off ----------

// Distances add to a field's list; nail down adds too (a field can list 54 ft or nail down). Every other value moves
// the field. Returns null for a list that takes no change (a Not known list, a site).
export function opFor(m, k, v) {
  if (VIEWS[k]) return factOp(m, k, v);
  if (k && k.startsWith('div-') && m.DBY[k.slice(4)]) return divOp(m.DBY[k.slice(4)], v);
  return null;
}
function factOp(m, k, v) {
  const view = VIEWS[k], e = view.edit;
  const g = view.groups(m.fields).find((x) => x.val === v);
  if (!g || g.unk) return null;
  const num = /^\d+$/.test(v) ? +v : null, fk = e === 'base' ? 'base_feet' : 'rubber_feet';
  const ans = answers(e);
  return {
    kind: 'fact', e, v, g, label: LABEL[e], multi: num != null || v === 'nail', has: g.test,
    word: num != null ? `${num} ft` : v === 'nail' ? 'nail down' : low(g.label),
    title: `Add to ${low(g.title)}`,
    now: (f) => cap(rowWords(e, f)),
    unk: (f) => bare(e, f) === 'not known',
    add: (f) => {
      if (num != null) f[fk] = uniq((f[fk] || []).concat(num));
      else if (v === 'nail') { f.nail_down = true; if (f.rubber_feet == null) f.rubber_feet = []; }
      else (ans.find((a) => a[0] === v) || [null, null, () => {}])[2](f);
    },
    // Taking one distance (or nail down) off when something stays. Otherwise null, and the sheet asks what is right.
    off: (f) => {
      if (num != null && ((f[fk] || []).length > 1 || (e === 'rubber' && f.nail_down))) return (x) => { x[fk] = x[fk].filter((n) => n !== num); };
      if (v === 'nail' && f.rubber_feet && f.rubber_feet.length) return (x) => { x.nail_down = false; };
      return null;
    },
    answers: ans.filter((a) => a[0] !== v),
  };
}
// A division's two lists. Games takes any field not playing games there; Practice only takes fields where the division
// plays nothing yet (a games field moves down with Not this). Not this on Games asks No or Practice only.
function divOp(d, v) {
  if (v !== 'games' && v !== 'practice') return null;
  return {
    kind: 'div', d, v, label: dname(d),
    title: `Add to ${dname(d)}${v === 'games' ? ' games' : ' practice'}`,
    has: v === 'games' ? (f) => onGames(f, d) : (f) => { const x = eff(f, d); return x != null && x !== 'no'; },
    now: (f) => divNow(f, d),
    unk: (f) => eff(f, d) == null,
    dflt: v === 'games' ? 'both' : 'p',
    answers: [['no', 'No'], ['p', 'Practice only']],
  };
}
// A note, not a block: the field's sizes do not match the division's. Unknown sizes are not a mismatch.
export function fitNote(f, d, ch) {
  const p = [];
  if (f.base_feet && f.base_feet.length && !f.base_feet.includes(d.base_feet)) p.push(`Base paths here: ${f.base_feet.join(', ')} ft. ${dname(d)} uses ${d.base_feet} ft.`);
  // A nail down rubber is its own category: it is not the division's distance either.
  const known = f.rubber_feet != null || f.nail_down;
  if (ch !== 'p' && d.rubber_feet && known && !(f.rubber_feet || []).includes(d.rubber_feet)) {
    const here = f.rubber_feet && f.rubber_feet.length ? `Rubber here: ${f.rubber_feet.join(', ')} ft${f.nail_down ? ' or nail down' : ''}.`
      : f.nail_down ? 'Nail down rubber here.' : 'No rubber here.';
    p.push(`${here} ${dname(d)} pitches from ${rubberWords(d)}.`);
  }
  return p.join(' ');
}

// ---------- the change list: one line per change, from the stored history ----------

const feet = (a, none) => (a == null ? 'not known' : a.length ? `${a.join(', ')} ft` : none);
const yes = (b) => (b ? 'yes' : 'no');
const GEAR = { drag: 'Drag', chalker: 'Chalker', chalk: 'Chalk', dig_out_tool: 'Dig out tool', bases: 'Bases', pitching_rubber: 'Pitching rubber', home_plate: 'Home plate', job_box: 'Job box' };
const STATE = { yes: 'yes', no: 'no', shared: 'shared', unknown: 'not known' };
export function changeWords(c) {
  const b = c.before || {}, a = c.after || {};
  if (c.action === 'fit_set') {
    // A choice: what it is now and what it was ('Baseball Tee Ball: now games and practice (was not here)'). Taking a
    // division off says so; a first choice where nothing was set (no base pegs) is "set to". Back to recommended says
    // what that is; on a field with nothing recommended (no base pegs) it is "cleared".
    const w = (x) => CHW[x.fit];
    if (a.set) {
      if (b.fit == null) return `${c.division}: set to ${w(a)}`;
      if (a.fit === 'no') return `${c.division}: taken off (was ${w(b)})`;
      return `${c.division}: now ${w(a)} (was ${w(b)})`;
    }
    return a.fit == null ? `${c.division}: cleared` : `${c.division}: back to recommended, ${w(a)}`;
  }
  if (c.action === 'gear_edited') {
    const bits = [a.state ? STATE[a.state] : null, a.qty != null ? String(a.qty) : null, a.kept_in || null].filter(Boolean);
    return `Gear: ${(GEAR[c.item] || 'an item').toLowerCase()}${bits.length ? `, ${bits.join(', ')}` : ' changed'}`;
  }
  const out = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(a, k);
  if (has('base_feet')) out.push(`Base paths: ${feet(b.base_feet, 'no base pegs')} to ${feet(a.base_feet, 'no base pegs')}`);
  if (has('rubber_feet')) out.push(`Rubber: ${feet(b.rubber_feet, 'none')} to ${feet(a.rubber_feet, 'none')}`);
  if (has('rubber_nail_down')) out.push(a.rubber_nail_down ? 'Nail down rubber added' : 'Nail down rubber taken off');
  if (has('has_lights') && has('lights_confirmed')) out.push(`Lights: ${a.has_lights ? 'yes' : a.lights_confirmed ? 'no' : 'not known'}`);
  else if (has('has_lights')) out.push(`Lights: ${yes(a.has_lights)}`);
  else if (has('lights_confirmed')) out.push(a.lights_confirmed ? 'Lights checked' : 'Lights not checked');
  if (has('surface')) out.push(`Surface: ${bare('surface', { surface: b.surface })} to ${bare('surface', { surface: a.surface })}`);
  if (has('use')) out.push(`Games or practice: ${bare('use', { use: b.use })} to ${bare('use', { use: a.use })}`);
  if (has('bases')) out.push(`Bases: ${bare('bases', { bases: b.bases })} to ${bare('bases', { bases: a.bases })}`);
  if (has('size_confirmed')) out.push(a.size_confirmed ? 'Sizes checked' : 'Sizes not checked');
  if (has('all_weather')) out.push(`All weather: ${yes(a.all_weather)}`);
  if (has('name')) out.push(`Name: ${b.name} to ${a.name}`);
  if (has('active')) out.push(a.active ? 'In use' : 'Not in use');
  if (has('notes')) out.push('Notes changed');
  return out.join('; ') || 'Other details changed';
}
