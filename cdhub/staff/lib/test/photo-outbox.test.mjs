// BLDPhotoOutbox (4 Dec 2026, job evidence photos: "never lose the tap"). A photo waits for a save kept on the phone, then is
// kept once (file_add) and joined to every row that save made (link_add, role evidence). Memory only here (no IndexedDB).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const B = createRequire(import.meta.url)('../photo-outbox.js');
function sender(answers) {
  const calls = [];
  return { calls, send: {
    fileAdd: async (f, rid) => { calls.push(['file', rid]); return answers.file ? answers.file(calls) : { ok: true, id: 'file-1' }; },
    linkAdd: async (f, rid) => { calls.push(['link', f.from_id, rid, f.role, f.to_id]); return answers.link ? answers.link(f) : { ok: true, id: 'lnk' }; }
  } };
}
const store = () => { const m = {}; return { getItem: (k) => m[k] || null, setItem: (k, v) => { m[k] = v; } }; };

test('a photo for rows saved now is kept once and joined to each row, then leaves the box', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send });
  await box.add({ ids: ['chk-1', 'chk-2'], date: '2026-12-04', file: { kind: 'photo' } });
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-1'], ['link', 'chk-2']]);
  assert.ok(s.calls.slice(1).every((c) => c[3] === 'evidence' && c[4] === 'file-1'));
  assert.equal(box.count(), 0);
});

test('a photo for a save kept on the phone waits, then joins the rows once that save is delivered', async () => {
  const s = sender({}), kept = new Set(['rid-1']);
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r) });
  await box.add({ rids: ['rid-1'], date: '2026-12-04', file: { kind: 'photo' } });
  assert.equal(s.calls.length, 0);          // nothing sent while the save waits
  assert.equal(box.count(), 1);              // still kept
  kept.delete('rid-1'); box.ridSaved('rid-1', ['chk-9']);
  await box.run();
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-9']]);
  assert.equal(box.count(), 0);
});

test('no answer keeps the photo; the next try re-uses the kept file and the same request ids; a repeat link counts', async () => {
  let fail = true;
  const s = sender({ link: () => (fail ? { ok: false, code: 'NETWORK', kept: false } : { ok: false, code: 'DUPLICATE' }) });
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send });
  await box.add({ ids: ['chk-1'], file: {} });
  assert.equal(box.count(), 1);
  const firstLink = s.calls.find((c) => c[0] === 'link')[2];
  fail = false; await box.run();
  assert.equal(s.calls.filter((c) => c[0] === 'file').length, 1);   // the file is not sent twice
  const links = s.calls.filter((c) => c[0] === 'link').map((c) => c[2]);
  assert.deepEqual(links, [firstLink, firstLink]);
  assert.equal(box.count(), 0);
});

// 18 Dec 2026 ("nothing lost silently", the owner 17 Dec 2026): this photo used to be deleted. It is now kept aside, why 'no row'.
test('a save that left the box with no row id and no fields to find it by: its photo is kept aside as no row, never deleted @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false });
  await box.add({ rids: ['rid-gone'], file: {} });
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.deepEqual(box.jobs()[0].rids, ['rid-gone']);   // its save stays named with it
});

test('a photo for a save waiting for approval waits for its row, joins it once approved, and is never let go while it waits', async () => {
  const s = sender({});
  let approved = false;
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, awaitMs: 0, rowThere: async (table, id) => (approved ? id === 'chk-q' : false) });
  await box.add({ awaits: [{ table: 'check_log', id: 'chk-q', day: '2026-12-04' }], date: '2026-12-04', file: {} });
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1); assert.equal(box.awaiting(), 1);
  await box.run(); await box.run();                       // still not approved (or rejected): kept, never dropped
  assert.equal(box.count(), 1);
  approved = true; await box.run();
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-q']]);
  assert.equal(box.count(), 0);
});

test('a photo picked before Done is held: nothing sent, never let go; release gives it the rows and it is joined; drop takes one out', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false });
  const a = await box.add({ hold: true, key: 'job-a|site', thumb: 'data:x', date: '2026-12-08', file: { kind: 'photo' } });
  const b = await box.add({ hold: true, key: 'job-a|site', date: '2026-12-08', file: { kind: 'photo' } });
  await box.add({ hold: true, key: 'job-b|site', date: '2026-12-08', file: { kind: 'photo' } });
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 3);              // held, not let go (no ids, no saves waiting)
  assert.equal(a.thumb, 'data:x');
  await box.drop(b.id);
  assert.equal(box.count(), 2);
  await box.release('job-a|site', { ids: ['chk-1'] });
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-1']]);
  assert.equal(box.count(), 1);              // job-b's photo still held
  assert.ok(box.jobs()[0].hold);
});

// Remove / Undo (17 Dec 2026, M16): set aside on this phone, never sent and never dropped; Undo sends it on.
test('a photo set aside is kept and never sent; Undo puts it back and it is sent @regression', async () => {
  const s = sender({}), kept = new Set(['rid-9']);
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r) });
  const j = await box.add({ rids: ['rid-9'], date: '2026-12-17', file: { kind: 'photo' }, label: 'H1 · Morning' });
  assert.equal(j.label, 'H1 · Morning');
  box.aside(j.id);
  assert.equal(box.asideList().length, 1);
  kept.delete('rid-9'); box.ridSaved('rid-9', ['rdg-9']);
  await box.run();
  assert.equal(s.calls.length, 0);            // set aside: nothing sent
  assert.equal(box.count(), 1);               // and kept
  await box.undoAside();
  assert.deepEqual(s.calls.map((c) => c[0]), ['file', 'link']);
  assert.equal(s.calls[1][1], 'rdg-9');
  assert.equal(box.count(), 0);
});

test('Remove while a photo is sending: its link is not sent and it stays kept aside @regression', async () => {
  let box;
  const s = sender({ file: () => { box.jobs()[0] && box.aside(box.jobs()[0].id); return { ok: true, id: 'file-1' }; } });
  box = B.create({ indexedDB: null, localStorage: store(), send: s.send });
  await box.add({ ids: ['rdg-1'], date: '2026-12-17', file: { kind: 'photo' } });
  assert.deepEqual(s.calls.map((c) => c[0]), ['file']);   // the file went; no link after Remove
  assert.equal(box.count(), 1);
  assert.equal(box.asideList().length, 1);
});

test('one shared box per page: Jobs, Temps and the outbox line get the same box, with one delivery listener @regression', async () => {
  const delivered = [], has = new Set(['rid-t']);
  const save = { outbox: { has: (r) => has.has(r), onDelivered: (fn) => delivered.push(fn) }, act: async () => ({ ok: true, id: 'file-1' }), linkAdd: async () => ({ ok: true, id: 'lnk' }), read: async () => ({ ok: true, rows: [] }) };
  const fresh = createRequire(import.meta.url);
  delete fresh.cache[fresh.resolve('../photo-outbox.js')];
  const C = fresh('../photo-outbox.js');
  const a = C.shared(save), b = C.shared(save);
  assert.equal(a, b);                          // the same box for Jobs, Temps and the outbox line
  assert.equal(delivered.length, 1);
});

// Bugbot on PR 1499: a reading's save can leave the box with no row id known to the photo (delivered before the photo was
// added, found in the records, a duplicate, or an answer with no id). A photo that knows its row's fields finds the row.
test('a reading photo whose save left the box with no row id finds its row by the fields and is joined, not let go @regression', async () => {
  const s = sender({}), asked = [];
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false,
    findRow: async (t, m, d) => { asked.push([t, m.area_id, d]); return 'rdg-9'; } });
  await box.add({ fromTable: 'area_reading', rids: ['rid-1'], match: { area_id: 'area-1', period_start: '2026-12-17T00:00:00Z' }, date: '2026-12-17', file: {} });
  assert.deepEqual(asked, [['area_reading', 'area-1', '2026-12-17']]);
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'rdg-9']]);
  assert.equal(box.count(), 0);
});

test('a delivered reading answer with no row id never lets its waiting photo go; it stays until its row is found @regression', async () => {
  const s = sender({}), kept = new Set(['rid-1']);
  let row = null;
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r), awaitMs: 0, findRow: async () => row });
  await box.add({ fromTable: 'area_reading', rids: ['rid-1'], match: { area_id: 'area-1' }, date: '2026-12-17', file: {} });
  kept.delete('rid-1'); box.ridSaved('rid-1', []);
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);              // not found yet: kept, never let go
  row = 'rdg-3'; await box.run();
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'rdg-3']]);
  assert.equal(box.count(), 0);
});

// Bugbot on PR 1499, round 2. A fresh copy of the file per test: shared() keeps one box per page.
function freshShared(save) {
  globalThis.localStorage = store();   // the page's own store: where delivered saves are noted for their photos
  const fresh = createRequire(import.meta.url);
  delete fresh.cache[fresh.resolve('../photo-outbox.js')];
  return fresh('../photo-outbox.js').shared(save);
}
test('the row lookup matches a period start read back as shown (day and hour), not only the time the page sent @regression', async () => {
  const links = [];
  const save = { outbox: { has: () => false, onDelivered: () => {} }, act: async () => ({ ok: true, id: 'file-1' }),
    linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; },
    read: async () => ({ ok: true, rows: [{ id: 'rdg-7', area_id: 'area-1', thermometer_id: 'thm-1', period_start: '2026-07-17 12:00' }] }) };   // summer: the page sent +01:00
  const box = freshShared(save);
  await box.ready;
  await box.add({ fromTable: 'area_reading', rids: ['rid-1'], match: { area_id: 'area-1', period_start: '2026-07-17T12:00:00+01:00', thermometer_id: 'thm-1' }, date: '2026-07-17', file: {} });
  assert.deepEqual(links, ['rdg-7']);
  assert.equal(box.count(), 0);
});
test('a kept reading delivered as queued for approval: its photo waits for that row and is not linked before it is in the records @regression', async () => {
  let deliver = null, rows = [];
  const links = [], has = new Set(['rid-q']);
  const save = { outbox: { has: (r) => has.has(r), onDelivered: (fn) => { deliver = fn; } }, act: async () => ({ ok: true, id: 'file-1' }),
    linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; }, read: async () => ({ ok: true, rows }) };
  const box = freshShared(save);
  await box.ready;
  await box.add({ fromTable: 'area_reading', rids: ['rid-q'], match: { area_id: 'area-1' }, date: '2026-11-17', file: {} });
  has.delete('rid-q');
  deliver({ id: 'rid-q', body: { table: 'area_reading' } }, { ok: true, result: { status: 'queued', id: 'rdg-q' } });
  await box.run();
  assert.deepEqual(links, []);                 // not in the records yet: no link
  assert.equal(box.count(), 1);
  rows = [{ id: 'rdg-q', area_id: 'area-1' }];   // the owner approves
  box.jobs().forEach((j) => { j.checkedAt = 0; });
  await box.run();
  assert.deepEqual(links, ['rdg-q']);
  assert.equal(box.count(), 0);
});
test('a reading save refused or removed in the save outbox: its photo is kept aside, never joined to another reading of that slot, and goes on if that save is sent again @regression', async () => {
  let deliver = null;
  const links = [], refused = [{ id: 'rid-r' }];
  const save = { outbox: { has: () => false, refused: () => refused, aside: () => [], onDelivered: (fn) => { deliver = fn; } }, act: async () => ({ ok: true, id: 'file-1' }),
    linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; },
    read: async () => ({ ok: true, rows: [{ id: 'rdg-other', area_id: 'area-1' }] }) };   // someone else's reading of the same slot
  const box = freshShared(save);
  await box.ready;
  await box.add({ fromTable: 'area_reading', rids: ['rid-r'], match: { area_id: 'area-1' }, date: '2026-11-17', file: {} });
  await box.run();
  assert.deepEqual(links, []);
  assert.equal(box.count(), 1);
  assert.ok(box.asideList().length === 1);     // kept aside on this device, never dropped
  refused.length = 0;                          // sent again from the refused list, and saved
  deliver({ id: 'rid-r', body: { table: 'area_reading' } }, { ok: true, result: { status: 'saved', id: 'rdg-mine' } });
  await box.run();
  assert.deepEqual(links, ['rdg-mine']);
  assert.equal(box.count(), 0);
});
test('a job photo added after its save was delivered as queued with several rows waits for every row and joins each once approved @regression', async () => {
  let deliver = null, rows = [];
  const links = [];
  const save = { outbox: { has: () => false, refused: () => [], aside: () => [], onDelivered: (fn) => { deliver = fn; } }, act: async () => ({ ok: true, id: 'file-1' }),
    linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; }, read: async () => ({ ok: true, rows }) };
  const box = freshShared(save);
  await box.ready;
  deliver({ id: 'rid-j', body: { table: 'check_log' } }, { ok: true, result: { status: 'queued', id: 'chk-a', ids: ['chk-a', 'chk-b'] } });
  await box.add({ fromTable: 'check_log', rids: ['rid-j'], date: '2026-11-17', file: {} });   // no match: a job photo
  assert.deepEqual(links, []);                 // not in the records yet
  assert.equal(box.count(), 1);                // kept, not let go
  rows = [{ id: 'chk-a' }, { id: 'chk-b' }];   // the owner approves
  box.jobs().forEach((j) => { j.checkedAt = 0; });
  await box.run();
  assert.deepEqual(links.sort(), ['chk-a', 'chk-b']);
  assert.equal(box.count(), 0);
});
test('a save seen as removed stays not sent for its photo after the save outbox stops listing it, and a photo the person removed stays removed @regression', async () => {
  let deliver = null;
  const links = [], removed = [{ id: 'rid-x' }];
  const save = { outbox: { has: () => false, refused: () => [], aside: () => removed, onDelivered: (fn) => { deliver = fn; } }, act: async () => ({ ok: true, id: 'file-1' }),
    linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; },
    read: async () => ({ ok: true, rows: [{ id: 'rdg-later', area_id: 'area-1' }] }) };   // a later reading of that slot
  const box = freshShared(save);
  await box.ready;
  await box.add({ fromTable: 'area_reading', rids: ['rid-x'], match: { area_id: 'area-1' }, date: '2026-11-17', file: {} });
  await box.run();
  removed.length = 0;                          // past 8 days, or covered: no longer listed
  box.undoAside(box.jobs()[0].id);
  await box.run();
  assert.deepEqual(links, []);                 // never joined to the later reading
  assert.equal(box.count(), 1);
  const id = box.jobs()[0].id;
  box.undoAside(id); box.aside(id);            // the person removes it themselves
  deliver({ id: 'rid-x', body: { table: 'area_reading' } }, { ok: true, result: { status: 'saved', id: 'rdg-mine' } });
  await box.run();
  assert.deepEqual(links, []);                 // their Remove is kept: only their Undo sends it
  assert.equal(box.asideList().length, 1);
  box.undoAside(id); await box.run();
  assert.deepEqual(links, ['rdg-mine']);
});

// No row (18 Dec 2026, "nothing lost silently", the owner 17 Dec 2026): a photo with no row id, no save waiting and no fields
// to find its row by used to be deleted. It is kept aside on this device (why 'no row'), named, and only Undo or Remove moves it.
test('a photo with no row id, no save and nothing waiting stays kept aside as no row, counted and listed, never deleted @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false });
  await box.add({ date: '2026-12-18', file: { kind: 'photo' } });
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);
  assert.equal(box.asideList().length, 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.ok(box.jobs()[0].aside);
});

test('a kept save delivered as queued with no pending id: a photo with no fields is kept aside as no row, never deleted or joined to another row @regression', async () => {
  const s = sender({}), kept = new Set(['rid-q']), asked = [];
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r), awaitMs: 0,
    findRow: async () => { asked.push(1); return 'chk-other'; }, rowThere: async () => true });
  await box.add({ rids: ['rid-q'], date: '2026-12-18', file: { kind: 'photo' } });
  kept.delete('rid-q');
  await box.ridQueued('rid-q', 'check_log', []);
  await box.run();
  assert.equal(s.calls.length, 0);             // never joined to another row
  assert.deepEqual(asked, []);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.equal(box.asideList().length, 1);
});

test('the note of a delivered save could not be kept on this device: its photo is kept aside as no row, a later delivery does not take it out, and Undo joins its own row only @regression', async () => {
  const s = sender({}), kept = new Set(['rid-1']), m = {};
  let full = true;
  const ls = { getItem: (k) => m[k] || null, setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); m[k] = v; } };
  const box = B.create({ indexedDB: null, localStorage: ls, send: s.send, inBox: (r) => kept.has(r), notSent: () => false });
  await box.add({ rids: ['rid-1'], date: '2026-12-18', file: { kind: 'photo' } });
  kept.delete('rid-1'); box.ridSaved('rid-1', ['chk-1']);   // the note of its row is lost (setItem throws)
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);                // kept, not dropped
  assert.equal(box.jobs()[0].why, 'no row');
  box.jobs()[0].ns = { 'rid-1': 1 };          // even marked as a save not sent, unhold clears only why 'not sent'
  full = false; box.ridSaved('rid-1', ['chk-1']);   // delivered again: its row is noted now
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.equal(box.asideList().length, 1);
  await box.undoAside();                       // the person's Undo: it joins its own row
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-1']]);
  assert.equal(box.count(), 0);
});

test('a no row photo the person removes stays removed until their Undo @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false });
  const j = await box.add({ rids: ['rid-gone'], file: {} });
  box.aside(j.id);
  assert.equal(box.jobs()[0].why, 'removed');
  await box.run();
  assert.equal(box.jobs()[0].why, 'removed');
  assert.equal(box.count(), 1);
});

test('a save delivered with a note on this device but no row id in its answer: its photo is kept aside as no row, never deleted @regression', async () => {
  const s = sender({}), ls = store();
  ls.setItem('staff-photo-outbox.rids', JSON.stringify({ 'rid-e': { ids: [], at: Date.now() } }));
  const box = B.create({ indexedDB: null, localStorage: ls, send: s.send, inBox: () => false, notSent: () => false });
  await box.add({ rids: ['rid-e'], date: '2026-12-18', file: { kind: 'photo' } });
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.deepEqual(box.jobs()[0].rids, ['rid-e']);
});

test('Undo on a no row photo with still no row to join: the next run puts it aside again, never deletes it @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false });
  await box.add({ rids: ['rid-gone'], date: '2026-12-18', file: { kind: 'photo' } });
  assert.equal(box.jobs()[0].why, 'no row');
  await box.undoAside();
  await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.equal(box.asideList().length, 1);
});

test('a photo with a row saved now and a save whose row is not known: joined to its known row, then kept aside as no row with that save; Undo joins its own row once noted, never twice @regression', async () => {
  const s = sender({}), ls = store();
  const box = B.create({ indexedDB: null, localStorage: ls, send: s.send, inBox: () => false, notSent: () => false,
    findRow: async () => 'chk-other', rowThere: async () => true });
  await box.add({ ids: ['chk-1'], rids: ['rid-lost'], date: '2026-12-18', file: { kind: 'photo' } });
  await box.run();
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-1']);   // its known row, no other
  assert.equal(box.count(), 1);              // kept, not deleted
  assert.equal(box.jobs()[0].why, 'no row');
  assert.deepEqual(box.jobs()[0].lost, ['rid-lost']);
  await box.undoAside();                     // Undo with still no note: aside again, chk-1 not linked twice
  await box.run();
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-1']);
  ls.setItem('staff-photo-outbox.rids', JSON.stringify({ 'rid-lost': { ids: ['chk-2'], at: Date.now() } }));   // its save noted now
  await box.undoAside();
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-1', 'chk-2']);
  assert.equal(s.calls.filter((c) => c[0] === 'file').length, 1);   // the file kept once
  assert.equal(box.count(), 0);
});

test('a photo waiting for an approved row and a save whose row is not known: joined once approved, then kept aside as no row, never deleted @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: () => false, awaitMs: 0, rowThere: async () => true });
  await box.add({ rids: ['rid-lost'], awaits: [{ table: 'check_log', id: 'chk-q', day: '2026-12-18' }], date: '2026-12-18', file: {} });
  await box.run();
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-q']);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
});

// 18 Dec 2026 (Bugbot, PR 1504): a kept save delivered as queued with no pending id, for a photo with other rows: the photo
// joined those rows and was deleted, so the queued record never got it. It now keeps that save and is kept aside after joining.
test('a kept save delivered as queued with no pending id, for a photo with another row: joined to that row, then kept aside as no row, never deleted @regression', async () => {
  const s = sender({}), kept = new Set(['rid-q']);
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r) });
  await box.add({ ids: ['chk-1'], rids: ['rid-q'], file: {} });
  assert.equal(box.count(), 1);                                      // joined to chk-1, still waits for the kept save
  kept.delete('rid-q'); await box.ridQueued('rid-q', 'check_log', []);
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-1']);
  assert.equal(box.count(), 1);
  assert.equal(box.jobs()[0].why, 'no row');
  assert.ok(box.jobs()[0].aside);
});

// 18 Dec 2026 (Bugbot, PR 1504): setting a photo aside did not tell the screens, so the Jobs card and the outbox line could
// keep saying it was sending. Every photo set aside by the box (no row, not sent) now tells them.
test('a photo the box sets aside (no row, or not sent) tells the screens at once @regression', async () => {
  let n = 0;
  const box = B.create({ indexedDB: null, localStorage: store(), send: sender({}).send, inBox: () => false, notSent: (r) => r === 'rid-ns', onChange: () => { n++; } });
  await box.add({ rids: ['rid-gone'], file: {} });
  const a = n; await box.run();
  assert.equal(box.jobs()[0].why, 'no row');
  const box2 = B.create({ indexedDB: null, localStorage: store(), send: sender({}).send, inBox: () => true, onChange: () => { n++; } });
  await box2.add({ rids: ['rid-q2'], file: {} });
  const b = n; await box2.ridQueued('rid-q2', 'check_log', []);
  assert.equal(box2.jobs()[0].why, 'no row');
  assert.ok(n > b, 'ridQueued no row told the screens');
  const box3 = B.create({ indexedDB: null, localStorage: store(), send: sender({}).send, inBox: () => false, notSent: (r) => r === 'rid-ns', onChange: () => { n++; } });
  let c = n; const p = box3.add({ rids: ['rid-ns'], file: {} }); c = n; await p;
  assert.equal(box3.jobs()[0].why, 'not sent');
  assert.ok(n > c, 'not sent told the screens');
  assert.ok(a > 0);
});

test('a photo added again with the id of a job still in the box is the same job: one job, one send @regression', async () => {
  const s = sender({});
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, awaitMs: 0 });
  const a = { id: 'pqrq5h0', awaits: [{ table: 'check_log', id: 'chk-w', day: '2026-12-04' }], date: '2026-12-04', file: { kind: 'photo' } };
  const j1 = await box.add(a);
  const j2 = await box.add(a);
  assert.equal(j2, j1);
  assert.equal(box.count(), 1);
});

test('a job photo joins the row its kept save turned out to be, named in the answer @regression', async () => {
  const { shared } = B; let told; const links = [], kept = new Set(['rid-1']);
  const save = { act: async () => ({ ok: true, id: 'file-1' }), linkAdd: async (f) => { links.push(f.from_id); return { ok: true, id: 'lnk' }; },
    outbox: { has: (r) => kept.has(r), refused: () => [], aside: () => [], onDelivered: (fn) => { told = fn; } } };
  const box = shared(save); await box.ready;
  await box.add({ rids: ['rid-1'], date: '2026-12-04', file: { kind: 'photo' } });
  kept.delete('rid-1');
  told({ id: 'rid-1', body: { table: 'check_log' } }, { ok: true, result: { status: 'saved', repeat: true, was: 'log-was' } });
  await box.run();
  assert.deepEqual(links, ['log-was']);
  assert.equal(box.count(), 0);
});

test('Undo pressed while the box is sending goes on as soon as that send ends, not a minute later @regression', async () => {
  let go; const gate = new Promise((r) => { go = r; }), s = sender({ file: async () => { await gate; return { ok: true, id: 'file-1' }; } });
  const b = B.create({ indexedDB: null, localStorage: store(), send: s.send });
  await b.add({ hold: true, ids: ['chk-1'], date: '2026-12-04', file: { kind: 'photo' } });
  const early = b.jobs()[0]; early.hold = false; early.aside = new Date().toISOString(); early.why = 'removed';
  const first = b.add({ ids: ['chk-2'], date: '2026-12-04', file: { kind: 'photo' } });
  await new Promise((r) => setTimeout(r, 5));
  const undone = b.undoAside();
  go(); await first; await undone;
  assert.deepEqual(s.calls.filter((c) => c[0] === 'link').map((c) => c[1]), ['chk-2', 'chk-1']);
  assert.equal(b.count(), 0);
});
