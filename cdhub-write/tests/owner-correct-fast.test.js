'use strict';
/**
 * 3 Dec 2026 (live 1.5.3: the owner's correction of one temperature reading took the save lock at 15:35 and ran for
 * minutes; 13 saves got BUSY and the correction never landed). On the 31,285-row temperature log a correction read the
 * whole sheet four times inside the lock. Now a correction on a big (fastAppend) table reads the last rows plus id,
 * tenant_id and corrects_id of every row, and the original is deleted by id, checking only the rows either side of it.
 * Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const N = 1500;   // enough rows that a whole-table read is easy to tell from a column read
function envBig(props) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct' }, props || {}) });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.maxRows = 5000; delete f.content;
  });
  const f = env.file('BLD-area_reading.csv')[0], head = f.sheet[0];
  for (let i = 0; i < N; i++) {
    const day = new Date(Date.UTC(2026, 5, 1) + i * 3600000).toISOString();
    const r = head.map((c) => ({ id: 'rdg-old' + String(i).padStart(5, '0'), tenant_id: fx.TENANT, area_id: 'area-t2', reading_type: 'temperature',
      min_c: '12.0', max_c: '14.0', precision_dp: '1', period_start: day.slice(0, 10) + ' 00:00', taken_at: day.slice(0, 16).replace('T', ' ') }[c] || ''));
    f.sheet.push(r);
  }
  env.ctx.TABLES.area_reading.deleteOnCorrect = true;   // the delete path, behind its switch (off from 1.5.98)
  return env;
}
const sheetRows = (env, t) => { const s = env.rows(t); return s.slice(1).filter((r) => r.some((x) => x !== '')).map((r) => Object.fromEntries(s[0].map((c, i) => [c, r[i] === undefined ? '' : String(r[i])]))); };
const wholeReads = (env, t) => env.ranges.filter(([title, , , nr, nc]) => title === t && nr >= N && nc > 3);
const target = 'rdg-old00700';

test('an owner correction on the big temperature log never reads the whole table, and deletes the original by id @regression', () => {
  const env = envBig();
  env.ranges.length = 0;
  const c = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: target, reason: 'typed the wrong digit',
    fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } }));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.original, 'deleted');
  assert.deepEqual(wholeReads(env, 'BLD-area_reading.csv'), [], 'no whole-table read of the temperature log');
  const all = sheetRows(env, 'BLD-area_reading.csv');
  assert.equal(all.length, N, 'one row added, one deleted');
  assert.ok(!all.some((r) => r.id === target), 'the original is gone');
  assert.equal(all.filter((r) => r.corrects_id === target).length, 1);
  assert.equal(all[699].id, 'rdg-old00699'); assert.equal(all[700].id, 'rdg-old00701');
  const ev = sheetRows(env, 'BLD-_pending.csv').map((e) => e.event);
  assert.equal(ev.slice(-2).join(','), 'original_copy,original_deleted');
});

test('the owner approving a queued correction on the big log reads it fast and deletes the original by id', () => {
  const env = envBig({ OWNER_CORRECT_DIRECT: 'false' });
  const c = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: target, reason: 'typed the wrong digit',
    fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } }));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.status, 'queued');
  env.ranges.length = 0;
  env.email = 'owner@example.test';
  const d = env.ctx.ui_decide(c.result.pending_id, 'approve', '');
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.deepEqual(wholeReads(env, 'BLD-area_reading.csv'), []);
  const all = sheetRows(env, 'BLD-area_reading.csv');
  assert.ok(!all.some((r) => r.id === target));
  assert.equal(all.length, N);
});

test('a delete that does not read back as expected leaves the original where it was, once, and says so', () => {
  const env = envBig();
  env.breakDeleteRow = true;
  const c = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: target, reason: 'typed the wrong digit',
    fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } }));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.original, 'failed');
  const all = sheetRows(env, 'BLD-area_reading.csv');
  assert.equal(all.filter((r) => r.id === target).length, 1, 'still there, and not twice');
  const last = sheetRows(env, 'BLD-_pending.csv').slice(-1)[0];
  assert.equal(last.event, 'original_delete_failed');
  assert.equal(last.result, 'not deleted');
});

test('a correction notes that it has the lock before it works, and a refusal keeps its request id', () => {
  const env = envBig();
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const ok = post(req(env, { code: env.codes.owner, action: 'correct', corrects_id: target, reason: 'typed the wrong digit', fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(st.lastSaveTimings.some((t) => t.started === 'lock taken' && t.table === 'area_reading'), JSON.stringify(st.lastSaveTimings));
  const bad = req(env, { code: env.codes.owner, action: 'correct', corrects_id: 'rdg-nothere1', reason: 'typed the wrong digit', fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } });
  assert.equal(post(bad).ok, false);
  const st2 = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st2.lastRefusals[0].request_id, bad.request_id);
});
