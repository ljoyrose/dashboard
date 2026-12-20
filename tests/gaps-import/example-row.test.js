// Template example rows (20 Dec 2026, owner): every import template has a row whose first cell starts EXAMPLE. It shows
// what a filled-in row looks like and is never imported; the preview names its row. Invented TEST ids only.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');
const TempImport = require('../../cdhub/staff/modules/temperature/readings-import.js');
const E = require('../../cdhub/import-engine.js');
const S = require('../../cdhub/import-specs.json');

const v = {
  today: '2026-12-20', types: [], logs: [], rules: [], esc: (s) => String(s),
  rooms: [{ id: 'TEST-R1', code: 'TEST-R1', cabin: 'TEST room' }], subjects: [], litterList: [],
  presenceType: () => null, presenceOn: () => false,
  tempImport: TempImport, tempAreas: [{ id: 'TEST-R1', code: 'TEST-R1', label: 'TEST room' }],
  thermos: [{ id: 'TEST-T1', name: 'TEST thermo', area_id: 'TEST-R1' }], readings: [],
  isoAt: (d, hh) => d + 'T' + hh + ':00:00Z', nowHour: 13, occupancy: [], scriptVersion: G.LOCATION_MIN
};

test('every missing-record template has an EXAMPLE row that is left out of the import and named in the preview @regression', () => {
  for (const kind of G.KINDS) {
    const t = G.template(kind), lines = t.text.split('\r\n');
    assert.match(lines[2], /^"EXAMPLE 17\/11\/2026",/, kind);
    const tab = G.detect(t.text, kind);   // Item jobs is read as Daily jobs unless chosen: the same rows either way
    assert.ok(tab.kind, kind);
    assert.equal(tab.rows.length, 0, kind + ': the example is not a row to import');
    assert.ok(tab.examples.length >= 1, kind);
  }
  const t = G.template('temps');
  const text = t.text + '10/11/2026,TEST-R1,TEST thermo,day,15.5,20.0,,,,\n';
  const p = G.plan(v, text, 'temps');
  assert.equal(p.rows.length, 1);
  assert.equal(p.rows[0].line, 5, 'row numbers still match the file');
  assert.deepEqual(p.examples, [3, 4]);
  assert.equal(G.exampleText(p.examples), "Rows 3, 4 are the template's example: not imported.");
});

test('every record-type template has an EXAMPLE row that check() leaves out, and an export has none @regression', () => {
  for (const key of E.kinds(S)) {
    const t = E.template(S, key, {});
    if (!t) continue;
    const lines = t.text.split('\r\n');
    assert.ok(E.isExample(E.csvRows(lines[2])[0]), key + ': ' + lines[2]);
    const c = E.check(S, key, t.text, { today: '2026-12-20' });
    if (c.error) continue;
    assert.equal(c.rows.length, 0, key);
    assert.deepEqual(c.examples, [3], key);
  }
  const x = E.exportCsv(S, 'diet', [], null);
  assert.doesNotMatch(x.text, /EXAMPLE/);
});
