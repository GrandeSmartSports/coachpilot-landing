// Words on the board page and in the router's messages: no em or en dash, never "BLS" alone, never the old tool
// names; the page keeps its strict script policy (no inline script, no inline style, no outside script).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { FS_DIR } from '../lib/runner.mjs';
import { reporter } from './lib.mjs';

const rep = reporter('copy (pages and router)');
const ROOT = join(FS_DIR, '..');
const DASH = /[\u2013\u2014]/;
const BLS_ALONE = /\bBLS\b(?! Little League)/;
const OLD = /Field Command|CoachPilot|Field Master/i;
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

const page = walk(join(ROOT, 'fields/league')).filter((p) => /\.(html|css|js|webmanifest)$/.test(p));
const fns = walk(join(ROOT, 'supabase/functions/fs-api'));                     // the router, its mail driver in lib/
const lib = ['fs/lib/preview.mjs', 'fs/lib/pglite-rpc.mjs', 'fs/lib/ts-functions.mjs', 'fs/lib/ops.mjs', 'scripts/fs-preview.mjs',
  'scripts/fs-grant.mjs', 'scripts/fs-backup.mjs', 'scripts/fs-deploy.sh', 'docs/fs/runbook.md'].map((p) => join(ROOT, p));

// the text a person can read: quoted strings and template text in code, everything in html and the manifest
const shown = (file, t) => (/\.(js|ts|mjs)$/.test(file)
  ? [...t.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]).join('\n')
  : t);
for (const f of [...page, ...fns, ...lib]) {
  const t = readFileSync(f, 'utf8');
  const name = relative(ROOT, f);
  rep.ok(`${name}: no em or en dash anywhere`, !DASH.test(t));
  const words = shown(f, t);
  const bad = words.split('\n').filter((l) => BLS_ALONE.test(l) || OLD.test(l));
  rep.ok(`${name}: no "BLS" alone and no old tool name in its words`, bad.length === 0, JSON.stringify(bad.slice(0, 3)));
}

const html = readFileSync(join(ROOT, 'fields/league/index.html'), 'utf8');
const csp = (/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html) || [])[1] || '';
rep.ok('the page carries a script policy: scripts from this site only', /script-src 'self';/.test(csp) && !/unsafe/.test(csp));
rep.ok('the page has no inline script', !/<script(?![^>]*\bsrc=)[^>]*>/.test(html));
const js = page.filter((p) => p.endsWith('.js')).map((p) => readFileSync(p, 'utf8')).join('\n');
rep.ok('no inline style attribute in any page script (the style policy would block it)', !/style="/.test(js) && !/style="/.test(html));
rep.ok('no lookbehind in any page script (Safari before iOS 16.4 cannot read one, and the whole page would stop at Loading)',
  !/\(\?<[=!]/.test(js));
rep.ok('the page calls only this site or the project function', /connect-src 'self' https:\/\/[a-z0-9]+\.supabase\.co;/.test(csp));
const manifest = JSON.parse(readFileSync(join(ROOT, 'fields/league/manifest.webmanifest'), 'utf8'));
rep.ok('Add to Home Screen: "BLSLL Fields", start and scope /fields/league/', manifest.name === 'BLSLL Fields'
  && manifest.start_url === '/fields/league/' && manifest.scope === '/fields/league/');
rep.done();
