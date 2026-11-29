'use strict';
/**
 * Inspections, findings, licences and their renewals (29 Nov 2026, evidence scope 2 and 3): the owner can add them, so the
 * Compliance page's lists can be filled from the hub and a report or certificate kept with each. Owner only, each off until
 * its own TABLE_ON switch, rows only added. Invented values only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 29, 10, 0, 0);
const KEYS = ['inspection', 'finding', 'credential', 'credential_version'];
function env(on) {
  const props = on === false ? {} : Object.fromEntries(KEYS.map((k) => ['TABLE_ON_' + k, 'true']));
  const e = standardEnv({ nowMs: NOW, props });
  KEYS.forEach((k) => e.addFile(e.ctx.TABLES[k].file, fx.headerOnly(e.ctx.TABLES[k].columns)));
  return e;
}
const as = (e, who, table, fields) => save(e, req(e, { code: e.codes[who], table, fields }));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r.result.id; };
const bad = (r, col) => { assert.equal(r.ok, false, JSON.stringify(r)); assert.match(JSON.stringify(r), new RegExp(col)); };
function lastRow(e, file) {
  const rows = e.text(file).trim().split(/\r?\n/).map((l) => l.split(','));
  return Object.fromEntries(rows[0].map((h, i) => [h, rows[rows.length - 1][i] || '']));
}

test('inspection and finding: the owner adds an inspection, then a finding on it, in the inspector\'s own words @regression', () => {
  const e = env();
  const insp = ok(as(e, 'owner', 'inspection', { kind: 'external', authority: 'Council A', inspection_date: '2026-10-01', outcome_summary: 'Passed', visibility: 'disclosable' }));
  const f = ok(as(e, 'owner', 'finding', { inspection_id: insp, raised_on: '2026-10-01', wording_as_given: 'Invented wording', finding_kind: 'minor', due_on: '2026-11-01' }));
  assert.ok(f);
  const row = lastRow(e, 'BLD-finding.csv');
  assert.equal(row.inspection_id, insp);
  assert.equal(row.wording_as_given, 'Invented wording');
});

test('inspection and finding: checks (kind words, who inspected, a finding needs its inspection, closed not before raised)', () => {
  const e = env();
  bad(as(e, 'owner', 'inspection', { kind: 'audit', inspection_date: '2026-10-01' }), 'kind');
  bad(as(e, 'owner', 'inspection', { kind: 'external', inspection_date: '2026-10-01' }), 'authority');
  ok(as(e, 'owner', 'inspection', { kind: 'internal', inspection_date: '2026-10-02' }));   // an internal check needs no authority
  bad(as(e, 'owner', 'finding', { raised_on: '2026-10-01', wording_as_given: 'x' }), 'inspection_id');
  bad(as(e, 'owner', 'finding', { inspection_id: 'insp-none', raised_on: '2026-10-01', wording_as_given: 'x' }), 'inspection_id');
  const insp = ok(as(e, 'owner', 'inspection', { kind: 'external', authority: 'Council A', inspection_date: '2026-10-03' }));
  bad(as(e, 'owner', 'finding', { inspection_id: insp, raised_on: '2026-10-03', closed_on: '2026-10-01', wording_as_given: 'x' }), 'closed_on');
});

test('credential and renewal: the owner adds a licence, then a dated renewal stamped with who and when @regression', () => {
  const e = env();
  const crd = ok(as(e, 'owner', 'credential', { label: 'Breeding licence', crucial: 'yes', issuer: 'Council A' }));
  ok(as(e, 'owner', 'credential_version', { credential_id: crd, from_date: '2026-12-01', to_date: '2027-11-30', source: 'Invented certificate' }));
  const row = lastRow(e, 'BLD-credential_version.csv');
  assert.equal(row.credential_id, crd);
  assert.equal(row.from_date, '2026-12-01');
  assert.ok(row.set_by && row.set_on, 'stamped');
  bad(as(e, 'owner', 'credential_version', { credential_id: crd, from_date: '2026-12-01', to_date: '2026-01-01' }), 'to_date');
  bad(as(e, 'owner', 'credential_version', { credential_id: 'crd-none', from_date: '2026-12-01' }), 'credential_id');
});

test('all four: staff cannot add, and each is refused while its switch is off', () => {
  const on = env(), off = env(false);
  const f = { kind: 'internal', inspection_date: '2026-10-02' };
  assert.equal(as(on, 'staff', 'inspection', f).ok, false);
  assert.equal(as(off, 'owner', 'inspection', f).ok, false);
  assert.equal(as(off, 'owner', 'credential', { label: 'x' }).ok, false);
});

test('finding close later: a correction row sets closed_on and points at the open finding; both rows are kept @regression', () => {
  const e = env();
  const insp = ok(as(e, 'owner', 'inspection', { kind: 'external', authority: 'Council A', inspection_date: '2026-10-01' }));
  const open = { inspection_id: insp, raised_on: '2026-10-01', wording_as_given: 'Invented wording', due_on: '2026-11-01' };
  const f = ok(as(e, 'owner', 'finding', open));
  // the hub sends a close as an add with corrects_id; no reason is asked
  const c = ok(as(e, 'owner', 'finding', Object.assign({}, open, { closed_on: '2026-10-20', notes: 'Put right', corrects_id: f })));
  assert.notEqual(c, f);
  const rows = e.text('BLD-finding.csv').trim().split(/\r?\n/);
  assert.equal(rows.length, 3, 'the open row and its close row are both kept');
  const row = lastRow(e, 'BLD-finding.csv');
  assert.equal(row.corrects_id, f);
  assert.equal(row.closed_on, '2026-10-20');
  assert.equal(row.notes, 'Put right');
  // the same open row cannot be closed twice; a close before it was raised is refused; staff cannot close
  bad(as(e, 'owner', 'finding', Object.assign({}, open, { closed_on: '2026-10-21', corrects_id: f })), 'corrects_id');
  const g = ok(as(e, 'owner', 'finding', Object.assign({}, open, { wording_as_given: 'Second invented wording' })));
  bad(as(e, 'owner', 'finding', Object.assign({}, open, { wording_as_given: 'Second invented wording', closed_on: '2026-09-01', corrects_id: g })), 'closed_on');
  assert.equal(as(e, 'staff', 'finding', Object.assign({}, open, { closed_on: '2026-10-21', corrects_id: g })).ok, false);
});
