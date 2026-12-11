// npm --prefix fs test: every test file, each in its own process. The board and sign-in tests run twice: with the
// extensions in their own schema, as on the hosted project, and as the design ran them.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const runs = [
  ['runner.test.mjs'],
  ['design-identical.test.mjs'],
  ['design-checks.test.mjs'],
  ['sign-in.test.mjs', 'hosted'], ['sign-in.test.mjs', 'plain'],
  ['board.test.mjs', 'hosted'], ['board.test.mjs', 'plain'],
  ['board-pass.test.mjs', 'hosted'], ['board-pass.test.mjs', 'plain'],
  ['divisions.test.mjs', 'hosted'], ['divisions.test.mjs', 'plain'],
  ['import.test.mjs', 'hosted'], ['import.test.mjs', 'plain'],
  ['copy.test.mjs'],
  ['router.test.mjs', 'hosted'], ['router.test.mjs', 'plain'],
  ['copy-pages.test.mjs'],
  ['site-views.test.mjs'],
  ['ops.test.mjs'],
  ['pages.smoke.mjs'],
];
let pass = 0, fail = 0, pending = 0, broken = 0;
for (const [file, layout] of runs) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(here, file)], {
    encoding: 'utf8', env: { ...process.env, ...(layout ? { FS_LAYOUT: layout } : {}) }, maxBuffer: 1 << 24,
  });
  const m = /(\d+) passed, (\d+) failed, (\d+) pending\s*$/.exec(r.stdout || '');
  const label = file + (layout ? ` (${layout})` : '');
  if (!m) {
    broken++;
    console.log(`BROKEN ${label}\n${r.stdout}\n${r.stderr}`);
    continue;
  }
  pass += +m[1]; fail += +m[2]; pending += +m[3];
  const failures = (r.stdout.match(/^FAIL .*$/gm) || []).join('\n');
  console.log(`${+m[2] || r.status ? 'FAIL' : 'ok  '} ${label.padEnd(36)} ${m[1]} passed, ${m[2]} failed, ${m[3]} pending  ${Date.now() - t0} ms`);
  if (failures) console.log(failures);
  if (r.status && !+m[2]) { broken++; console.log(r.stderr); }
}
console.log(`\n${pass} passed, ${fail} failed, ${pending} pending${broken ? `, ${broken} broken` : ''}`);
process.exit(fail || broken ? 1 : 0);
