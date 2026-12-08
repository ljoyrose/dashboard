'use strict';
/** 14 Nov 2026, ITEMS: the Items page maths (cdhub/items-view.js) on the 2025 PAT and extinguisher records. */
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../cdhub/items-view.js');

const T0 = () => ({
  'BLD-item_kinds.csv': [{ kind_key: 'appliance_class_1', label: 'Plug-in Class I' }, { kind_key: 'extinguisher_co2', label: 'Extinguisher CO2' }],
  'BLD-items.csv': [
    { id: 'itm-1', item_no: '04', name: 'Kettle', kind_key: 'appliance_class_1', created_at: '2026-11-14T01:00:00Z' },
    { id: 'itm-2', item_no: 'EXT-03', name: 'CO2', kind_key: 'extinguisher_co2', size: '2.2 kg', expires_on: '2026-12-01', created_at: '2026-11-14T01:00:00Z' },
    { id: 'itm-3', item_no: '04', name: 'Kettle (staff room)', kind_key: 'appliance_class_1', corrects_id: 'itm-1', created_at: '2026-11-14T02:00:00Z' }
  ],
  'BLD-check_type.csv': [
    { id: 'cty-1', type_key: 'pat_class_1', label: 'PAT', target: 'item', item_kind: 'appliance_class_1', every_days: '365', effective_from: '2025-01-01' },
    { id: 'cty-2', type_key: 'ext_service', label: 'Service', target: 'item', item_kind: 'extinguisher_co2', every_days: '365', effective_from: '2025-01-01' },
    { id: 'cty-3', type_key: 'bowls', label: 'Bowls', target: 'none', effective_from: '2025-01-01' }
  ],
  'BLD-check_field.csv': [{ type_key: 'pat_class_1', field_key: 'visual', label: 'Visual', kind: 'choice', choices: 'Pass|Fail', effective_from: '2025-01-01' }],
  'BLD-reading_kinds.csv': [{ id: 'rkd-1', kind_key: 'earth_bond', label: 'Earth bond', unit_id: 'Ω' }, { id: 'rkd-2', kind_key: 'insulation', label: 'Insulation', unit_id: 'MΩ' }],
  'BLD-reading_limits.csv': [
    { kind_id: 'rkd-1', scope_table: '', scope_id: '', high: '0.1', from_date: '2025-01-01', source: 'certificate' },
    { kind_id: 'rkd-2', scope_table: '', scope_id: '', low: '1', from_date: '2025-01-01', source: 'certificate' },
    { kind_id: 'rkd-2', scope_table: 'item_kinds', scope_id: 'appliance_class_2', low: '2', from_date: '2025-01-01', source: 'certificate' }
  ],
  'BLD-readings.csv': [{ id: 'rdg-1', kind_id: 'rkd-1', item_id: 'itm-1', check_log_id: 'clg-1', value: '0.09', unit_id: 'Ω', in_range: 'true' }],
  'BLD-files.csv': [{ id: 'fil-1', kind: 'upload', drive_file_id: 'abcdefghijklmnopqrstuvwxyz', mime: 'application/pdf' }],
  'BLD-check_log.csv': [
    { id: 'clg-1', check_type_id: 'cty-1', item_id: 'itm-1', outcome: 'ok', happened_at: '2025-05-28T12:00:00Z' },
    { id: 'clg-2', check_type_id: 'cty-2', item_id: 'itm-2', outcome: 'ok', happened_at: '2026-08-28T12:00:00Z' }
  ],
  'BLD-check_value.csv': [{ check_log_id: 'clg-1', field_key: 'visual', value: 'Pass' }],
  'BLD-links.csv': [
    { id: 'lnk-1', from_table: 'items', from_id: 'itm-1', role: 'placed_in', to_table: 'area', to_id: 'area-1', from_date: '2025-05-28', to_date: '2026-10-31' },
    { id: 'lnk-2', from_table: 'items', from_id: 'itm-1', role: 'placed_in', to_table: 'area', to_id: 'area-2', from_date: '2026-11-01' },
    { id: 'lnk-3', from_table: 'reading_kinds', from_id: 'rkd-1', role: 'reading_for_job', to_table: 'check_types', to_id: 'pat_class_1', from_date: '2025-01-01' },
    { id: 'lnk-4', from_table: 'reading_kinds', from_id: 'rkd-2', role: 'reading_for_job', to_table: 'check_types', to_id: 'cty-1', from_date: '2025-01-01' },
    { id: 'lnk-5', from_table: 'check_log', from_id: 'clg-1', role: 'certificate', to_table: 'files', to_id: 'fil-1', from_date: '2025-05-28' }
  ],
  'BLD-area.csv': [{ id: 'area-1', code: 'Kitchen' }, { id: 'area-2', code: 'Staff room' }],
  'BLD-breeding_rule.csv': [{ rule_key: 'items.due_soon_days', value: '30', effective_from: '2026-01-01' }],
  'BLD-requirement.csv': []
});
const ON = '2026-11-14';

test('a change shows the latest name; tests stay on the first row id', () => {
  const cur = V.current(T0());
  assert.equal(cur.length, 2);
  assert.equal(cur.find((x) => x.id === 'itm-1').name, 'Kettle (staff room)');
});

test('PAT passed 28 May 2025 every 365 days is overdue on 14 Nov 2026; the room is the latest placed_in row', () => {
  const x = V.list(T0(), ON).find((y) => y.it.id === 'itm-1');
  assert.equal(x.s.st, 'due');
  assert.equal(x.s.lines[0].next, '2026-05-28');
  assert.equal(x.place, 'Staff room');
  assert.equal(V.list(T0(), '2026-10-01').find((y) => y.it.id === 'itm-1').place, 'Kitchen', 'what was true on an earlier day');
});

test('an extinguisher expiring within the due-soon rule is amber; past expiry is red; no rule row = no amber', () => {
  assert.equal(V.list(T0(), ON).find((y) => y.it.id === 'itm-2').s.st, 'soon');
  assert.equal(V.list(T0(), '2026-12-02').find((y) => y.it.id === 'itm-2').s.st, 'expired');
  const T = T0(); T['BLD-breeding_rule.csv'] = [];
  assert.equal(V.list(T, ON).find((y) => y.it.id === 'itm-2').s.st, 'ok');
});

test('a Fail is red until a later Pass; archived items leave the list and sort last', () => {
  const T = T0();
  T['BLD-check_log.csv'].push({ id: 'clg-3', check_type_id: 'cty-2', item_id: 'itm-2', outcome: 'concern', happened_at: '2026-11-10T12:00:00Z' });
  assert.equal(V.list(T, ON).find((y) => y.it.id === 'itm-2').s.st, 'fail');
  T['BLD-requirement.csv'].push({ need_type: 'item.in_use', target_table: 'items', target_id: 'itm-2', from_date: '2025-08-28', to_date: '2026-11-12', source: 'Failed test' });
  const all = V.list(T, ON);
  assert.equal(all[all.length - 1].it.id, 'itm-2');
  assert.equal(all[all.length - 1].archived, true);
  assert.equal(V.list(T, '2026-11-01').find((y) => y.it.id === 'itm-2').archived, false, 'in use on the days its row covers');
});

test('limits: inside / outside / not set', () => {
  const f = { high: '0.1' };
  assert.equal(V.inLimit(f, '0.09'), true);
  assert.equal(V.inLimit(f, '0.2'), false);
  assert.equal(V.inLimit({}, '5'), null);
  assert.equal(V.inLimit(null, '5'), null);
});

test('readings: a test measures the reading kinds linked to it; the kind row limit beats the unscoped one', () => {
  const T = T0();
  assert.deepEqual(V.readingKindsFor(T, 'pat_class_1', ON).map((k) => k.kind_key), ['earth_bond', 'insulation']);
  assert.equal(V.limitOn(T, 'rkd-2', { id: 'itm-9', kind_key: 'appliance_class_1' }, ON).low, '1');
  assert.equal(V.limitOn(T, 'rkd-2', { id: 'itm-9', kind_key: 'appliance_class_2' }, ON).low, '2');
  assert.equal(V.limitOn(T, 'rkd-2', { id: 'itm-9', kind_key: 'appliance_class_2' }, '2024-12-31'), null, 'no limit before its from_date');
});

test('records: answers and readings together, with unit and outside marker; the certificate is joined by a link', () => {
  const T = T0();
  T['BLD-readings.csv'].push({ id: 'rdg-2', kind_id: 'rkd-2', item_id: 'itm-1', check_log_id: 'clg-1', value: '0.5', unit_id: 'MΩ' });
  const r = V.records(T, 'itm-1', 'appliance_class_1')[0];
  assert.deepEqual(r.values.map((x) => [x.label, x.value, x.unit, x.inr]), [['Visual', 'Pass', '', null], ['Earth bond', '0.09', 'Ω', true], ['Insulation', '0.5', 'MΩ', false]]);
  assert.deepEqual(r.files.map((f) => f.label), ['Certificate']);
  assert.match(r.files[0].href, /drive\.google\.com\/file\/d\/abcdefghijklmnopqrstuvwxyz/);
});

test('CSV: one line per item and test with readings; formulas are made safe', () => {
  const T = T0(); T['BLD-items.csv'][0].name = '=HYPERLINK()'; T['BLD-items.csv'].pop();
  const out = V.csv(T, ON);
  assert.match(out, /^item_no,name,kind,room/);
  assert.match(out, /earth_bond=0\.09/);
  assert.match(out, /"'=HYPERLINK\(\)"/);
});

test('Test history: every record of every item, newest first, readings shown; an untested item still listed', () => {
  const T = T0();
  T['BLD-check_log.csv'].push({ id: 'clg-0', check_type_id: 'cty-1', item_id: 'itm-1', outcome: 'concern', note: '=bad', happened_at: '2024-05-28T12:00:00Z' });
  T['BLD-items.csv'].push({ id: 'itm-9', item_no: '09', name: 'Spare', kind_key: 'appliance_class_1', created_at: '2026-11-14T01:00:00Z' });
  const lines = V.history(T, ON).trim().split('\r\n');
  assert.equal(lines[0], 'item_no,name,kind,room,archived,test,done_on,outcome,readings,note,by');
  const mine = lines.filter((l) => l.startsWith('04,'));
  assert.equal(mine.length, 2);
  assert.match(mine[0], /,PAT,2025-05-28,ok,.*earth_bond=0\.09/);
  assert.match(mine[1], /,PAT,2024-05-28,concern,,'=bad,/);
  assert.ok(lines.some((l) => /^09,Spare,Plug-in Class I,,,,,,,,$/.test(l)));
});

test('Compliance fold: per kind in date / due soon / overdue, SOP named, archived left out', () => {
  const T = T0(); T['BLD-check_type.csv'][0].sop = 'Electrical safety';
  const v = { T, esc: (x) => String(x), dmy: (x) => x };
  const h = V.complianceHtml(v, null, ON);
  assert.match(h, /Plug-in Class I/);
  assert.match(h, /Electrical safety/);
  assert.match(h, /data-itm-go="due"><span class="pill no">1/);
  assert.match(h, /data-itm-go="soon"><span class="pill w">1/);
  assert.equal(V.complianceHtml({ T: {}, esc: String, dmy: String }, null, ON), '');
});

test('readings after a test: each row has its own <test>-r<n> reference; Retry resends only the rows that failed', async () => {
  const sent = [];
  let failOnce = true;
  const v = { T: {}, sinkSend: (b) => { sent.push(b.request_id); if (b.request_id.endsWith('-r2') && failOnce) { failOnce = false; return Promise.resolve({ ok: false, message: 'busy' }); } return Promise.resolve({ ok: true, result: { id: 'rdg-' + sent.length } }); } };
  const reads = [1, 2].map((n) => ({ rid: 'itmabc123-r' + n, fields: { kind_id: 'rkd-' + n, check_log_id: 'clg-9', value: '1' } }));
  assert.equal(await V._sendReads(v, 'clg-9', reads), 1);
  assert.deepEqual(V._state.retry['clg-9'].map((x) => x.rid), ['itmabc123-r2']);
  assert.equal(await V._sendReads(v, 'clg-9', V._state.retry['clg-9']), 0);
  assert.deepEqual(sent, ['itmabc123-r1', 'itmabc123-r2', 'itmabc123-r2'], 'never the test row, never r1 again');
  assert.equal(V._state.retry['clg-9'], undefined);
  assert.equal(v.T['BLD-readings.csv'].length, 2);
});

test('evidence: file_add first (no link fields), then link_add joins the returned files id to the test', async () => {
  const sent = [];
  const v = { T: {}, today: '2026-11-14', redraw() {}, sinkSend: (b) => { sent.push(b); return Promise.resolve(b.action === 'file_add' ? { ok: true, result: { status: 'saved', id: 'fil-1', drive_file_id: 'd1' } } : { ok: true, result: { id: 'lnk-1' } }); } };
  const form = { querySelector: () => null };
  const r = await V._fileAdd(v, form, { link: 'https://example.org/cert.pdf' }, 'check_log', 'clg-1', 'certificate');
  assert.equal(r.ok, true);
  assert.deepEqual(sent.map((b) => b.action), ['file_add', 'link_add']);
  assert.deepEqual(sent[0].fields, { kind: 'link', url: 'https://example.org/cert.pdf', source: 'link' });
  assert.deepEqual([sent[1].fields.from_table, sent[1].fields.from_id, sent[1].fields.to_table, sent[1].fields.to_id, sent[1].fields.role], ['check_log', 'clg-1', 'files', 'fil-1', 'certificate']);
  assert.equal((await V._fileAdd(v, form, {}, 'items', 'itm-1', 'main')), null, 'nothing chosen, nothing sent');
});

test('readings: a resend that comes back DUPLICATE counts as saved', async () => {
  const v = { T: {}, sinkSend: () => Promise.resolve({ ok: false, code: 'DUPLICATE', duplicate_of: 'rdg-1' }) };
  assert.equal(await V._sendReads(v, 'clg-7', [{ rid: 'itmxyz789-r1', fields: { kind_id: 'rkd-1', check_log_id: 'clg-7', value: '0.1' } }]), 0);
  assert.equal(V._state.retry['clg-7'], undefined);
});

test('numbers: a decimal comma is read as a point; junk is not a number', () => {
  assert.equal(V.num('0,09'), '0.09');
  assert.equal(V.num(' 19.99 '), '19.99');
  assert.equal(V.num('1 000'), '1000');
  assert.equal(V.num('0.1.2'), '');
  assert.equal(V.num('abc'), '');
  assert.equal(V.inLimit({ high: '0.1' }, '0,09'), true);
  assert.equal(V.inLimit({ high: '0.1' }, '0,2'), false);
  assert.equal(V.inLimit({ high: '0.1' }, '1e5'), null);
});

/* Due soon per test (owner 4 Dec 2026: "a setting in the item in the app, not a code decision"). The test's own
   due_soon_days (its check_type row in force) is its window; blank = items.due_soon_days (30); 0 = never amber. The expiry
   keeps items.due_soon_days. Invented rows. */
function soonT(own, extra) {
  const T = T0();
  T['BLD-check_type.csv'].push(Object.assign({ id: 'cty-9', type_key: 'look', label: 'Look', target: 'item', item_kind: 'extinguisher_co2', every_days: '31', effective_from: '2025-01-01' }, own === undefined ? {} : { due_soon_days: own }));
  T['BLD-check_log.csv'].push({ id: 'clg-9', check_type_id: 'cty-9', item_id: 'itm-2', outcome: 'ok', happened_at: '2026-12-01T12:00:00Z' });
  T['BLD-items.csv'][1].expires_on = '2030-01-01';
  T['BLD-check_log.csv'][1].happened_at = '2026-12-01T12:00:00Z';   // the yearly service the same day: in date
  (extra || []).forEach((r) => T['BLD-check_type.csv'].push(r));
  return T;
}
const look = (T, on) => V.status(T, V.current(T).find((x) => x.id === 'itm-2'), on).lines.find((l) => l.key === 'look').st;
test('due soon per test: a monthly look with its own 1 day is not due soon the day after it was done; blank keeps the general 30 @regression', () => {
  assert.equal(look(soonT('1'), '2026-12-02'), 'ok', 'own 1 day: the owner\u2019s case (done 1 Dec, next 1 Jan)');
  assert.equal(look(soonT('1'), '2026-12-31'), 'soon', 'the day before');
  assert.equal(look(soonT('1'), '2026-12-30'), 'ok');
  assert.equal(look(soonT(''), '2026-12-02'), 'soon', 'blank: the general 30 days');
  assert.equal(look(soonT(), '2026-12-02'), 'soon', 'no column: as before');
  assert.equal(look(soonT('7'), '2026-12-25'), 'soon'); assert.equal(look(soonT('7'), '2026-12-24'), 'ok');
});
test('due soon per test: 0 is never amber; overdue still shows; the expiry keeps the general window @regression', () => {
  assert.equal(look(soonT('0'), '2026-12-31'), 'ok', '0: never due soon');
  assert.equal(look(soonT('0'), '2027-01-02'), 'due', 'past the next date it is still due');
  const T = soonT('1'); T['BLD-items.csv'][1].expires_on = '2026-12-20';
  assert.equal(V.status(T, V.current(T).find((x) => x.id === 'itm-2'), '2026-12-02').expiry, 'soon', 'expiry within the general 30 days');
});
test('due soon per test: a new version of the test from a day changes the window from that day on @regression', () => {
  const later = { id: 'cty-9b', type_key: 'look', label: 'Look', target: 'item', item_kind: 'extinguisher_co2', every_days: '31', effective_from: '2026-12-10', due_soon_days: '1' };
  const T = soonT('', [later]);
  assert.equal(look(T, '2026-12-05'), 'soon', 'before 10 Dec: blank, the general 30');
  assert.equal(look(T, '2026-12-12'), 'ok', 'from 10 Dec: 1 day');
  assert.equal(V.status(T, V.current(T).find((x) => x.id === 'itm-2'), '2026-12-12').lines.find((l) => l.key === 'look').own, '1');
});
