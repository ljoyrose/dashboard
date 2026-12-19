'use strict';
/**
 * A PHOTO'S REPEAT CHECK, ONE READ (overseer 19 Dec 2026; live 19 Dec 15:59Z on 1.5.100: a late Round photo's file_add took
 * 10.2 s: pre_check 2.9 s, in_full_cols 2.7 s of it, reading id, tenant, drive_file_id and sha256 of every files row one
 * column per call, then files_read 1.6 s doing the same again inside the save lock).
 * A: inside the lock only the last rows are read again; the every-row columns read just before the lock stand in for the
 *    rest, since rows are only ever added at the end. When more rows were added meanwhile than the last rows hold, every
 *    row is read again, as before.
 * B: checked columns that sit close together are read in one call (the same values as one call per column).
 * Same answers, same refusals. Invented rows and a one-pixel picture only.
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

function fileRow(t, i, sha) {
  const r = H.map(() => ''); r[H.indexOf('id')] = 'fil-' + String(i).padStart(4, '0'); r[H.indexOf('tenant_id')] = t;
  r[H.indexOf('kind')] = 'photo'; r[H.indexOf('drive_file_id')] = 'drv-' + i;
  r[H.indexOf('sha256')] = sha || crypto.createHash('sha256').update('row' + i).digest('hex');
  r[H.indexOf('created_at')] = '2026-01-01T00:00:00Z';
  return r;
}
function env(same) {
  const e = standardEnv({ props: { TABLE_ON_files: 'true', FILES_FOLDER_ID: 'FOLDER-FILES' } });
  const t = e.props.TENANT_ID;
  const f = e.addFile(T, H.join(',') + '\r\n');
  f.sheet = [H.slice()];
  for (let i = 0; i < N; i++) f.sheet.push(fileRow(t, i, i === same ? SHA : ''));
  f.fmt = {}; f.cfmt = {}; f.maxRows = N + 600; delete f.content;
  const rules = [RULE_H, `r1,${t},file.types,image/png|image/jpeg,2026-01-01,test,,,,`, `r2,${t},file.max_bytes,5000,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const br = e.file('BLD-breeding_rule.csv');
  if (br.length) { br[0].content = rules; br[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  e.ranges.length = 0;
  return e;
}
// rows added by someone else between the check before the lock and the lock (the lock is asked for once per save)
function addWhileWaiting(e, rows) {
  let done = false;
  Object.defineProperty(e, 'lockBusy', { configurable: true, get() { if (!done) { done = true; rows.forEach((r) => e.file(T)[0].sheet.push(r)); } return false; } });
}
function post(e, fields) {
  n += 1;
  const body = { v: 1, request_id: 'req-prep-' + String(n).padStart(4, '0'), code: e.codes.owner, action: 'file_add', fields };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const photo = { kind: 'photo', mime: 'image/png', data_base64: PNG, taken_on: '2026-10-01' };
// reads that reach every row of the files list (more rows than the last rows hold)
// reads that reach every row (a TextFinder's range is a search, not a read of the cells: L2)
const everyRow = (e) => e.ranges.filter((r) => r[0] === T && r[3] > 250 && !(e.finderRanges || []).includes(r.join('|')));
const sheet = (e) => e.file(T)[0].sheet;

test('a new photo reads no column of every files row twice (the lock reuses the check just before it) @regression', () => {
  const e = env(-1);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  const seen = {};
  everyRow(e).forEach((x) => { for (let c = x[2]; c < x[2] + x[4]; c++) seen[c] = (seen[c] || 0) + 1; });
  const twice = Object.keys(seen).filter((c) => seen[c] > 1).map((c) => H[c - 1]);
  assert.deepEqual(twice, [], 'read twice: ' + twice.join(', '));
  assert.equal(sheet(e).length, N + 2);
  assert.equal(sheet(e)[N + 1][H.indexOf('sha256')], SHA);
});

test('a new photo reads its checked columns of every files row in one call, never every column @regression', () => {
  const e = env(-1);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  // L2 (19 Dec 2026): the photo's check is now a search, so no whole-column call at all; B still holds where it is used
  assert.ok(everyRow(e).length <= 1, JSON.stringify(everyRow(e)));
  assert.ok(everyRow(e).every((x) => x[4] < H.length), 'read every column: ' + JSON.stringify(everyRow(e)));
});

test('the same picture kept long ago is still found, with no second file @live', () => {
  const e = env(7);
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-0007');
  assert.equal(r.result.drive_file_id, 'drv-7');
  assert.equal(sheet(e).length, N + 1);
});

test('the same picture added by someone else while this one waited for the lock is found inside the lock @regression', () => {
  const e = env(-1);
  addWhileWaiting(e, [fileRow(e.props.TENANT_ID, 9001, SHA)]);
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-9001');
  assert.equal(sheet(e).length, N + 2);
});

test('more rows added while it waited than the last rows hold: every row is read again and the repeat is still found @regression', () => {
  const e = env(-1);
  const t = e.props.TENANT_ID, more = [fileRow(t, 9000, SHA)];
  for (let i = 1; i <= 250; i++) more.push(fileRow(t, 9000 + i));
  addWhileWaiting(e, more);
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-9000');
  assert.equal(sheet(e).length, N + 1 + more.length);
});

test('a new row id is still checked against every row id, including ones read before the lock @live', () => {
  const e = env(-1);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ids = sheet(e).slice(1).map((x) => x[0]);
  assert.equal(new Set(ids).size, ids.length);
});

test('rows taken out by hand while it waited: every row is read again and the repeat is still found @regression', () => {
  const e = env(5);
  let done = false;
  Object.defineProperty(e, 'lockBusy', { configurable: true, get() { if (!done) { done = true; sheet(e).splice(500, 10); } return false; } });
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-0005');
});

test('B gives exactly the values of one read per column, for every checked column and every row @regression', () => {
  const cols = ['id', 'tenant_id', 'sha256', 'drive_file_id'];
  const one = env(-1), each = env(-1);
  each.ctx.STORE_SPAN_MAX_ = 0;   // one call per column, as before
  sheet(one)[42][H.indexOf('drive_file_id')] = ''; sheet(each)[42][H.indexOf('drive_file_id')] = '';   // a blank cell
  const a = one.ctx.store_readTail_(T, 200, cols), b = each.ctx.store_readTail_(T, 200, cols);
  assert.equal(one.ranges.filter((r) => r[3] > 250).length, 1);
  assert.equal(each.ranges.filter((r) => r[3] > 250).length, cols.length);
  assert.deepEqual(JSON.parse(JSON.stringify(a.full)), JSON.parse(JSON.stringify(b.full)));
  assert.deepEqual(JSON.parse(JSON.stringify(a.records)), JSON.parse(JSON.stringify(b.records)));
  assert.equal(a.full.id.length, N);
});

test('B leaves alone a column it cannot read as text, and columns too far apart @live', () => {
  const e = env(-1);
  assert.equal(e.ctx.store_colSpan_(['id', 'created_at'], H, H.map((h) => (h === 'created_at' ? 'datetime' : '')), N + 1), null);
  assert.equal(e.ctx.store_colSpan_(['id', 'updated_at'], H, [], N + 1), null);
  assert.equal(e.ctx.store_colSpan_(['id'], H, [], N + 1), null);
  assert.deepEqual(JSON.parse(JSON.stringify(e.ctx.store_colSpan_(['sha256', 'id', 'tenant_id', 'drive_file_id'], H, [], N + 1))), { from: 0, to: 9 });
});

test('S: every save answer says which version of the script answered it, refusals too @live', () => {
  const e = env(-1);
  const r = post(e, photo);
  assert.equal(r.v, e.ctx.BLD.VERSION);
  const bad = post(e, { kind: 'photo', mime: 'image/bmp', data_base64: PNG });
  assert.equal(bad.ok, false);
  assert.equal(bad.v, e.ctx.BLD.VERSION);
});

// L1 (19 Dec 2026, overseer; live 21:48Z file_add_link: in_open_sheet 4.0 s across 5 opens, the files list opened twice):
// a save opens each sheet once; later reads in the same save reuse it (live values, only the open is skipped).
function countOpens(e) {
  const seen = {}, real = e.ctx.SpreadsheetApp.openById;
  e.ctx.SpreadsheetApp.openById = (id) => { seen[id] = (seen[id] || 0) + 1; return real(id); };
  return seen;
}
test('L1: a photo save opens the files list once, though it reads it before and inside the lock @regression', () => {
  const e = env(-1);
  const seen = countOpens(e);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  const filesId = e.file(T)[0].id;
  assert.equal(seen[filesId], 1, JSON.stringify(seen));
});

test('L1: the next save opens it again (nothing kept between saves) @live', () => {
  const e = env(-1);
  const seen = countOpens(e);
  post(e, photo);
  post(e, { kind: 'link', url: 'https://example.org/new-one' });
  assert.equal(seen[e.file(T)[0].id], 2, JSON.stringify(seen));
});
