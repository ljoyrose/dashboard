// Import missing records, Temperatures preview: the owner checks the values before pressing Import.
// The table uses the file's own columns. A room's only thermometer is left blank so its code is not repeated
// (owner report 20 Dec 2026: a one-thermometer room showed the same code twice, "4.1 | 4.1"). Invented rows only.
// Run: node --test tests/gaps-import/temps-preview.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');
const I = require('../../cdhub/staff/modules/temperature/readings-import.js');

const v = {
  today: '2026-12-19', nowHour: 15, esc: String, tempImport: I,
  tempAreas: [{ id: 'TEST-A1', code: 'T1' }, { id: 'TEST-A2', code: 'T2' }],
  thermos: [{ id: 'TEST-H1', name: 'T1', area_id: 'TEST-A1' }, { id: 'TEST-H2', name: 'Top', area_id: 'TEST-A2' }, { id: 'TEST-H3', name: 'Floor', area_id: 'TEST-A2' }],
  readings: [], isoAt: (iso, hh) => iso + 'T' + hh + ':00:00Z'
};
const HEAD = 'date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id\r\n';
const COL = { date: 1, room: 2, thermometer: 3, slot: 4, min: 5, max: 6, room_empty: 7, note: 8, status: 9 };
const cells = (html) => html.split('<tbody>')[1].split('</tr>').filter((r) => r.includes('<td')).map((r) => r.split(/<td[^>]*>/).slice(1).map((c) => c.replace(/<\/td>.*/, '')));

test('Temperatures preview: a row shows min, max, room_empty and note in their own columns @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,,overnight,18.5,20,,Heater on,,\r\n2026-12-18,T1,,day,,,yes,,,\r\n');
  const r = cells(G.previewHtml(v, p));
  assert.equal(r[0][COL.min], '18.5');
  assert.equal(r[0][COL.max], '20');
  assert.equal(r[0][COL.note], 'Heater on');
  assert.equal(r[1][COL.room_empty], 'yes');
});

test('Temperatures preview: a one-thermometer room shows its code once; a room with more names the thermometer @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,,overnight,18,20,,,,\r\n2026-12-18,T2,Floor,overnight,17,19,,,,\r\n');
  const r = cells(G.previewHtml(v, p));
  assert.equal(r[0][COL.room], 'T1');
  assert.equal(r[0][COL.thermometer], '');
  assert.equal(r[1][COL.room], 'T2');
  assert.equal(r[1][COL.thermometer], 'Floor');
});

test('Temperatures preview: a row not sent yet says it is kept on this device', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,,overnight,18,20,,,,\r\n');
  p.rows[0].state = 'kept';
  assert.match(G.previewHtml(v, p), /kept on this device/);
  assert.doesNotMatch(G.previewHtml(v, p), /phone/);
});

test('Temperatures preview: a row marked empty that also has temperatures shows both, as both are saved @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,,overnight,12,14,yes,,,\r\n');
  const r = cells(G.previewHtml(v, p))[0];
  assert.equal(r[COL.min], '12');
  assert.equal(r[COL.max], '14');
  assert.equal(r[COL.room_empty], 'yes');
});

test('Temperatures preview: a row not checked yet (not filled in, or refused) still shows a one-thermometer room once @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,T1,overnight,,,,,,\r\n2026-12-25,T1,T1,overnight,18,20,,,,\r\n2026-12-18,T2,Floor,day,,,,,,\r\n');
  const r = cells(G.previewHtml(v, p));
  assert.deepEqual(r.map((c) => c[COL.room]), ['T1', 'T1', 'T2']);
  assert.deepEqual(r.map((c) => c[COL.thermometer]), ['', '', 'Floor']);
});

test('Temperatures preview: a refused row keeps the thermometer that caused it, and an id-only room still shows @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-18,T1,Nope,overnight,18,20,,,,\r\n2026-12-25,,,overnight,18,20,,,TEST-A1,\r\n');
  const r = cells(G.previewHtml(v, p));
  assert.equal(r[0][COL.room], 'T1');
  assert.equal(r[0][COL.thermometer], 'Nope');
  assert.equal(r[1][COL.room], 'TEST-A1');
});

test('Temperatures preview: a thermometer id wins over its name, as in the import @regression', () => {
  const p = G.plan(v, HEAD + '2026-12-25,T1,T1,overnight,18,20,,,,TEST-NOPE\r\n');
  assert.equal(cells(G.previewHtml(v, p))[0][COL.thermometer], 'TEST-NOPE');
});

test('Temperatures preview: each value keeps its column name when the header is hidden @regression', () => {
  const html = G.previewHtml(v, G.plan(v, HEAD + '2026-12-18,T1,,overnight,18.5,20,,Heater on,,\r\n'));
  assert.doesNotMatch(html, /td:empty\{display:none\}/);
  assert.match(html, /data-col="min"/);
  assert.match(html, /data-col="thermometer"/);
  assert.match(html, /content:attr\(data-col\)/);
});
