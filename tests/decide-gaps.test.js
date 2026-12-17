// Decide gaps (the owner, 17 Dec 2026 via the overseer: "YES, gaps show on Decide"): one list of register records with no
// date or missing a required detail, each named, with Fill and Not needed. A record marked not needed never counts as
// missing; Undo is a new "needed" row (never an archive: the owner's rule). Invented rows only.
// Run: node --test tests/decide-gaps.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../cdhub/decide-gaps.js');
const C = require('../cdhub/checks-register.js');

const med = (o) => Object.assign({ id: 'dsp-1', date: '2026-02-08', dog: 'Dog A', product: 'Med C', dose: '1 tablet', source: 'dog card', missing: [] }, o);
const chk = (o) => Object.assign({ id: 'clg-1', date: '2026-02-02', time: '09:00', check: 'Water bowls', subject: 'Cabin A', result: 'done', by: 'Sample Staff', how: 'on the day' }, o);
const input = (o) => Object.assign({ undated: [], meds: [], checks: [], checksCols: C.COLUMNS, checksCell: C.cell, NR: C.NR, NO_TIME: C.NO_TIME }, o);

test('collect: an undated record, a medicine missing its dose, a check missing who did it; each named, with its record @regression', () => {
  const items = G.collect(input({
    undated: [{ label: 'Microchip register', fields: ['Dog A', '900000000000001'], table: 'microchip', id: 'mc-1' }],
    meds: [med({ id: 'dsp-2', dose: '', missing: ['dose'] }), med()],
    checks: [chk({ id: 'clg-2', by: '' }), chk()]
  }));
  assert.deepEqual(items.map((x) => [x.table, x.id, x.register, x.missing.join('|')]), [
    ['microchip', 'mc-1', 'Microchip register', 'Date'],
    ['dispense', 'dsp-2', 'Medicines register', 'Dose'],
    ['check_log', 'clg-2', 'Checks register', 'Done by']
  ]);
  assert.match(items[1].what, /Dog A/); assert.match(items[1].what, /Med C/);
  assert.match(items[2].what, /Water bowls/);
});

test('collect: a whole-site check (one line per dog) is one item for its record; a medicine job is the check_log row it came from, never listed twice @regression', () => {
  const items = G.collect(input({
    meds: [med({ id: 'clg-9', source: 'staff job', dose: '', missing: ['dose'] })],
    checks: [chk({ id: 'clg-5#d-a', by: '' }), chk({ id: 'clg-5#d-b', by: '' }), chk({ id: 'clg-9', by: '' })]
  }));
  assert.deepEqual(items.map((x) => [x.table, x.id, x.missing.join('|')]), [['check_log', 'clg-9', 'Dose|Done by'], ['check_log', 'clg-5', 'Done by']]);
});

test('a time the owner\'s default filled in is not a gap; a missing time is @regression', () => {
  const items = G.collect(input({ checks: [chk({ id: 'a', time: '', noTime: true }), chk({ id: 'b', time: '' })] }));
  assert.deepEqual(items.map((x) => [x.id, x.missing.join('|')]), [['b', 'Time']]);
});

test('a medicine with no animal says so in the site\'s own species word @regression', () => {
  const items = G.collect(input({ animal: 'cat', meds: [med({ dog: '', missing: ['dog', 'dose'] })] }));
  assert.deepEqual(items[0].missing, ['Cat', 'Dose']);
});

const nn = (id, table, tid, at) => ({ id: id, need_type: 'work.not_needed', target_table: table, target_id: tid, from_date: at.slice(0, 10), set_on: at });
const nd = (id, of, table, tid, at) => ({ id: id, need_type: 'work.needed', target_table: table, target_id: tid, from_date: at.slice(0, 10), set_on: at, note_for_id: of });

test('Not needed: a marked record leaves the list and never counts; Undo (a later needed row) brings it back; marked again, it goes again @regression', () => {
  const items = G.collect(input({ meds: [med({ id: 'dsp-2', dose: '', missing: ['dose'] })], checks: [chk({ id: 'clg-2', by: '' })] }));
  let s = G.split(items, [nn('req-1', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z')]);
  assert.deepEqual(s.open.map((x) => x.id), ['clg-2']);
  assert.deepEqual(s.removed.map((x) => [x.id, x.mark.id]), [['dsp-2', 'req-1']]);
  s = G.split(items, [nn('req-1', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z'), nd('req-2', 'req-1', 'dispense', 'dsp-2', '2026-03-02T10:00:00Z')]);
  assert.deepEqual(s.open.map((x) => x.id), ['dsp-2', 'clg-2']);
  s = G.split(items, [nn('req-1', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z'), nd('req-2', 'req-1', 'dispense', 'dsp-2', '2026-03-02T10:00:00Z'), nn('req-3', 'dispense', 'dsp-2', '2026-03-03T10:00:00Z')]);
  assert.deepEqual(s.removed.map((x) => x.mark.id), ['req-3']);
});

test('Not needed: another kind of mark, an ended mark, or a mark for another record does not hide it @regression', () => {
  const items = G.collect(input({ meds: [med({ id: 'dsp-2', dose: '', missing: ['dose'] })] }));
  const s = G.split(items, [
    Object.assign(nn('r1', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z'), { need_type: 'test.not_needed' }),
    Object.assign(nn('r2', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z'), { to_date: '2026-03-02' }),
    nn('r3', 'check_log', 'dsp-2', '2026-03-01T10:00:00Z'),
    nn('r4', 'dispense', 'dsp-9', '2026-03-01T10:00:00Z')
  ], '2026-03-10');
  assert.deepEqual(s.open.map((x) => x.id), ['dsp-2']);
});

test('the rows Remove and Undo save: a requirement add, never an archive; Undo names the mark it cancels @regression', () => {
  const it = { table: 'dispense', id: 'dsp-2' };
  assert.deepEqual(G.removeFields(it, '2026-03-01'), { need_type: 'work.not_needed', target_table: 'dispense', target_id: 'dsp-2', from_date: '2026-03-01', source: 'Decide: record gap not needed' });
  assert.deepEqual(G.undoFields(nn('req-1', 'dispense', 'dsp-2', '2026-03-01T10:00:00Z'), '2026-03-02'), { need_type: 'work.needed', target_table: 'dispense', target_id: 'dsp-2', from_date: '2026-03-02', note_for_id: 'req-1', source: 'Decide: undo not needed' });
});

test('html: each item named with Fill and Not needed (44px buttons, "select" words); marked ones fold away with Undo; nothing open says so @regression', () => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const items = G.collect(input({ meds: [med({ id: 'dsp-2', dose: '', missing: ['dose'] })], checks: [chk({ id: 'clg-2', by: '' })] }));
  const h = G.html(G.split(items, [nn('req-1', 'check_log', 'clg-2', '2026-03-01T10:00:00Z')]), esc);
  assert.match(h, /data-gap="dispense:dsp-2"/);
  assert.match(h, /<button type="button" class="btn" data-gap-fill>Fill<\/button>/);
  assert.match(h, /data-gap-nn>Not needed<\/button>/);
  assert.match(h, /<details[^>]*data-gap-removed><summary>Marked not needed <span class="cnt">1<\/span>/);
  assert.match(h, /data-gap-undo="req-1"/);
  assert.doesNotMatch(h, /\btap\b|phone|laptop|mobile/i);
  assert.match(G.html(G.split([], []), esc), /No gaps in the registers\./);
});
