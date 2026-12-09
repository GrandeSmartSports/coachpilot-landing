#!/usr/bin/env node
// The local preview of Fields (the board side of the field scheduler). Nothing live: an in-memory database loaded
// by the fields import from the ops files, the fs-api router run by Node 24, a fake league mailbox, the page.
//
//   node scripts/fs-preview.mjs [--port 8787]
//
// Then open http://127.0.0.1:8787/fields/league/ and sign in as scheduler@blslittleleague.org (or the test accounts
// crew.test@example.org and viewer.test@example.org). The code prints here; nothing is emailed. Ctrl-C ends it and
// the database is gone.
import { startPreview } from '../fs/lib/preview.mjs';

const i = process.argv.indexOf('--port');
const port = i > 0 ? Number(process.argv[i + 1]) : 8787;
const p = await startPreview({ port, log: true });
console.log(`\nFields preview: ${p.url}`);
console.log('Sign in as scheduler@blslittleleague.org, crew.test@example.org or viewer.test@example.org.');
console.log('Codes print below as "[fake mail]"; nothing is sent.\n');
const show = p.mail.send;
p.mail.send = async (m) => { const r = await show(m); const c = /\b(\d{6})\b/.exec(m.subject); if (c) console.log(`  code for ${m.to[0]}: ${c[1]}`); return r; };
process.on('SIGINT', async () => { await p.close(); process.exit(0); });
