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

test('a photo whose save was refused is kept aside, never deleted, and joins the save when it is sent again @regression', async () => {
  const s = sender({}), kept = new Set();
  const box = B.create({ indexedDB: null, localStorage: store(), send: s.send, inBox: (r) => kept.has(r) });
  await box.add({ rids: ['rid-gone'], file: {} });
  await box.run(); await box.run();
  assert.equal(s.calls.length, 0);
  assert.equal(box.count(), 1); assert.equal(box.aside(), 1);   // the owner 17 Dec 2026: nothing lost silently
  assert.match(box.jobs()[0].err, /not saved/);
  kept.add('rid-again'); await box.again(['rid-gone'], 'rid-again');
  assert.equal(box.aside(), 0);
  kept.delete('rid-again'); box.ridSaved('rid-again', ['chk-5']); await box.run();
  assert.deepEqual(s.calls.map((c) => c.slice(0, 2)), [['file', s.calls[0][1]], ['link', 'chk-5']]);
  assert.equal(box.count(), 0);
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
