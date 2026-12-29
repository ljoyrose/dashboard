import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const D = req('../due.js');
const W = req('../../../../cdhub-write/records/due.js');

const dose = (id, extra) => Object.assign({ id, subject_id: 'sub-test-dog-1', given_on: '2026-12-01', product: 'Sample Drops' }, extra || {});
const link = (from, to, extra) => Object.assign({ id: 'lnk-' + from, from_table: 'dispense', from_id: from, role: 'copy_of', to_table: 'check_log', to_id: to, from_date: '2026-12-01', to_date: '' }, extra || {});

const DISP = [
  dose('dsp-link'),
  dose('dsp-text', { note: 'from clg-20261201-090000-aa01' }),
  dose('dsp-own', { note: 'dose 1 of 4', source: 'staff phone' })
];
const LINKS = [link('dsp-link', 'clg-20261201-090000-aa09')];

for (const [name, M] of [['staff', D], ['write', W]]) {
  test(name + ': a dose paired by a copy_of link, a dose paired by its text and an unpaired dose each count once', () => {
    assert.deepEqual(M.ownRows({ dispense: DISP, links: LINKS }, 'dispense').map((r) => r.id), ['dsp-own']);
  });

  test(name + ': with no links the text pairing is as before', () => {
    assert.deepEqual(M.ownRows({ dispense: DISP }, 'dispense').map((r) => r.id), ['dsp-link', 'dsp-own']);
  });

  test(name + ': an ended link, another role or another table does not pair', () => {
    const links = [
      link('dsp-link', 'clg-x1', { to_date: '2026-12-02' }),
      link('dsp-own', 'clg-x2', { role: 'evidence' }),
      link('dsp-own', 'fil-x3', { to_table: 'files' }),
      link('dsp-own', 'clg-x4', { from_table: 'weight' })
    ];
    assert.deepEqual(M.ownRows({ dispense: DISP, links }, 'dispense').map((r) => r.id), ['dsp-link', 'dsp-own']);
  });

  test(name + ': an Amend of a link-paired or text-paired dose pairs through its corrects_id chain', () => {
    const disp = [
      dose('dsp-link'),
      dose('dsp-link-a', { corrects_id: 'dsp-link', dose_volume: '1 ml' }),
      dose('dsp-link-b', { corrects_id: 'dsp-link-a', dose_volume: '2 ml' }),
      dose('dsp-text', { note: 'from clg-20261201-090000-aa01' }),
      dose('dsp-text-a', { corrects_id: 'dsp-text', note: 'dose corrected' }),
      dose('dsp-own'),
      dose('dsp-own-a', { corrects_id: 'dsp-own', dose_volume: '3 ml' })
    ];
    assert.deepEqual(M.ownRows({ dispense: disp, links: LINKS }, 'dispense').map((r) => r.id), ['dsp-own-a']);
  });

  test(name + ': a corrects_id loop does not hang', () => {
    const disp = [dose('dsp-x', { corrects_id: 'dsp-y' }), dose('dsp-y', { corrects_id: 'dsp-x' }), dose('dsp-z')];
    assert.deepEqual(M.ownRows({ dispense: disp }, 'dispense').map((r) => r.id), ['dsp-z']);
  });

  test(name + ': a link-paired job and its dose are one record of the medicine job for the dog', () => {
    const types = [{ id: 'ct-med', type_key: 'medicine', label: 'Medicine given', target: 'dog', every_days: '1', effective_from: '2026-11-01' }];
    const logs = [{ id: 'clg-20261201-090000-aa09', check_type_id: 'ct-med', subject_id: 'sub-test-dog-1', outcome: 'ok', happened_at: '2026-12-01T09:00:00Z' }];
    const target = { subject_id: 'sub-test-dog-1' };
    const withLink = M.forTarget(types, logs, target, '2026-12-01', [], { records: { dispense: [dose('dsp-link')], links: LINKS } });
    const without = M.forTarget(types, logs, target, '2026-12-01', [], { records: { dispense: [], links: [] } });
    assert.deepEqual(withLink.map((j) => [j.type_key, j.status, j.last_done, j.done_today]), without.map((j) => [j.type_key, j.status, j.last_done, j.done_today]));
  });
}
