'use strict';
/**
 * fit_to_breed (29 Nov 2026): the vet's Fit to Breed form can be saved, so Breed Better can score the clinical exam,
 * conformation, history, body condition and handling. Owner only, off until TABLE_ON_fit_to_breed, rows only added.
 * Invented dog and values only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 29, 10, 0, 0);
const DOG = 'sub-test-1';
function env(on) {
  const e = standardEnv({ nowMs: NOW, props: on === false ? {} : { TABLE_ON_fit_to_breed: 'true' } });
  e.addFile('BLD-fit_to_breed.csv', fx.headerOnly(e.ctx.TABLES.fit_to_breed.columns));
  const subj = ['id,tenant_id,name', DOG + ',' + fx.TENANT + ',Dog A'].join('\r\n') + '\r\n';
  const f = e.file('BLD-subject.csv');
  if (f.length) { f[0].content = subj; f[0].sheet = undefined; } else e.addFile('BLD-subject.csv', subj);
  return e;
}
const as = (e, who, fields) => save(e, req(e, { code: e.codes[who], table: 'fit_to_breed', fields }));
const FULL = { subject_id: DOG, assessed_on: '2026-08-13', outcome: 'fit', clinical_finding: 'normal', conformation_meets: '10', history_finding: 'clear', bcs: '5', handling_finding: 'tolerant', vet_name: 'Vet A' };

test('fit_to_breed: the owner saves one vet check row with every scored field, stamped with who and when @regression', () => {
  const e = env();
  const r = as(e, 'owner', FULL);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.status, 'saved');
  const rows = e.text('BLD-fit_to_breed.csv').trim().split(/\r?\n/).map((l) => l.split(','));
  const row = Object.fromEntries(rows[0].map((h, i) => [h, rows[rows.length - 1][i] || '']));
  assert.equal(rows.length, 2, 'one row added');
  assert.equal(row.subject_id, DOG);
  assert.equal(row.assessed_on, '2026-08-13');
  assert.equal(row.handling_finding, 'tolerant');
  assert.equal(row.conformation_meets, '10');
  assert.ok(row.entered_at && row.entered_by, 'stamped');
});

test('fit_to_breed: staff cannot save it, and it is refused while the switch is off', () => {
  assert.equal(as(env(), 'staff', FULL).ok, false);
  assert.equal(as(env(false), 'owner', FULL).ok, false);
});

test('fit_to_breed: words are lower-case keys; conformation 0-10, body condition 1-9, valid_until not before the check', () => {
  const e = env();
  const bad = (f, col) => { const r = as(e, 'owner', Object.assign({}, FULL, f)); assert.equal(r.ok, false, JSON.stringify(r)); assert.match(JSON.stringify(r), new RegExp(col)); };
  bad({ handling_finding: 'Some Concern' }, 'handling_finding');
  bad({ conformation_meets: '11' }, 'conformation_meets');
  bad({ bcs: '0' }, 'bcs');
  bad({ valid_until: '2026-01-01' }, 'valid_until');
  bad({ assessed_on: '' }, 'assessed_on');
});
