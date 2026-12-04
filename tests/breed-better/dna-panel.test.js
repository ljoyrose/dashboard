'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Dna = require('../../breed-better/dna-panel.js');

const esc = (s) => String(s).replace(/[&<>"]/g, '');
/* invented test rows in the live column shape; no real dogs */
const T = {
  'BLD-dna_marker.csv': [
    { code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive', copies_0: 'clear', copies_1: 'carrier', copies_2: 'affected', breeding_rule: 'Never carrier x carrier.', source: 'example source' },
    { code: 'TESTD', name: 'Dominant example', inheritance_mode: 'dominant risk factor (dose)', copies_0: 'none', copies_1: 'AT RISK', copies_2: 'AT RISK, two copies', breeding_rule: 'One copy is enough.' },
    { code: 'TESTX', name: 'X-linked example', inheritance_mode: 'X-linked recessive' }],
  'BLD-dna_result.csv': [
    { subject_id: 'a1', marker_code: 'TESTR', copies: '1', genotype: 'N/r', tested_on: '2026-03-02', lab: 'Lab A' },
    { subject_id: 'a1', marker_code: 'testd', copies: '1' },
    { subject_id: 'a1', marker_code: 'OTHER', interpretation: 'Clear' },
    { subject_id: 'a2', marker_code: 'TESTR', copies: '0' }]
};

test('a recessive test: 1 copy carries; a dominant or risk-factor test: 1 copy is enough', () => {
  const m = Dna.markers(T);
  assert.equal(Dna.kindOf(m.testr, 1), 'carrier');
  assert.equal(Dna.kindOf(m.testr, 2), 'affected');
  assert.equal(Dna.kindOf(m.testd, 1), 'affected');
  assert.equal(Dna.kindOf(m.testd, 0), 'clear');
  assert.equal(Dna.kindOf(null, null), 'unknown');
});

test('copies come from the copies cell, else from the lab words', () => {
  assert.equal(Dna.copiesOf({ copies: '2' }), 2);
  assert.equal(Dna.copiesOf({ interpretation: 'Clear' }), 0);
  assert.equal(Dna.copiesOf({ interpretation: 'Carrier' }), 1);
  assert.equal(Dna.copiesOf({ interpretation: 'Affected' }), 2);
  assert.equal(Dna.copiesOf({ interpretation: 'see report' }), null);
});

test('results are worst first, with the marker row words; an unknown marker says so', () => {
  const r = Dna.results(T, 'a1');
  assert.deepEqual(r.map((x) => [x.code, x.kind]), [['testd', 'affected'], ['TESTR', 'carrier'], ['OTHER', 'unknown']]);   // no marker row: Not read, never Clear (4 Dec 2026)
  assert.equal(r[1].meaning, 'carrier');
  assert.equal(Dna.worst(r), 'affected');
  const html = Dna.card(T, 'a1', esc);
  assert.match(html, /1 Carrier[\s\S]*1 Affected or at risk[\s\S]*1 Not read/);   // the unlisted test is no longer counted Clear
  assert.match(html, /N\/r: carrier · 2 Mar 2026 · Lab A/);
  assert.match(html, /test not in the marker list/);
  assert.equal(Dna.card(T, 'a3', esc), '');
});

test('probability per puppy follows each parent passing the variant at copies / 2', () => {
  assert.deepEqual(Dna.perPuppy(1, 1), { 0: 0.25, 1: 0.5, 2: 0.25 });
  assert.deepEqual(Dna.perPuppy(0, 1), { 0: 0.5, 1: 0.5, 2: 0 });
  assert.deepEqual(Dna.perPuppy(2, 0), { 0: 0, 1: 1, 2: 0 });
});

test('the calculator offers only tests it can work, and shows the row breeding rule and source', () => {
  assert.deepEqual(Dna.calcMarkers(T).map((m) => m.code), ['TESTR', 'TESTD']);
  const html = Dna.calc(T, { code: 'TESTR', sire: 1, dam: 1 }, esc);
  assert.match(html, /clear[\s\S]*25%[\s\S]*carrier[\s\S]*50%[\s\S]*affected[\s\S]*25%/);
  assert.match(html, /Never carrier x carrier\./);
  assert.match(html, /Source: example source/);
  assert.doesNotMatch(html, /TESTX/);
});

/* 4 Dec 2026, the owner: "remove all CDDY and IVDD results, it's beta only, remove all". Hidden = a marker row with status
   hidden or beta; the result rows stay in the sheet. Invented codes and ids only. */
const H = {
  'BLD-dna_marker.csv': [
    { code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive', copies_0: 'clear', copies_1: 'carrier', copies_2: 'affected' },
    { code: 'BETA1', name: 'Beta example', inheritance_mode: 'autosomal dominant risk factor', copies_1: 'at risk example wording', breeding_rule: 'beta pairing rule', status: 'beta' },
    { code: 'COL-UNCONF-1', name: 'Unconfirmed column', status: 'hidden' }],
  'BLD-dna_result.csv': [
    { subject_id: 's1', marker_code: 'TESTR', copies: '1' }, { subject_id: 's1', marker_code: 'beta1', copies: '1' },
    { subject_id: 's1', marker_code: 'COL-UNCONF-1', interpretation: 'Clear' }, { subject_id: 's1', marker_code: 'NOT-LISTED', copies: '0', interpretation: 'Clear' },
    { subject_id: 's2', marker_code: 'TESTR', copies: '1' }, { subject_id: 's2', marker_code: 'BETA1', copies: '1' }, { subject_id: 's2', marker_code: 'NOT-LISTED', copies: '1' }]
};

test('a hidden or beta marker and every result for it are not shown, in the card, set-up or calculator @regression', () => {
  const r = Dna.results(H, 's1');
  assert.deepEqual(r.map((x) => [x.code, x.kind]), [['TESTR', 'carrier'], ['NOT-LISTED', 'unknown']]);
  const card = Dna.card(H, 's1', esc), screen = Dna.screen(H, {}, esc, '2026-12-04');
  for (const html of [card, screen]) {
    assert.doesNotMatch(html, /BETA1|COL-UNCONF-1|at risk example wording|beta pairing rule/);
  }
  assert.deepEqual(Dna.calcMarkers(H).map((m) => m.code), ['TESTR']);
  assert.equal(Dna.hidden(H['BLD-dna_marker.csv'][1]), true);
  assert.equal(Dna.hidden(H['BLD-dna_marker.csv'][0]), false);
});

test('a test not in the marker list is Not read, never Clear or Carrier, and never paired @regression', () => {
  const nl = Dna.results(H, 's1').find((x) => x.code === 'NOT-LISTED');
  assert.equal(nl.kind, 'unknown'); assert.equal(nl.copies, null); assert.equal(nl.meaning, '');
  assert.match(Dna.card(H, 's1', esc), /Not read[^]*test not in the marker list/);
  const odds = Dna.pupOdds(H, 's1', 's2');
  assert.deepEqual(odds.map((o) => o.code), ['TESTR']);   // the beta and unlisted tests give no pup chances
});
