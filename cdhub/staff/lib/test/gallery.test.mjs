// The shared Photos list (4 Dec 2026): the dog card, item cards and Breed Better draw one list from BLDPhotos rows through
// an adapter, so a page with no hub can show and change photos too. Invented rows only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.BLDPhotos = require('../photos.js');
const G = require('../gallery.js');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const A = { esc, photoId: (d) => (/^DRIVE\w+$/.test(String(d || '')) ? d : ''), dateText: (iso) => iso, fileName: (n) => n || '' };
const main = { id: 'fil-1', kind: 'photo', drive_file_id: 'DRIVEaa01', link_id: 'lm1', taken_on: '2026-06-02' };
const two = { id: 'fil-2', kind: 'photo', drive_file_id: 'DRIVEbb02', link_id: 'lg2', taken_on: '2026-01-01' };
const ph = { main, gallery: [two], ended: [] };

test('dog list: the main photo is listed too and marked Main; Select, Sort, the tick, crop and remove marks; Take and Choose', () => {
  const h = G.html({ id: 'sub-a', table: 'subject' }, ph, A, { dog: true });
  assert.match(h, /^<details class="dcs gal" data-k="gallery" data-dog="sub-a" data-gal-table="subject">/);
  assert.match(h, /<span class="dcs-name">Photos<\/span> <b>2<\/b>/);
  assert.match(h, /data-file="fil-1"[^]*data-k="main">Main/);
  assert.match(h, /data-gal-main="fil-2"/);
  assert.doesNotMatch(h, /data-gal-main="fil-1"/);
  for (const k of ['data-gal-select', 'data-photo-sort', 'data-gal-pick', 'data-gal-edit', 'data-gal-take', 'data-gal-choose']) assert.ok(h.includes(k), k);
});

test('a dog with no photos: nothing, unless kept; kept shows Take and Choose and no Select', () => {
  const none = { main: null, gallery: [], ended: [] };
  assert.equal(G.html({ id: 'sub-a', table: 'subject' }, none, A, { dog: true }), '');
  const h = G.html({ id: 'sub-a', table: 'subject' }, none, A, { dog: true, keep: true });
  assert.match(h, /data-gal-keep/);
  assert.match(h, /<span class="dcs-name">Photos<\/span> <b>0<\/b>/);
  assert.ok(h.includes('data-gal-take') && h.includes('data-gal-choose'));
  assert.ok(!h.includes('data-gal-select'));
});

test('basic (a page with no hub): only Make main and remove, no Select, Sort, tick or crop; canAdd false hides Take and Choose', () => {
  const h = G.html({ id: 'sub-a', table: 'subject' }, ph, Object.assign({ canAdd: () => false }, A), { dog: true, basic: true });
  assert.ok(h.includes('data-gal-main="fil-2"') && h.includes('data-gal-end="lg2"'));
  for (const k of ['data-gal-select', 'data-photo-sort', 'data-gal-pick', 'data-gal-edit', 'data-gal-take', 'data-gal-choose']) assert.ok(!h.includes(k), k);
});

test('item: a web link keeps only safe addresses; dates hidden when the adapter says so; names escaped', () => {
  assert.equal(G.item({ id: 'f', kind: 'link', url: 'javascript:alert(1)', link_id: 'l' }, '', true, false, true, A), '');
  const li = G.item({ id: 'f', kind: 'link', url: 'https://example.com/a', name: '<b>x</b>', link_id: 'l' }, '', false, false, true, A);
  assert.ok(li.includes('&lt;b&gt;x&lt;/b&gt;') && !li.includes('data-k="photo-date"'));
  assert.equal(G.mainId(ph, true), 'fil-1');
  assert.equal(G.mainId({ main: null, gallery: [two] }, false), 'fil-2');
});
