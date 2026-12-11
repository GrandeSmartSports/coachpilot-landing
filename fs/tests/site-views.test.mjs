// The sites' aerial pictures (fields/league/sites/, listed in fields/league/js/aerial.js) and the Directions link.
// Part 1 runs anywhere: every listed picture is there in all three sizes and is a real JPEG of the right size, small
// enough for a weak signal, nothing else sits in the folder, each credit line is the source's own, and Directions is
// built from the address. Part 2 runs only on the Mac with the ops files: every site in use has its checked picture
// (byte for byte) unless its picture was not checked, which is then left off; and each parking line reads short.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { FS_DIR } from '../lib/runner.mjs';
import { OPS_SOURCES } from '../lib/import-fields.mjs';
import { reporter } from './lib.mjs';

const rep = reporter('site pictures and directions');
const ok = rep.ok;
const ROOT = join(FS_DIR, '..');
const DIR = join(ROOT, 'fields/league/sites');
const src = readFileSync(join(ROOT, 'fields/league/js/aerial.js'), 'utf8');
const taken = Object.fromEntries([...src.slice(src.indexOf('const TAKEN'), src.indexOf('};', src.indexOf('const TAKEN')))
  .matchAll(/'([a-z0-9-]+)': '([^']+)'/g)].map((m) => [m[1], m[2]]));
const keys = Object.keys(taken);

// A JPEG's width and height, from its first frame header.
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

ok(`the picture list names sites (${keys.length})`, keys.length >= 1 && keys.every((k) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(k)));
const files = readdirSync(DIR).sort();
ok('the folder holds exactly the listed pictures, full, small and thumb, nothing else',
  JSON.stringify(files) === JSON.stringify(keys.flatMap((k) => [`${k}-small.jpg`, `${k}-thumb.jpg`, `${k}.jpg`]).sort()), JSON.stringify(files));
let sized = 0, small = 0, thumbs = 0;
for (const k of keys) {
  const full = existsSync(join(DIR, `${k}.jpg`)) && jpegSize(readFileSync(join(DIR, `${k}.jpg`)));
  const sm = existsSync(join(DIR, `${k}-small.jpg`)) && jpegSize(readFileSync(join(DIR, `${k}-small.jpg`)));
  const th = existsSync(join(DIR, `${k}-thumb.jpg`)) && jpegSize(readFileSync(join(DIR, `${k}-thumb.jpg`)));
  if (full && full.w === 1200 && full.h === 900) sized++;
  if (sm && sm.w === 480 && sm.h === 360) small++;
  if (th && th.w === 160 && th.h === 120) thumbs++;
}
ok('every full picture is a JPEG, 1200 by 900', sized === keys.length, `${sized} of ${keys.length}`);
ok('every small picture is a JPEG, 480 by 360', small === keys.length, `${small} of ${keys.length}`);
ok('every list thumb is a JPEG, 160 by 120', thumbs === keys.length, `${thumbs} of ${keys.length}`);
ok('each picture stays small enough for a phone (full under 450 KB, small under 120 KB)', keys.every((k) =>
  readFileSync(join(DIR, `${k}.jpg`)).length < 450e3 && readFileSync(join(DIR, `${k}-small.jpg`)).length < 120e3));
const thumbBytes = keys.map((k) => readFileSync(join(DIR, `${k}-thumb.jpg`)).length);
ok('each list thumb stays tiny (under 12 KB; a list of every site under 250 KB)', thumbBytes.every((n) => n < 12e3)
  && thumbBytes.reduce((a, n) => a + n, 0) < 250e3, JSON.stringify(thumbBytes));
ok('list rows load the thumb (160 by 120), not the small picture', /src="\$\{esc\(a\.thumb\)\}"[^>]*width="160" height="120"/.test(src)
  && !/class="thumb" src="\$\{esc\(a\.small\)\}"/.test(src));
ok('each credit line names the source, when it was flown and that it is public domain',
  /`Aerial image: USDA National Agriculture Imagery Program \(NAIP\), \$\{when\}\. Public domain\.`/.test(src)
  && Object.values(taken).every((w) => /^(August )?2023$/.test(w)));

// The page's own helpers, loaded as the browser loads them (ui.js imports nothing).
const ui = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(join(ROOT, 'fields/league/js/ui.js'))).toString('base64'));
const addr = '7203 West Tapps Hwy E, Bonney Lake, WA 98391';
ok('Directions: built from the address, for the phone\'s maps app',
  ui.directionsUrl(addr) === 'https://www.google.com/maps/dir/?api=1&destination=7203%20West%20Tapps%20Hwy%20E%2C%20Bonney%20Lake%2C%20WA%2098391');
ok('Directions: a corner and odd characters are carried whole', ui.directionsUrl(' Village Pkwy E at 190th Ave E & #2 ')
  === 'https://www.google.com/maps/dir/?api=1&destination=Village%20Pkwy%20E%20at%20190th%20Ave%20E%20%26%20%232');
const link = ui.directionsLink('1 "Quoted" <Way>');
ok('Directions: one link, opened outside the page, its address escaped', /^<a class="btn small ghost dirs" href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=1%20%22Quoted%22%20%3CWay%3E" target="_blank" rel="noopener noreferrer">/.test(link)
  && />Directions<\/a>$/.test(link), link);
ok('A gate or restrooms nobody knows: "Add" for people who may edit, left out for everyone else',
  /Add/.test(ui.optRow('Restrooms', '', true, 'site')) && ui.optRow('Restrooms', '', false, 'site') === ''
  && /Porta-potty/.test(ui.optRow('Restrooms', 'Porta-potty', false, 'site')));

// ---------- part 2: every site in use has its checked picture (this Mac only) ----------
if (!existsSync(OPS_SOURCES.map) || !existsSync(OPS_SOURCES.locations)) {
  rep.pending('every site in use has a picture', 'the league files are only on the build Mac');
} else {
  const map = JSON.parse(readFileSync(OPS_SOURCES.map, 'utf8'));
  const locs = JSON.parse(readFileSync(OPS_SOURCES.locations, 'utf8')).sites;
  const active = map.sites.filter((s) => s.active !== false).map((s) => s.key);
  const checked = new Set(locs.filter((l) => l.picture_verified === true).map((l) => l.key));
  const without = active.filter((k) => !taken[k]);
  ok(`every site in use has its picture, unless its picture was not checked (${active.length} sites, ${without.length} left off)`,
    without.every((k) => !checked.has(k)) && keys.every((k) => checked.has(k)), JSON.stringify(without));
  ok('a picture not checked against its site is left off (Donald Eismann: the Aug 2023 picture predates the turf)',
    !taken['donald-eismann-elementary'] && locs.some((l) => l.key === 'donald-eismann-elementary' && l.picture_verified === false));
  ok('every picture is of a site in the import map', keys.every((k) => map.sites.some((s) => s.key === k)));
  const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const same = locs.filter((l) => taken[l.key] && sha(l.picture) === sha(join(DIR, `${l.key}.jpg`)) && sha(l.picture_small) === sha(join(DIR, `${l.key}-small.jpg`)));
  ok('each picture in the page is the checked one in the site locations file, byte for byte', same.length === keys.length && checked.size === keys.length,
    `${same.length} of ${keys.length}`);
  ok('each credit line says when its picture was flown, as the site locations file has it',
    locs.filter((l) => taken[l.key]).every((l) => l.credit === `Aerial image: USDA National Agriculture Imagery Program (NAIP), ${taken[l.key]}. Public domain.`));
  const parking = locs.map((l) => [l.key, String(l.parking || '')]);
  ok('each parking line reads short for a phone: under 200 characters, no map-data source, no meters',
    parking.every(([, t]) => t.length < 200 && !/\bOSM\b|OpenStreetMap/.test(t) && !/\d\s*m\b/.test(t)),
    JSON.stringify(parking.filter(([, t]) => t.length >= 200 || /\bOSM\b|\d\s*m\b/.test(t))));
  ok('an address with no street number is written as a corner Google Maps reads ("&", not "at")',
    locs.every((l) => !/ at \d/.test(String(l.address || ''))));
}
rep.done();
