// Each design file in fs/db equals its sql block in the approved design, byte for byte, and rights.sql is the two
// rights blocks with only the role name swapped. The design files are not in this public repo, so this runs only
// where they are (the owner's Mac, or FS_DESIGN_DIR); elsewhere it is reported pending.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { DB_DIR, listFiles } from '../lib/runner.mjs';
import { reporter } from './lib.mjs';

const rep = reporter('design identical');
const dir = process.env.FS_DESIGN_DIR || join(homedir(), 'Workspace/ops/bls-field-command/plan-2026-12-05');
const base = join(dir, 'design-draft.md');
const master = join(dir, 'field-master-design.md');
const blocks = (path) => [...readFileSync(path, 'utf8').matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);

if (!existsSync(base) || !existsSync(master)) {
  rep.pending('design files 001 to 013 and 101 to 109 equal their design blocks', 'the design files are not on this machine');
} else {
  const b = blocks(base), m = blocks(master);
  rep.ok('the design has 13 blocks and the field master 10, as planned', b.length === 13 && m.length === 10, `${b.length} ${m.length}`);
  const files = Object.fromEntries(listFiles().map((f) => [f.num, f]));
  for (let i = 1; i <= 13; i++) {
    if (i === 10) continue;                                    // design block 10 is the rights step
    rep.ok(`${files[i]?.name ?? `0${String(i).padStart(2, '0')} missing`} equals design block ${i}`, files[i]?.sql === b[i - 1]);
  }
  for (let i = 1; i <= 9; i++) {
    rep.ok(`${files[100 + i]?.name ?? `${100 + i} missing`} equals field master block ${i}`, files[100 + i]?.sql === m[i - 1]);
  }
  const rights = readFileSync(join(DB_DIR, 'rights.sql'), 'utf8').split('-- design blocks below\n')[1];
  const role = /grant usage on schema fs_api to (\w+);/.exec(b[9])?.[1];
  rep.ok('rights.sql is design block 10 then field master block 10, with only the role name swapped',
    !!role && rights === (b[9] + m[9]).replaceAll(role, '{{api_role}}'));
}
rep.done();
