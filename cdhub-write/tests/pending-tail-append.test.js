'use strict';
/**
 * LAST ROWS FOR AN EVENT (1.5.95, overseer; TEST drill on 1.5.87: an owner correction spent 4.5 s in delete_original, two
 * of its parts reading the whole approvals log, every payload, to add one event row each, inside the save lock). An event is
 * now added through the log's last rows. Same rows written; timed as pending_event. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const P = 'BLD-_pending.csv', N = 600;   // more than SAVE_TAIL_ROWS (200)
function env() {
  const e = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const f = e.file(P)[0];
  const H = fx.PENDING_HEADER.slice();
  f.sheet = [H.slice()];
  for (let i = 0; i < N; i++) {
    const r = H.map(() => ''); r[H.indexOf('event_id')] = 'evt-' + i; r[H.indexOf('pending_id')] = 'pnd-' + i; r[H.indexOf('event')] = 'queued';
    r[H.indexOf('payload_json')] = JSON.stringify({ id: 'row-' + i, note: 'x'.repeat(200) });
    f.sheet.push(r);
  }
  f.fmt = {}; f.cfmt = {}; f.maxRows = N + 50; delete f.content;
  e.ranges.length = 0;
  return e;
}
const tall = (e) => e.ranges.filter((r) => r[0] === P && r[3] > 250);

test('@regression an approvals-log event is added through the last rows: no read of every row of the log', () => {
  const e = env();
  e.ctx.appendPendingEvent_({ event_id: 'evt-new', pending_id: 'pnd-new', event: 'original_copy', at: '2026-01-05T10:00:00+00:00', by: 'owner', role: 'OWNER',
    target_file: 'BLD-area_reading.csv', kind: 'correction', row_id: 'r1', corrects_id: 'r0', note: '', payload_json: '{}', result: 'copied' });
  assert.deepEqual(tall(e), [], 'read past the last rows: ' + JSON.stringify(tall(e)));
  const f = e.file(P)[0];
  assert.equal(f.sheet.length, N + 2);
  const H = f.sheet[0], last = f.sheet[N + 1];
  assert.equal(last[H.indexOf('event_id')], 'evt-new'); assert.equal(last[H.indexOf('event')], 'original_copy');
  assert.equal(f.sheet[N][H.indexOf('event_id')], 'evt-' + (N - 1), 'every earlier row is where it was');
});

test('two events in one save: both added, neither reads the whole log, and the time is kept as pending_event', () => {
  const e = env();
  e.ctx.SAVE_TIMING_ = {};
  ['original_copy', 'original_deleted'].forEach((ev, i) => e.ctx.appendPendingEvent_({ event_id: 'evt-n' + i, pending_id: '', event: ev, at: '2026-01-05T10:00:00+00:00', by: 'owner', role: 'OWNER', target_file: 'BLD-area_reading.csv' }));
  assert.deepEqual(tall(e), []);
  assert.equal(e.file(P)[0].sheet.length, N + 3);
  assert.equal(typeof e.ctx.SAVE_TIMING_.pending_event, 'number');
});

test('a log whose header is not the expected one is refused HEADER_MISMATCH, nothing added', () => {
  const e = env(); const f = e.file(P)[0];
  f.sheet[0] = f.sheet[0].slice(0, -1);
  assert.throws(() => e.ctx.appendPendingEvent_({ event_id: 'evt-x', event: 'queued' }), (x) => x.code === 'HEADER_MISMATCH');
  assert.equal(f.sheet.length, N + 1);
});
