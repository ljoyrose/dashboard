import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const { human } = req('../show-note.js');
const day = (iso, year) => new Intl.DateTimeFormat('en-GB', Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, year ? { year: 'numeric' } : {})).format(new Date(iso + 'T12:00:00Z'));
const ON = day('2026-11-20'), ON_YEAR = day('2026-11-20', true);
const HOWS = [undefined, 'tapped', 'typed', 'site_tap', 'scanned', 'paper', 'owner_note'];
const every = (t, want) => HOWS.forEach((how) => assert.equal(human(t, { how }), want, how + ': ' + t));

const TYPED = [
  'ate sesame seeds', 'grass seed removed from left ear', 'Grass seeds', 'Seeds in coat', 'seed', 'seeding tray knocked over', 'garden seeded, keep off',
  'import licence checked', 'Import Licence', 'imported food, new brand', 'importing a new batch', 'imports held at the gate', `Imported ${ON}`, 'imported from abroad',
  'catch-up feed at 3pm', 'late catch-up', 'Catch-ups', 'catch up feed',
  'chip migrated to the shoulder', 'migration of the chip under the skin', 'migrating birds on the field',
  'backfilled the hole by the gate', `backfill the trench, ${ON}`
];

test('words a person typed stay in the sentence, however the note was recorded', () => { TYPED.forEach((t) => every(t, t)); });

test('a clause that is wholly script text is still hidden', () => {
  [`backfill ${ON}`, `backfill Sample ${ON}`, 'Backfilled by Sample Person on 2026-11-20', `back-fill ${ON_YEAR}`, `seeded by script ${ON_YEAR}`, 'Migrated from the system'].forEach((t) => every(t, ''));
});

test('with no word on how it was recorded, a file or script remark and a name-and-date stamp still hide', () => {
  ['Imported from sample.csv, row 4', 'imported by the script', 'imported from a file'].forEach((t) => assert.equal(human(t), '', t));
  assert.equal(human(`Collected, Sample ${ON}; bedding changed`), 'bedding changed');
});

test('a mix keeps every typed word and drops only the script clause', () => {
  every(`ate sesame seeds. backfill ${ON}`, 'ate sesame seeds');
  every(`backfill Sample ${ON}; grass seed in paw`, 'grass seed in paw');
  every(`import licence seen\nbackfill ${ON}\ncatch-up feed at 3pm`, 'import licence seen. catch-up feed at 3pm');
});

test('in a note a person recorded, a dose count or a record id hides the clause only when nothing else is in it', () => {
  HOWS.filter(Boolean).forEach((how) => {
    const h = (t) => human(t, { how });
    assert.equal(h('dose 2 of 4 refused'), 'dose 2 of 4 refused', how);
    assert.equal(h('Given in the clinic (dose 1 of 1)'), 'Given in the clinic (dose 1 of 1)', how);
    assert.equal(h('spat out clg-20261205-194000-mx002 tablet'), 'spat out clg-20261205-194000-mx002 tablet', how);
    assert.equal(h('dose 2 of 4'), '', how);
    assert.equal(h('dose 2 of 4, from clg-20261205-194000-mx002'), '', how);
    assert.equal(h('from clg-20261205-194000-mx002'), '', how);
  });
});

test('a note an import or a bulk save wrote stays hidden, and a dose source is never shown', () => {
  ['import', 'bulk'].forEach((how) => assert.equal(human('ate sesame seeds', { how }), ''));
  assert.equal(human('import licence', { table: 'dispense', col: 'source' }), '');
});

const SHOWN = 'ate sesame seeds';
const type = { id: 't1', type_key: 'daily_look', label: 'Daily look', target: 'dog', every_days: '1', effective_from: '2026-01-01' };
const log = { id: 'l1', check_type_id: 't1', subject_id: 'd1', outcome: 'ok', happened_at: '2026-12-10T09:00:00Z', taken_at: '2026-12-10T09:00:00Z', how_recorded: 'tapped', note: SHOWN + `. backfill ${ON}` };
const v = { types: [type], logs: [log], today: '2026-12-10', files: [], links: [], rules: [], settings: [], records: {}, dogs: [{ id: 'd1' }], areas: [], litters: [], esc: String, dmy: String };

test('screens and prints that use the rule show the typed words', () => {
  const J = req('../../../jobs-view.js'), C = req('../../../job-calendar.js'), K = req('../../../checks-register.js'), M = req('../../../meds-register.js');
  assert.match(J.historyHtml(v, { subject_id: 'd1' }, ''), new RegExp(SHOWN));
  assert.equal(C.dogIndex(v).dogs.d1.dailylook.lines['2026-12-10'][0].note, SHOWN);
  assert.ok(JSON.stringify(K.build([log], { month: '2026-12', types: [type], subject: () => 'x' })).includes(SHOWN));
  const dose = { id: 'm1', subject_id: 'd1', given_on: '2026-12-10', product: 'Sample', dose_volume: '1 ml', reason: 'grass seed in ear', note: '' };
  assert.ok(JSON.stringify(M.build(M.combine([dose], [], [], '2026-12-10', []), { month: '2026-12', dog: () => ({ name: 'x' }) })).includes('grass seed in ear'));
});
