// BLDPhotoRows (17 Dec 2026, M16): the staff outbox line's photo rows. 18 Dec 2026: a photo kept aside by the device (its record
// not saved, or not joined to a record) is named for what happened, never as removed; Remove and its count stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const R = createRequire(import.meta.url)('../photo-rows.js');
function fake() {
  const mk = (tag) => ({ tag, kids: [], attrs: {}, textContent: '', appendChild(c) { this.kids.push(c); }, setAttribute(k, v) { this.attrs[k] = v; } });
  const box = mk('box');
  const el = (d, tag, cls, text) => { const e = mk(tag); e.textContent = text || ''; return e; };
  const btn = (d, text, q, fn) => { const e = mk('button'); e.textContent = text; e.click = fn; return e; };
  const lines = () => box.kids.map((r) => r.kids[0]);
  return { box, el, btn, lines };
}
const now = () => new Date().toISOString();

test('the outbox line names photos kept aside as not sent or not joined, never as removed; Remove and its count stay exact @regression', () => {
  const f = fake(), undone = [];
  const jobs = [
    { id: 'a', aside: now(), why: 'removed' }, { id: 'b', aside: now() },          // removed by the person (b: before why was kept)
    { id: 'c', aside: now(), why: 'not sent' }, { id: 'd', aside: now(), why: 'no row' }, { id: 'e', aside: now(), why: 'no row' },
    { id: 'w', label: 'H1' }
  ];
  const po = { jobs: () => jobs, asideList: () => jobs.filter((j) => j.aside), aside: () => {}, undoAside: (id) => undone.push(id || 'all') };
  R.draw({}, f.box, po, f.el, f.btn);
  const t = f.lines().map((p) => p.textContent);
  assert.deepEqual(t, [
    'Photo waiting: H1. Kept on this device.',
    '1 photo not sent: the record was not saved. Kept aside on this device.',
    '2 photos not joined to a record. Kept aside on this device.',
    '2 photos removed: kept aside on this device, not sent.'
  ]);
  assert.equal(f.lines()[3].attrs['data-outbox-photo-aside'], '2');   // only the person's removals
  assert.equal(f.box.kids[1].kids.length, 1);                        // not sent: no Try again (it moves on when its save is sent again)
  f.box.kids[2].kids[1].click();                                     // Try again on the not joined ones
  assert.deepEqual(undone, ['d', 'e']);
  f.box.kids[3].kids[1].click();                                     // Undo on the removed line: as before
  assert.deepEqual(undone, ['d', 'e', 'all']);
});
