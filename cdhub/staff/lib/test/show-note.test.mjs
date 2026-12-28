import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { human: H } = createRequire(import.meta.url)('../show-note.js');

// What a person typed is shown as typed.
assert.equal(H('At the vet', { how: 'tapped' }), 'At the vet');
assert.equal(H('ear clean, seen by vet'), 'ear clean, seen by vet');
assert.equal(H('rule out infection', { how: 'typed' }), 'rule out infection');
assert.equal(H('Room 3 Dec: new bedding'), 'Room 3 Dec: new bedding');
assert.equal(H('Seen 3 Dec, fine'), 'Seen 3 Dec, fine');
assert.equal(H('COVID-19 room shut'), 'COVID-19 room shut');
assert.equal(H(''), '');
assert.equal(H(null), '');
// A dose's source is never shown; a dose count is an app note, never shown; what a person typed and the reason show.
assert.equal(H('dose 1 of 2', { table: 'dispense', col: 'note' }), '');
assert.equal(H('2 of 4'), '');
assert.equal(H('dose 3 of 4', { how: 'tapped' }), '');
assert.equal(H('with food', { table: 'dispense', col: 'note' }), 'with food');
assert.equal(H('one of the two pups ate', { how: 'typed' }), 'one of the two pups ate');
assert.equal(H('Vet record, file', { table: 'dispense', col: 'source' }), '');
assert.equal(H('routine parasite control', { table: 'dispense', col: 'reason' }), 'routine parasite control');
// A row an import or a bulk save wrote shows no note.
assert.equal(H('Checked', { how: 'import' }), '');
assert.equal(H('Checked', { how: 'bulk' }), '');
// Text a script wrote: record ids, provenance, rule wording, name-and-date stamps. Hidden whole.
for (const t of [
  'from clg-20261205-194000-mx002',
  'dose 2 of 4, pack collected 13 Aug 2026 (vet file). Weekday rule.',
  'void: not used under the first-Saturday rule',
  'Fed by Alex Bee; amount from rule 3',
  'Added by the daily job 5 Dec 2026',
  'Scheduled from the supply row',
  'derived from WHERE? on 2026-11-02',
  'Collected, Alex 3 Nov',
  'Moved (Alex 3 Dec)',
  'Alex 20 Nov (answer log)',
  'licence-schedule label from the register.',
  'Room H5/2 with dam, lit-3',
  'supplied to stock, not a dose',
  'Imported from file.csv, row 4.'
]) assert.equal(H(t), '', t);
// A person's note loses only the system clause.
assert.equal(H('quiet today. backfill 20 Nov', { how: 'tapped' }), 'quiet today');
assert.equal(H('ate well. from clg-20261205-194000-mx002', { how: 'typed' }), 'ate well');
// A note a person recorded on a site tap shows, id-like words and "added by" included; an unrecorded one with the same words does not.
assert.equal(H('covid-19 booster', { how: 'site_tap' }), 'covid-19 booster');
assert.equal(H('covid-19 booster', { how: 'tapped' }), 'covid-19 booster');
assert.equal(H('added by the vet nurse', { how: 'site_tap' }), 'added by the vet nurse');
assert.equal(H('covid-19 booster', { how: 'app' }), '');
assert.equal(H('ate well. from clg-20261205-194000-mx002', { how: 'site_tap' }), 'ate well');
