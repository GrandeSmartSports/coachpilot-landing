// BLS Softball Run Book (go.blslittleleague.org/bls/softball/): division age tags match Sports Connect registration.
// 12/10/2026: AA takes league ages 7 to 9 (Sports Connect youngest birthday 12/31/2019, oldest 1/1/2017).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bls', 'softball');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const division = key => {
  const m = html.match(new RegExp(`<div class="division" id="${key}"[^>]*>([\\s\\S]*?)(?=<div class="division" id=|<div class="bar-edit")`));
  assert.ok(m, 'division ' + key + ' not found');
  return m[1];
};
const chips = key => [...division(key).match(/<div class="chips">([\s\S]*?)<\/div>/)[1].matchAll(/<span>([^<]*)<\/span>/g)].map(x => x[1]);

test('five divisions, in tab order', () => {
  assert.deepStrictEqual([...html.matchAll(/<div class="division" id="([^"]+)"/g)].map(m => m[1]), ['minor-b', 'aa', 'minor-a', 'majors', 'juniors']);
});

test('AA age tag says league age 7 to 9, and no old AA ages remain', () => {
  assert.strictEqual(chips('aa')[0], 'League age 7 to 9');
  assert.ok(!html.includes('League age 8 to 10'));
  assert.ok(!html.includes('League age 8 to 9'));
});

test('other division age tags are unchanged', () => {
  assert.strictEqual(chips('minor-b')[0], 'League age 6 to 8');
  assert.strictEqual(chips('juniors')[0], 'League age 13 to 15');
});

test('no long dashes in the page', () => {
  assert.ok(!/[–—]/.test(html));
});

test('every coach sheet PDF exists, and the AA sheet is one page with the new ages', () => {
  for (const k of ['minor-b', 'aa', 'minor-a', 'majors', 'juniors']) assert.ok(fs.statSync(path.join(root, 'sheets', k + '.pdf')).size > 10000, k + '.pdf missing');
  let txt;
  try { txt = execFileSync('pdftotext', ['-q', path.join(root, 'sheets', 'aa.pdf'), '-'], { encoding: 'utf8' }); } catch (e) { return; } // pdftotext not installed: skip the text check
  assert.ok(txt.includes('League age 7 to 9'), 'AA sheet ages');
  assert.ok(!txt.includes('League age 8 to 10'));
  assert.strictEqual((txt.match(/\f/g) || []).length, 1, 'AA sheet should be one page');
});
