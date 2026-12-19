'use strict';
/**
 * THE FILE MADE BEFORE THE LOCK (1.5.88, overseer; live 17 Dec 2026: drive_create 2.6 s of a 9.2 s file_add, all inside the
 * save lock, so every other save waited). The file is checked against the last rows and made in Drive before the lock;
 * inside the lock the duplicate check runs again, and a file that turns out to be a repeat (another save kept the same
 * picture meanwhile), or whose lock cannot be had, is renamed ZZ_DUP_<name>: not trashed, not linked (the owner: nothing is
 * deleted unless the owner says so). Invented rows, one pixel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { standardEnv } = require('./harness');

const T = 'BLD-files.csv';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SHA = crypto.createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex');
const H = 'id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on,created_at,updated_at'.split(',');
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
const N = 600;   // more than SAVE_TAIL_ROWS (200), so a read of every row shows
let n = 0;

// same: the row number (0-based) whose sha256 is this picture's, or whose url is the link's; -1 for none
function env(same) {
  const e = standardEnv({ props: { TABLE_ON_files: 'true', FILES_FOLDER_ID: 'FOLDER-FILES' } });
  const t = e.props.TENANT_ID;
  const f = e.addFile(T, H.join(',') + '\r\n');
  f.sheet = [H.slice()];
  for (let i = 0; i < N; i++) {
    const r = H.map(() => ''); r[H.indexOf('id')] = 'fil-' + String(i).padStart(4, '0'); r[H.indexOf('tenant_id')] = t;
    r[H.indexOf('kind')] = i % 2 ? 'photo' : 'link'; r[H.indexOf('url')] = i % 2 ? '' : 'https://example.org/p' + i;
    r[H.indexOf('sha256')] = i === same ? SHA : crypto.createHash('sha256').update('row' + i).digest('hex');
    r[H.indexOf('created_at')] = '2026-01-01T00:00:00Z';
    f.sheet.push(r);
  }
  f.fmt = {}; f.cfmt = {}; f.maxRows = N + 50; delete f.content;
  const rules = [RULE_H, `r1,${t},file.types,image/png|image/jpeg,2026-01-01,test,,,,`, `r2,${t},file.max_bytes,5000,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const br = e.file('BLD-breeding_rule.csv');
  if (br.length) { br[0].content = rules; br[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  e.ranges.length = 0;
  return e;
}
function post(e, fields) {
  n += 1;
  const body = { v: 1, request_id: 'req-fdbl-' + String(n).padStart(4, '0'), code: e.codes.owner, action: 'file_add', fields };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const photo = { kind: 'photo', mime: 'image/png', data_base64: PNG, taken_on: '2026-10-01' };
const sheet = (e) => e.file(T)[0].sheet;
function lockSpy(e, inside) {
  const real = e.ctx.withLock_, seen = { storedAtLock: -1 };
  e.ctx.withLock_ = function (fn, k) { seen.storedAtLock = (e.stored || []).length; if (inside) inside(); return real(fn, k); };
  return seen;
}

test('a new photo is made in Drive before the save lock is taken, and its row is added @regression', () => {
  const e = env(-1), seen = lockSpy(e);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(seen.storedAtLock, 1, 'the file was made before the lock');
  assert.equal(sheet(e).length, N + 2);
  assert.equal(sheet(e)[N + 1][H.indexOf('drive_file_id')], r.result.drive_file_id);
  assert.ok(!e.stored[0].trashed);
  assert.doesNotMatch(e.stored[0].title, /^ZZ_DUP_/);
});

test('the same picture kept by another save while this one waited for the lock: this file is renamed ZZ_DUP_, not trashed, not linked, and the kept row is the answer @regression', () => {
  const e = env(-1);
  lockSpy(e, () => {   // another save lands between the check and the lock
    const row = H.map(() => ''); row[H.indexOf('id')] = 'fil-race'; row[H.indexOf('tenant_id')] = e.props.TENANT_ID; row[H.indexOf('kind')] = 'photo'; row[H.indexOf('sha256')] = SHA;
    sheet(e).push(row);
  });
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.already, true);
  assert.equal(r.result.id, 'fil-race');
  assert.equal(e.stored.length, 1);
  assert.ok(!e.stored[0].trashed, 'never trashed');
  assert.match(e.stored[0].title, /^ZZ_DUP_file-\d{8}-\d{6}-[0-9a-f]{8}\.png$/);
  assert.ok(!sheet(e).some((row) => row[H.indexOf('drive_file_id')] === e.stored[0].id), 'never linked');
  assert.equal(sheet(e).length, N + 2);   // no second row
});

test('a lock that cannot be had leaves the file made before it renamed ZZ_DUP_, not trashed, not linked @regression', () => {
  const e = env(-1);
  e.ctx.withLock_ = function () { throw e.ctx.err_('BUSY', 'busy'); };
  const r = post(e, photo);
  assert.equal(r.code, 'BUSY', JSON.stringify(r));
  assert.equal(e.stored.length, 1);
  assert.ok(!e.stored[0].trashed, 'never trashed');
  assert.match(e.stored[0].title, /^ZZ_DUP_/);
  assert.equal(sheet(e).length, N + 1, 'never linked');
});

test('the same picture already in the records is answered before the lock, with no Drive file made @regression', () => {
  const e = env(7), seen = lockSpy(e);
  const r = post(e, photo);
  assert.equal(r.result.already, true);
  assert.equal(r.result.id, 'fil-0007');
  assert.equal((e.stored || []).length, 0);
  assert.equal(seen.storedAtLock, -1, 'no lock taken');
});

test('an error after the row is written (the lock failing to let go) never renames the linked file @regression', () => {
  const e = env(-1), real = e.ctx.withLock_;
  e.ctx.withLock_ = function (fn, k) { real(fn, k); throw new Error('Lock release failed'); };
  post(e, photo);
  assert.equal(e.stored.length, 1);
  assert.doesNotMatch(e.stored[0].title, /^ZZ_DUP_/);
  assert.equal(sheet(e)[N + 1][H.indexOf('drive_file_id')], e.stored[0].id);
});

test('an append that writes its row and then fails never renames the file that row points at @regression', () => {
  const e = env(-1), real = e.ctx.dogcardAppend_;
  e.ctx.dogcardAppend_ = function () { real.apply(null, arguments); throw new Error('read-back failed'); };
  post(e, photo);
  assert.equal(e.stored.length, 1);
  assert.equal(sheet(e)[N + 1][H.indexOf('drive_file_id')], e.stored[0].id);
  assert.doesNotMatch(e.stored[0].title, /^ZZ_DUP_/);
});

test('a repeat found in the lock and a lock that then fails to let go rename the file once, not twice @regression', () => {
  const e = env(-1), real = e.ctx.withLock_;
  e.ctx.withLock_ = function (fn, k) {
    const row = H.map(() => ''); row[H.indexOf('id')] = 'fil-race'; row[H.indexOf('tenant_id')] = e.props.TENANT_ID; row[H.indexOf('kind')] = 'photo'; row[H.indexOf('sha256')] = SHA;
    sheet(e).push(row); real(fn, k); throw new Error('Lock release failed');
  };
  post(e, photo);
  assert.match(e.stored[0].title, /^ZZ_DUP_file-/);
  assert.doesNotMatch(e.stored[0].title, /^ZZ_DUP_ZZ_DUP_/);
});

// The owner 17 Dec 2026: nothing is deleted unless the owner says so; the Drive bin empties after 30 days, so a move to the
// bin counts as deleting. The file_add path renames ZZ_DUP_ only: no setTrashed and no removeFile, in the code or at run time.
test('@regression the file_add path never moves a Drive file to the bin or removes it: ZZ_DUP_ rename only', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'apps-script', 'Files.gs'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');   // code only, not comments
  assert.doesNotMatch(src, /setTrashed|removeFile|Drive\.Files\.remove/);
  // at: an old row (row 4) edited in place to hold this picture while it waited, a row added at the end while it waited,
  // and a lock that cannot be had.
  // 19 Dec 2026 (A, overseer): inside the lock only the last rows are read again. No save path writes id, drive_file_id or
  // sha256 into an existing files row (files rows are only appended; checked Files.gs, Dogcard.gs, Edit.gs, Sink.gs,
  // Photo.gs, Admin.gs), so an in-place edit of an old row is out of scope: the photo is kept as a new row instead, its
  // file linked under its own name, never binned. Nothing is lost either way.
  for (const at of [3, 'end', -1]) {
    const e = env(-1);
    if (at === -1) e.lockBusy = true;
    else if (at === 'end') { const lock = e.ctx.withLock_; e.ctx.withLock_ = (fn, k) => lock(() => { const f = e.file(T)[0], r = f.sheet[4].slice(); r[H.indexOf('id')] = 'fil-late'; r[H.indexOf('sha256')] = SHA; f.sheet.push(r); return fn(); }, k); }
    else { const lock = e.ctx.withLock_; e.ctx.withLock_ = (fn, k) => lock(() => { const f = e.file(T)[0]; f.sheet[at + 1][H.indexOf('sha256')] = SHA; return fn(); }, k); }
    post(e, { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'a.png' });
    assert.ok((e.stored || []).length >= 1, 'a file was made before the lock');
    assert.ok(e.stored.every((x) => !x.trashed), 'nothing moved to the bin');
    if (at === 3) {
      assert.equal(e.stored.length, 1);
      assert.doesNotMatch(e.stored[0].title, /^ZZ_DUP_/, 'kept and linked, not set aside');
      assert.equal(sheet(e)[sheet(e).length - 1][H.indexOf('drive_file_id')], e.stored[0].id, 'a new row points at it');
    } else assert.ok(e.stored.every((x) => /^ZZ_DUP_/.test(x.title)), 'set aside as ZZ_DUP_');
  }
});
