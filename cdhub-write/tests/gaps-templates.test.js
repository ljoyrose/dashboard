// Import missing records, Download a template: each of the five templates (rule line, heading row) is read by the import
// as its own tab; filled with one valid row it sorts as ready, and a row with only a date as not filled in.
// Invented TEST ids only.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');
const TempImport = require('../../cdhub/staff/modules/temperature/readings-import.js');

const types = [
  { id: 'TEST-J1', type_key: 'test_room_clean', label: 'TEST room cleaned', target: 'area', active: 'true', effective_from: '2020-01-01', every_days: '1' },
  { id: 'TEST-J2', type_key: 'test_groom', label: 'TEST groom', target: 'dog', active: 'true', effective_from: '2020-01-01', every_days: '7' },
  { id: 'TEST-P1', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2020-01-01', every_days: '1' }
];
const v = {
  today: '2026-11-17', types, logs: [], rules: [], esc: (s) => String(s),
  rooms: [{ id: 'TEST-R1', code: 'TEST-R1', cabin: 'TEST room' }], subjects: [{ id: 'TEST-D1', name: 'TEST dog' }], litterList: [],
  presenceType: () => types[2], presenceOn: () => false,
  tempImport: TempImport, tempAreas: [{ id: 'TEST-R1', code: 'TEST-R1', label: 'TEST room' }],
  thermos: [{ id: 'TEST-T1', name: 'TEST thermo', area_id: 'TEST-R1' }], readings: [],
  isoAt: (d, hh) => d + 'T' + hh + ':00:00Z', nowHour: 13, occupancy: [], scriptVersion: G.LOCATION_MIN
};
const ROW = {
  daily: { date: '10/11/2026', job_key: 'test_room_clean', room_id: 'TEST-R1', outcome: 'done' },
  nondaily: { done_on: '2026-11-10', job_key: 'test_groom', target_kind: 'dog', target_id: 'TEST-D1', outcome: 'done' },
  presence: { date: '10/11/2026', dog_id: 'TEST-D1', present: 'present' },
  temps: { date: '10/11/2026', room: 'TEST-R1', thermometer: 'TEST thermo', slot: 'overnight', min: '18', max: '20' },
  location: { date: '10/11/2026', dog_id: 'TEST-D1', room_id: 'TEST-R1' }
};
/** The template with one valid row, then a row with only its date. */
function filled(kind) {
  const t = G.template(kind).text, head = t.split('\r\n')[1].split(','), d = head[0];
  return t + head.map((h) => ROW[kind][h] || '').join(',') + '\r\n' + head.map((h) => (h === d ? ROW[kind][d] : '')).join(',') + '\r\n';
}

test('there are six templates (Item jobs reads as Daily jobs), and an unknown one is null', () => {
  assert.deepEqual(G.KINDS, ['daily', 'nondaily', 'itemjobs', 'presence', 'temps', 'location']);
  assert.equal(G.template('nope'), null);
  assert.equal(G.template('Non-daily jobs').file, 'import-non-daily-jobs.csv');   // the page's buttons give the name
});

for (const kind of ['daily', 'nondaily', 'presence', 'temps', 'location']) {
  test(`${kind} template: a rule line, then the heading row; it reads as its own tab with nothing to import`, () => {
    const t = G.template(kind), lines = t.text.split('\r\n');
    assert.match(t.file, /^import-[a-z-]+\.csv$/);
    assert.match(lines[0], /^".+Ids win over names\."$/);
    assert.match(lines[0], /17\/11\/2026/);
    // 20 Dec 2026 (owner: "yes add to all templates in import"): one EXAMPLE row after the heading, never imported
    const ex = lines.slice(2, -1);
    assert.ok(ex.length >= 1 && ex.every((l) => /^"?EXAMPLE\b/.test(l)), ex.join(' | '));
    assert.equal(lines[lines.length - 1], '');
    assert.equal(G.detect(t.text).kind, kind);
    const p = G.plan(v, t.text);
    assert.equal(p.kind, kind);
    assert.ok(!p.error && !p.off, p.error || p.off);
    assert.deepEqual(p.rows, []);
    assert.deepEqual(p.examples, ex.map((_, i) => 3 + i));   // the example rows are named, not imported
  });
  test(`${kind} template filled with one valid row sorts as ready, a date-only row as not filled in`, () => {
    const p = G.plan(v, filled(kind));
    assert.ok(!p.error && !p.off, p.error || p.off);
    assert.deepEqual(p.rows.map((x) => x.state + (x.why ? ' ' + x.why : '')), ['ready', 'blank not filled in']);
    const exN = G.template(kind).text.split('\r\n').slice(2, -1).length;
    assert.equal(p.rows[0].line, 3 + exN);   // the sheet row: rule line 1, heading 2, then the example rows
  });
}
