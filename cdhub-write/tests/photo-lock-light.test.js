'use strict';
/**
 * PHOTO LOCK LIGHT (overseer 19 Dec 2026; live 21:48Z one-call photo: 21.4 s, ~11.5 s of it holding the save lock;
 * in_full_cols 5.8 s, files_read 3.6 s, the whole links list read inside the lock). Target: lock <= 3 s, total <= 8 s.
 * L2: the photo's repeat check is one TextFinder on its sha256 (a link: its url) plus the last rows, never whole columns;
 *     inside the lock only the rows added since. Any TextFinder error: the full read, as before, logged as tf_fallback.
 * A missed match can only make a visible second files row; never a hidden photo or one on the wrong record.
 * Invented rows and a one-pixel picture only.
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

function fileRow(t, i, sha, url) {
  const r = H.map(() => ''); r[H.indexOf('id')] = 'fil-' + String(i).padStart(4, '0'); r[H.indexOf('tenant_id')] = t;
  r[H.indexOf('kind')] = url ? 'link' : 'photo'; r[H.indexOf('drive_file_id')] = url ? '' : 'drv-' + i; r[H.indexOf('url')] = url || '';
  r[H.indexOf('sha256')] = url ? '' : (sha || crypto.createHash('sha256').update('row' + i).digest('hex'));
  r[H.indexOf('created_at')] = '2026-01-01T00:00:00Z';
  return r;
}
function env(same, opts) {
  const e = standardEnv({ props: { TABLE_ON_files: 'true', FILES_FOLDER_ID: 'FOLDER-FILES' } });
  const t = e.props.TENANT_ID;
  const f = e.addFile(T, H.join(',') + '\r\n');
  f.sheet = [H.slice()];
  for (let i = 0; i < N; i++) f.sheet.push(fileRow(t, i, i === same ? SHA : '', i === (opts && opts.linkAt) ? 'https://example.org/old' : ''));
  f.fmt = {}; f.cfmt = {}; f.maxRows = N + 600; delete f.content;
  const rules = [RULE_H, `r1,${t},file.types,image/png|image/jpeg,2026-01-01,test,,,,`, `r2,${t},file.max_bytes,5000,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const br = e.file('BLD-breeding_rule.csv');
  if (br.length) { br[0].content = rules; br[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  e.ranges.length = 0; e.finders = 0;
  return e;
}
function post(e, fields) {
  n += 1;
  const body = { v: 1, request_id: 'req-pll-' + String(n).padStart(4, '0'), code: e.codes.owner, action: 'file_add', fields };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const photo = { kind: 'photo', mime: 'image/png', data_base64: PNG, taken_on: '2026-10-01' };
// reads that reach every row (a TextFinder's range is a search, not a read of the cells: L2)
const everyRow = (e) => e.ranges.filter((r) => r[0] === T && r[3] > 250 && !(e.finderRanges || []).includes(r.join('|')));
const sheet = (e) => e.file(T)[0].sheet;

test('L2: a new photo reads no column of every files row; the repeat check is a search @regression', () => {
  const e = env(-1);
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(everyRow(e), [], 'read every row: ' + JSON.stringify(everyRow(e)));
  assert.ok(e.finders >= 1, 'searched');
  assert.equal(sheet(e).length, N + 2);
  assert.equal(sheet(e)[N + 1][H.indexOf('sha256')], SHA);
});

test('L2: the same picture kept long ago is found by the search, with no second row and no second file @regression', () => {
  const e = env(7);
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-0007');
  assert.equal(r.result.drive_file_id, 'drv-7');
  assert.equal(sheet(e).length, N + 1);
  assert.equal((e.stored || []).length, 0);
  assert.deepEqual(everyRow(e), []);
});

test('L2: a link kept long ago is found by its address the same way @live', () => {
  const e = env(-1, { linkAt: 9 });
  const r = post(e, { kind: 'link', url: 'https://example.org/old' });
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-0009');
  assert.deepEqual(everyRow(e), []);
});

test('L2: the search failing falls back to the full read, still finds the repeat, and says so in the timings @regression', () => {
  const e = env(7);
  e.breakTextFinder = true;
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-0007');
  assert.ok(everyRow(e).length > 0, 'the full read ran');
  assert.ok(e.ctx.SAVE_TIMING_.tf_fallback >= 1, JSON.stringify(e.ctx.SAVE_TIMING_));
});

test('L2: a new row id is still never one already in the list, far above the last rows @regression', () => {
  const e = env(-1);
  const real = e.ctx.newId_; let k = 0;
  e.ctx.newId_ = function (p, now) { k += 1; return p === 'fil' && k === 1 ? 'fil-0005' : real(p, now); };
  const r = post(e, photo);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ids = sheet(e).slice(1).map((x) => x[0]);
  assert.equal(new Set(ids).size, ids.length, 'ids unique');
  assert.notEqual(r.result.id, 'fil-0005');
});

test('L2: a repeat added while it waited for the lock is still found inside it @live', () => {
  const e = env(-1);
  let done = false;
  Object.defineProperty(e, 'lockBusy', { configurable: true, get() { if (!done) { done = true; sheet(e).push(fileRow(e.props.TENANT_ID, 9001, SHA)); } return false; } });
  const r = post(e, photo);
  assert.equal(r.result.already, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-9001');
});
