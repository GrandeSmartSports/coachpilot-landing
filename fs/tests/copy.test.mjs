// Words the database puts on a screen: no em or en dash, never "BLS" alone, never the old tool names.
// Checks every quoted string in the new files (014, 2xx) and every character of every fs file for the dashes.
// The board's own output is checked in board.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DB_DIR, FS_DIR } from '../lib/runner.mjs';
import { reporter } from './lib.mjs';

const rep = reporter('copy');
const dashes = /[–—]/;
const names = /Field Command|CoachPilot|Field Master/i;
const blsAlone = /\bBLS\b(?! Little League)/;

const sql = readdirSync(DB_DIR).filter((f) => f.endsWith('.sql'));
for (const f of sql) {
  const t = readFileSync(join(DB_DIR, f), 'utf8');
  rep.ok(`${f}: no em or en dash anywhere`, !dashes.test(t));
}
for (const f of sql.filter((n) => /^(014|2\d\d)_/.test(n))) {
  const strings = [...readFileSync(join(DB_DIR, f), 'utf8').matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]);
  const bad = strings.filter((s) => blsAlone.test(s) || names.test(s));
  rep.ok(`${f}: no "BLS" alone and no old tool name in any quoted text`, bad.length === 0, JSON.stringify(bad));
}
for (const f of ['lib/runner.mjs', 'lib/import-fields.mjs', '../scripts/fs-import-fields.mjs', 'db/README.md']) {
  const t = readFileSync(join(FS_DIR, f), 'utf8');
  rep.ok(`fs/${f}: no em or en dash`, !dashes.test(t));
}
// The words the import writes and prints are checked end to end in import.test.mjs.
rep.done();
