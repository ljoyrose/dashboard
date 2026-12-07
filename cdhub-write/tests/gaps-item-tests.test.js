// Import missing records: item jobs (check_type target item) go through one path for every item kind. The item is
// named by item_id, its number or its name (the id wins); it must be the job's item_kind, the save script's own rule
// (Specs.gs check_log: "This test is not for that kind of item."). Invented TEST kinds and items only.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');

const types = [
  { id: 'TEST-JA', type_key: 'test_kind_a_check', label: 'TEST kind A check', target: 'item', item_kind: 'test_kind_a', active: 'true', effective_from: '2020-01-01', every_days: '30' },
  { id: 'TEST-JB', type_key: 'test_kind_b_check', label: 'TEST kind B check', target: 'item', item_kind: 'test_kind_b', active: 'true', effective_from: '2020-01-01', every_days: '365' },
  { id: 'TEST-JX', type_key: 'test_any_item_check', label: 'TEST any item check', target: 'item', item_kind: '', active: 'true', effective_from: '2020-01-01', every_days: '7' }
];
const items = [
  { id: 'TEST-I1', item_no: 'T-001', name: 'TEST item one', kind_key: 'test_kind_a' },
  { id: 'TEST-I2', item_no: 'T-002', name: 'TEST item two', kind_key: 'test_kind_b' },
  { id: 'TEST-I1b', item_no: 'T-001', name: 'TEST item one renamed', kind_key: 'test_kind_a', corrects_id: 'TEST-I1' }
];
const v = (logs = []) => ({ today: '2026-11-17', types, logs, rules: [], esc: String, rooms: [], subjects: [], litterList: [], items });
const DAILY = 'date,job,room,dog,litter,item,outcome,note,job_key,room_id,dog_id,litter_id,item_id\r\n';
const row = (o) => ['date', 'job', 'room', 'dog', 'litter', 'item', 'outcome', 'note', 'job_key', 'room_id', 'dog_id', 'litter_id', 'item_id'].map((k) => o[k] || '').join(',');
const plan = (rows, logs) => G.plan(v(logs), DAILY + rows.map(row).join('\r\n') + '\r\n');
const sum = (p) => p.rows.map((x) => x.state + (x.why ? ' ' + x.why : ''));

test('only the Item jobs template carries item and item_id; Daily and Non-daily are unchanged, so old files still fit', () => {
  const head = (k) => G.template(k).text.split('\r\n')[1];
  assert.equal(head('itemjobs'), 'date,job,item,outcome,note,job_key,item_id');
  assert.equal(head('daily'), 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id');
  assert.equal(head('nondaily'), 'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id');
  assert.equal(G.template('Item jobs').file, 'import-item-jobs.csv');
});

test('a filled Item jobs template reads as job rows and is ready', () => {
  const p = G.plan(v(), G.template('itemjobs').text + '10/11/2026,,T-001,done,,test_kind_a_check,\r\n');
  assert.equal(p.kind, 'daily');
  assert.deepEqual(sum(p), ['ready']);
  assert.equal(p.rows[0].fields.item_id, 'TEST-I1');
});

test('an item job is ready by item number, item_id or current name, and saves the first row id', () => {
  const p = plan([
    { date: '10/11/2026', job_key: 'test_kind_a_check', item: 'T-001', outcome: 'done' },
    { date: '11/11/2026', job_key: 'test_kind_b_check', item_id: 'TEST-I2', outcome: 'concern', note: 'TEST note' },
    { date: '12/11/2026', job_key: 'test_kind_a_check', item: 'TEST item one renamed', outcome: 'done' }
  ]);
  assert.deepEqual(sum(p), ['ready', 'ready', 'ready']);
  assert.deepEqual(p.rows.map((x) => x.fields.item_id), ['TEST-I1', 'TEST-I2', 'TEST-I1']);
  assert.deepEqual(p.rows.map((x) => x.fields.check_type_id), ['TEST-JA', 'TEST-JB', 'TEST-JA']);
  assert.equal(p.rows[0].fields.how_recorded, 'import');
  assert.equal(p.rows[0].fields.happened_at, '2026-11-10T12:00:00Z');
});

test('the save script rules: an item is needed, and it must be the job kind; a job with no kind takes any item', () => {
  const p = plan([
    { date: '10/11/2026', job_key: 'test_kind_a_check', outcome: 'done' },
    { date: '10/11/2026', job_key: 'test_kind_a_check', item: 'T-002', outcome: 'done' },
    { date: '10/11/2026', job_key: 'test_kind_a_check', item: 'T-999', outcome: 'done' },
    { date: '10/11/2026', job_key: 'test_any_item_check', item: 'T-002', outcome: 'done' }
  ]);
  assert.deepEqual(sum(p), ['bad say which item', 'bad this job is not for that kind of item', 'bad T-999 not found', 'ready']);
});

test('already on file per item and day; the same item twice in the file is a repeat; another item is not', () => {
  const p = plan([
    { date: '10/11/2026', job_key: 'test_kind_a_check', item: 'T-001', outcome: 'done' },
    { date: '11/11/2026', job_key: 'test_kind_a_check', item: 'T-001', outcome: 'done' },
    { date: '11/11/2026', job_key: 'test_kind_a_check', item_id: 'TEST-I1', outcome: 'done' },
    { date: '11/11/2026', job_key: 'test_any_item_check', item: 'T-002', outcome: 'done' }
  ], [{ id: 'l1', check_type_id: 'TEST-JA', item_id: 'TEST-I1', outcome: 'ok', happened_at: '2026-11-10T09:00:00Z' }]);
  assert.deepEqual(sum(p), ['have already on file', 'ready', 'bad repeated in this file', 'ready']);
});

test('Non-daily: target_kind item with target_id names the item', () => {
  const head = G.template('nondaily').text.split('\r\n')[1].split(',');
  const r = { done_on: '2026-11-10', job_key: 'test_kind_b_check', target_kind: 'item', target_id: 'TEST-I2', outcome: 'done' };
  const p = G.plan(v(), head.join(',') + '\r\n' + head.map((h) => r[h] || '').join(',') + '\r\n');
  assert.deepEqual(sum(p), ['ready']);
  assert.equal(p.rows[0].fields.item_id, 'TEST-I2');
});

test('files filled from the OLD Daily and Non-daily templates (no item columns) import exactly as before', () => {
  const T2 = types.concat([
    { id: 'TEST-JR', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2020-01-01', every_days: '1' },
    { id: 'TEST-JD', type_key: 'test_dog_job', label: 'TEST dog job', target: 'dog', active: 'true', effective_from: '2020-01-01', every_days: '7' }
  ]);
  const v2 = Object.assign(v(), { types: T2, rooms: [{ id: 'TEST-R1', code: 'TEST-R1' }], subjects: [{ id: 'TEST-D1', name: 'TEST one' }] });
  const daily = 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\r\n'
    + '10/11/2026,,,,,done,,test_room_job,TEST-R1,,\r\n'
    + '10/11/2026,,,,,concern,TEST note,test_dog_job,,TEST-D1,\r\n'
    + '10/11/2026,,,,,done,,test_kind_a_check,,,\r\n';
  const p = G.plan(v2, daily);
  assert.equal(p.kind, 'daily');
  assert.deepEqual(sum(p), ['ready', 'ready', 'bad say which item']);
  assert.deepEqual(p.rows[0].fields, { check_type_id: 'TEST-JR', outcome: 'ok', how_recorded: 'import', happened_at: '2026-11-10T12:00:00Z', area_id: 'TEST-R1', confirm_unusual: 'yes' });
  assert.deepEqual(p.rows[1].fields, { check_type_id: 'TEST-JD', outcome: 'concern', how_recorded: 'import', happened_at: '2026-11-10T12:00:00Z', subject_id: 'TEST-D1', note: 'TEST note', confirm_unusual: 'yes' });
  const nondaily = 'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id\r\n'
    + '2026-11-10,,,,,done,,,,,test_dog_job,dog,TEST-D1\r\n';
  const q = G.plan(v2, nondaily);
  assert.equal(q.kind, 'nondaily');
  assert.deepEqual(sum(q), ['ready']);
  assert.deepEqual(q.rows[0].fields, { check_type_id: 'TEST-JD', outcome: 'ok', how_recorded: 'import', happened_at: '2026-11-10T12:00:00Z', subject_id: 'TEST-D1', confirm_unusual: 'yes' });
});
