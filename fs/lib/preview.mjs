// The local preview: everything on this machine, nothing live.
//   - an in-memory database built from fs/db (the runner) and loaded by the fields import (fs/lib/import-fields.mjs)
//     from the ops files, exactly as the dry run reads them
//   - the fs-api router (supabase/functions/fs-api/core.ts, run by Node 24) over that database, as the API role
//   - a fake league mailbox that keeps every code in memory (and prints it to this terminal)
//   - the board page from fields/league/, served from the repo
// Test accounts live only in memory: the Scheduler (the league's scheduler@ address, as at go live), one fields crew
// account and one board viewer account on made-up addresses.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, normalize, extname } from 'node:path';
import { homedir } from 'node:os';
import { memoryDb, pgliteDriver, up, FS_DIR } from './runner.mjs';
import { pgliteRpc } from './pglite-rpc.mjs';
import { loadFunction } from './ts-functions.mjs';

const ROOT = join(FS_DIR, '..');
const OPS = join(homedir(), 'Workspace', 'ops');
export const SOURCES = {
  master: join(OPS, 'bls-fields/master-plan-2026-12/fields-master.json'),
  requests: join(OPS, 'bls-fmx/recheck-2026-12-06/live-export-requests-from-2027-01-01.csv'),
  occurrences: join(OPS, 'bls-fmx/recheck-2026-12-06/live-export-occurrences-2027-01-01-to-2027-07-31.csv'),
  insurance: join(OPS, 'bls-volunteers/datacenter/dc-insurance-2026-12-09.json'),
  map: join(OPS, 'bls-field-command/plan-2026-12-05/preseason-import-map.json'),
};
export const TEST_PEOPLE = [
  { key: 'crew', name: 'Crew Test', email: 'crew.test@example.org', role: 'fields_crew' },
  { key: 'viewer', name: 'Viewer Test', email: 'viewer.test@example.org', role: 'viewer' },
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SERVED = ['/fields/league/', '/bls/assets/'];

export async function buildPreviewDb({ apiRole = 'fs_api_caller', sources = SOURCES, log = () => {} } = {}) {
  for (const [k, p] of Object.entries(sources)) if (!existsSync(p)) throw new Error(`preview needs the ops files (${k}: ${p})`);
  const pg = await memoryDb({ layout: 'hosted', apiRole });
  const driver = pgliteDriver(pg);
  await up(driver, { apiRole });
  const imp = await import('./import-fields.mjs');
  const model = imp.buildModel(imp.loadSources(sources));
  const rep = await imp.applyImport(driver, model);
  log(`import: ${rep.changes ?? ''} rows added or filled`);
  const q = async (s, p = []) => (await pg.query(s, p)).rows;
  const sched = (await q('select id from fs.people where lower(email::text) = lower($1)', [model.person.email]))[0].id;
  await q(`insert into fs.roles (person_id, role) values ($1,'scheduler') on conflict do nothing`, [sched]);
  await q(`update fs.people set is_tester = true where id = $1`, [sched]);
  const people = { scheduler: { id: sched, email: model.person.email } };
  for (const t of TEST_PEOPLE) {
    const id = (await q('insert into fs.people (name, email, is_tester) values ($1,$2,true) returning id', [t.name, t.email]))[0].id;
    await q('insert into fs.roles (person_id, role) values ($1,$2)', [id, t.role]);
    people[t.key] = { id, email: t.email };
  }
  await q(`insert into fs.log (via, action, subject) values ('setup','preview_people','scheduler, crew test, viewer test')`);
  return { pg, people, model };
}

export async function startPreview({ port = 8787, host = '127.0.0.1', apiRole = 'fs_api_caller', quiet = false, sources } = {}) {
  const log = quiet ? () => {} : (l) => console.log(l);
  const { pg, people } = await buildPreviewDb({ apiRole, sources, log });
  const { makeHandler } = await loadFunction('fs-api/core.ts');
  const { fakeMail } = await loadFunction('fs-api/fake-mail.ts');
  const mail = fakeMail('scheduler@blslittleleague.org');
  const send = mail.send;
  mail.send = async (m) => {
    const r = await send(m);
    log(`[fake mail] to ${m.to.join(', ')}: ${m.subject}`);
    return r;
  };
  const handle = makeHandler({ rpc: pgliteRpc(pg, apiRole), mail, log });

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}`);
      if (url.pathname === '/functions/v1/fs-api') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const r = await handle(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (url.pathname === '/__fake-mail/last') {                 // the preview's own mailbox: newest code for an address
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ code: mail.lastCode(url.searchParams.get('to') || '') }));
      }
      if (url.pathname === '/' || url.pathname === '/fields/league') { res.writeHead(302, { location: '/fields/league/' }); return res.end(); }
      let path = decodeURIComponent(url.pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(ROOT, path));
      if (!SERVED.some((p) => path.startsWith(p)) || !file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); return res.end('not here'); }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(500); res.end('preview error');
      log(`[preview] ${e.message}`);
    }
  });
  await new Promise((r) => server.listen(port, host, r));
  const url = `http://${host}:${server.address().port}/fields/league/`;
  return { url, server, pg, mail, people, close: async () => { await new Promise((r) => server.close(r)); await pg.close(); } };
}
