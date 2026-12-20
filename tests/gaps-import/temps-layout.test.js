// Temperatures CSV: heading on line 1 or after a title line, extra outdoor columns ignored.
// Preview columns are the file's own: date, room, thermometer, slot, min, max, room_empty, note.
// Invented TEST ids only. The layout matches a fill-in temperatures sheet with extra outdoor columns.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');
const TempImport = require('../../cdhub/staff/modules/temperature/readings-import.js');
const E = require('../../cdhub/import-engine.js');
const S = require('../../cdhub/import-specs.json');

const HEAD = 'date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id,outdoor_min_C,outdoor_max_C,outdoor_08:00_C,outdoor_15:00_C,outdoor_source';
const v = {
  today: '2026-12-20', types: [], logs: [], rules: [], esc: (s) => String(s),
  rooms: [{ id: 'TEST-R1', code: 'TEST-R1', cabin: 'TEST room' }], subjects: [], litterList: [],
  presenceType: () => null, presenceOn: () => false,
  tempImport: TempImport, tempAreas: [{ id: 'TEST-R1', code: 'TEST-R1', label: 'TEST room' }],
  thermos: [{ id: 'TEST-T1', name: 'TEST thermo', area_id: 'TEST-R1' }], readings: [],
  isoAt: (d, hh) => d + 'T' + hh + ':00:00Z', nowHour: 13, occupancy: [], scriptVersion: G.LOCATION_MIN
};
const filled = `${HEAD}\n10/11/2026,TEST-R1,TEST thermo,PM,15.5,20.0,,,TEST-R1,TEST-T1,6.6,11.1,6.9,11.0,invented outdoor\n`;
const titled = `"Temperatures to fill"\n${HEAD}\n10/11/2026,TEST-R1,TEST thermo,AM,16,21,,,TEST-R1,TEST-T1,,,,,\n`;
const blank = `${HEAD}\n02/11/2026,TEST-R1,TEST thermo,PM,,,,,TEST-R1,TEST-T1,6.6,11.1,6.9,11.0,invented outdoor\n`;

test('a temperatures heading with extra outdoor columns is Temperatures, with or without a title line', () => {
  assert.equal(G.detect(filled).kind, 'temps');
  assert.equal(G.detect(titled).kind, 'temps');
  assert.equal(G.detect(HEAD + '\n').kind, 'temps');
  assert.equal(E.detect(S, filled).key, '');   // not an engine table: the missing-records importer owns this layout
});

test('a filled temperatures row with extra outdoor columns is ready; a blank min and max is not filled in', () => {
  const ready = G.plan(v, filled);
  assert.equal(ready.kind, 'temps');
  assert.equal(ready.rows[0].state, 'ready');
  assert.deepEqual(ready.rows[0].fields, { area_id: 'TEST-R1', period_start: '2026-11-10T12:00:00Z', read_method: 'typed', thermometer_id: 'TEST-T1', min_c: '15.5', max_c: '20.0', confirm_unusual: 'yes' });
  const empty = G.plan(v, blank);
  assert.equal(empty.rows[0].state, 'blank');
  assert.equal(empty.rows[0].why, 'not filled in');
});

test('the temperatures preview shows date, room, thermometer, slot, min, max, room_empty, note and status', () => {
  const p = G.plan(v, filled);
  const html = G.previewHtml(v, p);
  for (const col of ['date', 'room', 'thermometer', 'slot', 'min', 'max', 'room_empty', 'note', 'status']) {
    assert.match(html, new RegExp('<th>' + col + '</th>'));
  }
  assert.doesNotMatch(html, /Who or where/);
  assert.doesNotMatch(html, /<th>What<\/th>/);
  assert.match(html, /15\.5/);
  assert.match(html, /20\.0/);
  assert.match(html, /TEST-R1/);
  assert.match(html, />PM</);
});

test('daily jobs preview uses job, room, dog and outcome, not What or Who or where', () => {
  const text = 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\n10/11/2026,TEST room cleaned,TEST-R1,,,done,,,,,\n';
  const types = [{ id: 'TEST-J1', type_key: 'test_room_clean', label: 'TEST room cleaned', target: 'area', active: 'true', effective_from: '2020-01-01', every_days: '1' }];
  const p = G.plan(Object.assign({}, v, { types }), text);
  const html = G.previewHtml(v, p);
  for (const col of ['date', 'job', 'room', 'outcome', 'note', 'status']) assert.match(html, new RegExp('<th>' + col + '</th>'));
  assert.doesNotMatch(html, /Who or where/);
  assert.match(html, /TEST room cleaned/);
});

test('a ready row named only by ids shows those ids in the preview', () => {
  const temps = G.plan(v, `${HEAD}\n10/11/2026,,,PM,15.5,20.0,,,TEST-R1,TEST-T1,,,,,\n`);
  assert.equal(temps.rows[0].state, 'ready');
  const tempsHtml = G.previewHtml(v, temps);
  assert.match(tempsHtml, /TEST-R1/);
  assert.match(tempsHtml, /<th>thermometer<\/th>/);
  const types = [{ id: 'TEST-J1', type_key: 'test_room_clean', label: 'TEST room cleaned', target: 'area', active: 'true', effective_from: '2020-01-01', every_days: '1' }];
  const daily = G.plan(Object.assign({}, v, { types }), 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\n10/11/2026,,,,,done,,test_room_clean,TEST-R1,,\n');
  assert.equal(daily.rows[0].state, 'ready');
  const dailyHtml = G.previewHtml(v, daily);
  assert.match(dailyHtml, /test_room_clean/);
  assert.match(dailyHtml, /TEST-R1/);
});

test('a missing heading names the Presence and Location templates, and last_known_room for Location', () => {
  const p = G.plan(v, 'alpha,beta\n1,2\n');
  assert.match(p.error, /Presence or Location template/);
  assert.match(p.error, /last_known_room/);
});

test('a non-daily target_id is shown under its target_kind, not as the animal', () => {
  const types = [{ id: 'TEST-J2', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2020-01-01', every_days: '7' }];
  const p = G.plan(Object.assign({}, v, { types }), 'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id\n10/11/2026,TEST room job,,,,done,,,,7,test_room_job,room,TEST-R1\n');
  assert.equal(p.rows[0].state, 'ready');
  const html = G.previewHtml(v, p);
  const dogCell = /<td><\/td><td>TEST-R1<\/td>/.test(html);
  assert.equal(dogCell, false);
  assert.match(html, /<td>TEST-R1<\/td>/);
  const bare = G.plan(Object.assign({}, v, { types }), 'done_on,job,outcome,target_kind,target_id\n10/11/2026,TEST room job,done,room,TEST-R1\n');
  assert.equal(bare.rows[0].state, 'ready');
  const bareHtml = G.previewHtml(v, bare);
  assert.match(bareHtml, /<th>room<\/th>/);
  assert.match(bareHtml, /<th>target_id<\/th>/);
  assert.match(bareHtml, /TEST-R1/);
});
