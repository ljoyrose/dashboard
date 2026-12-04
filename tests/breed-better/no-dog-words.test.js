'use strict';
// Breed Better is cross-species (the owner, 4 Dec 2026): no hard-coded dog words in its text. The words for the animals
// come from the owner's own species row (BLD-species: common_name, plural_word, young_word, group_of_young_word); without one, the
// neutral words (animal, animals, young, birth group). Two checks: every screen as rendered, and every quoted text in the
// three Breed Better files (so a message shown only after a tap is covered too). Invented rows only, no dog names.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const View = require('../../breed-better/hub-view.js');
const Dna = require('../../breed-better/dna-panel.js');
const AddDog = require('../../breed-better/add-dog.js');

const DOG_WORDS = /\b(dogs?|pups?|puppy|puppies|litters?|sires?|dams?|whelp\w*|kennels?|bitch(es)?|studs?)\b/i;
const FILES = ['hub-view.js', 'dna-panel.js', 'add-dog.js'].map((f) => path.resolve(__dirname, '..', '..', 'breed-better', f));
const esc = (s) => String(s).replace(/[&<>"]/g, '');

/** What a person sees or hears: the text between tags, and the aria-label, title, placeholder and alt of each tag. */
function visible(html) {
  const s = String(html).replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ');
  const attrs = [...s.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
  return s.replace(/<[^>]*>/g, ' ').concat(' ', attrs.join(' ')).replace(/\s+/g, ' ');
}
function hits(text) { const m = text.match(new RegExp(DOG_WORDS.source, 'gi')); return m ? [...new Set(m)] : []; }

function T(extra) {
  return Object.assign({
    'BLD-score_scheme.csv': [{ id: 's1', name: 'Invented', species_id: 'sp-x', status: 'active', effective_from: '2026-01-01', target_points: '60', target_is: 'percent' }],
    'BLD-score_band.csv': [
      { id: 'g', scheme_id: 's1', kind: 'gate', label: 'Group G', sort_order: '1' },
      { id: 'a', scheme_id: 's1', kind: 'points', label: 'Group A', sort_order: '2', points_in_band: '100' }],
    'BLD-score_criterion.csv': [
      { id: 'c1', scheme_id: 's1', band_id: 'g', key: 'k1', label: 'Check One', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on', valid_months: '12' },
      { id: 'p1', scheme_id: 's1', band_id: 'a', key: 'pk', label: 'Points check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [
      { id: 'x1', criterion_id: 'c1', answer_match: 'is:ok', gate_outcome: 'pass' }, { id: 'x2', criterion_id: 'c1', answer_match: 'any', gate_outcome: 'fail' },
      { id: 'x7', criterion_id: 'p1', answer_match: 'is:ok', points: '100' }, { id: 'x8', criterion_id: 'p1', answer_match: 'any', points: '0' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'f1' }, { id: 'e2', scheme_id: 's1', subject_id: 'm1' }],
    'BLD-subject.csv': [{ id: 'f1', name: 'Test A', sex: 'F', dob: '2022-01-01' }, { id: 'm1', name: 'Test B', sex: 'M', dob: '2026-06-01' }],
    'BLD-exam.csv': [{ id: 'r1', subject_id: 'f1', r: 'ok', on: '2026-10-20' }, { id: 'r2', subject_id: 'm1', r: 'no', on: '2026-10-07' }],
    'BLD-breeding_rule.csv': [{ rule_key: 'dog.adult_from_months', value: '12', effective_from: '2026-01-01' }],
    'BLD-dna_marker.csv': [{ code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive' }],
    'BLD-dna_result.csv': [{ subject_id: 'f1', marker_code: 'TESTR', copies: '1' }]
  }, extra);
}
const TABS = ['score', 'evidence', 'dogs', 'cal', 'more', 'system', 'archive', 'history', 'dna', 'viewers'];
function screens(t) {
  // the hub's own record of each animal (the Information fold): its sex, colour, chip and births as a mother
  const dogs = { f1: { id: 'f1', sex: 'Female', colour: { name: 'Gold' }, chip: '900000000000001', state: 'Active', littersAsDam: [{}, {}] } };
  const v = { T: t, today: '2026-11-13', esc, dogs, canWrite: () => true, saveSetup: () => Promise.resolve(), setupOn: () => true };
  const out = {};
  TABS.forEach((k) => { View.setState({ dog: 'f1', edit: '', many: '' }); View.setTab(k); out[k] = View.page(v); });
  out.section = View.section(v, 'f1');
  out.add = AddDog.html({ canWrite: () => true, species: () => [{ id: 'sp-x', name: 'X', sexes: ['F', 'M'] }], listCandidates: () => [] }, { mode: 'new', litterId: 'b1' }, { mode: 'new' })
    + AddDog.html({ canWrite: () => true, species: () => [], listCandidates: () => [] }, { mode: 'new' }, { mode: 'new' });
  return out;
}

test('no screen of Breed Better says dog, pup, litter, sire, dam or any other dog word; the neutral words stand in @regression', () => {
  const all = screens(T());
  Object.keys(all).forEach((k) => assert.deepEqual(hits(visible(all[k])), [], k));
  assert.match(visible(all.dogs), /All animals/);
  assert.match(visible(all.score), /Animals/);                                            // the list tab
  assert.match(visible(all.more), /Grades, chances per young, set-up/);
  assert.match(visible(all.dna), /Chances per young[\s\S]*Father[\s\S]*Mother/);
  assert.match(visible(all.score), /2 birth groups/);
  assert.match(visible(all.add), /New young[\s\S]*Young from this birth group\.[\s\S]*New animal/);
});

test('with the owner species row, the same screens use her words (Dogs, pups), and only from that row @regression', () => {
  const t = T({ 'BLD-species.csv': [{ id: 'sp-x', common_name: 'Dog', plural_word: 'Dogs', young_word: 'pup', group_of_young_word: 'litter' }] });
  const all = screens(t);
  assert.match(visible(all.dogs), /All dogs/);
  assert.match(visible(all.more), /Grades, chances per pup, set-up/);
  assert.match(visible(all.dna), /Chances per pup/);
  assert.match(visible(all.score), /2 litters/);
  assert.equal(View.ageGroups(t, '2026-11-13')[0].label, 'Pup');
  const add = AddDog.html({ canWrite: () => true, species: () => [], listCandidates: () => [] }, { mode: 'new', litterId: 'b1', words: { one: 'dog', young: 'pup', group: 'litter' } }, { mode: 'new' });
  assert.match(visible(add), /New pup[\s\S]*Pup from this litter\./);
});

test('no quoted text in the Breed Better files holds a dog word (messages shown only after a tap included) @regression', () => {
  const found = [];
  FILES.forEach((f) => {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    src.split('\n').forEach((line, i) => {
      line = line.replace(/(^|[^:'"\\])\/\/.*$/, '$1');
      for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
        const raw = m[1];
        if (/[{};]/.test(raw) || /^[.#[]|^[\w-]+\[|^article\.|^BLD-[\w-]+(\.csv)?$/.test(raw.trim())) continue;   // CSS, selectors, file names
        const text = raw.replace(/<[^>]*>/g, ' ').replace(/<[^>]*$/, ' ').replace(/^[^<]*>/, ' ');
        if (/^[a-z_.-]+$/.test(text.trim())) continue;   // a key or a class, not words
        hits(text).forEach((w) => found.push(path.basename(f) + ':' + (i + 1) + ' ' + w + ': ' + text.trim()));
      }
    });
  });
  assert.deepEqual(found, []);
});

// Layout (the owner, 4 Dec 2026: "version being high on scroll is not normal… it's a side note"): on every screen the
// thing she came for comes first; side notes (data-meta: details, dates, versions, settings) come after it.
test('on every Breed Better screen, side notes (data-meta) come after the main content (data-main) @regression', () => {
  const all = screens(T({ 'BLD-score_scheme.csv': [{ id: 's1', name: 'Invented', species_id: 'sp-x', status: 'active', effective_from: '2026-01-01', version: '2', target_points: '60', target_is: 'percent' },
    { id: 's0', name: 'Invented', species_id: 'sp-x', status: 'retired', effective_from: '2025-01-01', to_date: '2025-12-31', version: '1' }] }));
  let checked = 0;
  Object.keys(all).forEach((k) => {
    const html = all[k], meta = html.indexOf('data-meta="1"');
    if (meta < 0) return;
    const main = html.indexOf('data-main="1"');
    assert.ok(main >= 0 && main < meta, k + ': a side note comes before the main content');
    checked++;
  });
  assert.ok(checked >= 2, 'the score and My system screens carry side notes');
  // My system: name, then the total, then the groups; the version only under Scheme details, and only with more than one
  const sys = visible(all.system);
  assert.match(sys, /Invented[\s\S]*Groups: 100 of 100[\s\S]*Target 60%[\s\S]*Group G[\s\S]*Scheme details[\s\S]*Version 2/);
  assert.doesNotMatch(sys.slice(0, sys.indexOf('Scheme details')), /version/i);
});

// Records are not screen text (the owner, 4 Dec 2026): a row's source, note or reason, "Owner setting" and setting keys stay off.
test('no Breed Better screen shows a source line, "Owner setting" or a setting key @regression', () => {
  const t = T({ 'BLD-score_scheme.csv': [{ id: 's1', name: 'Invented', species_id: 'sp-x', status: 'active', effective_from: '2026-01-01', target_points: '60', target_is: 'percent', source: 'Invented source note 1 Jan' }],
    'BLD-breeding_rule.csv': [{ rule_key: 'link_kind.enrolled_in.inherit_at_birth', value: 's1', effective_from: '2026-11-01', source: 'Owner setting, Breed Better My system' }],
    'BLD-dna_marker.csv': [{ code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive', source: 'Invented paper' }] });
  t['BLD-score_criterion.csv'][0].authority = 'Invented authority';
  const all = screens(t);
  Object.keys(all).forEach((k) => {
    const text = visible(all[k]);
    assert.doesNotMatch(text, /Source:|Owner setting|Invented source|Invented paper|Invented authority/, k);
    assert.doesNotMatch(text, /\b[a-z_]+\.[a-z_]+\.[a-z_]+\b/, k);   // a setting key such as link_kind.enrolled_in.inherit_at_birth
  });
  assert.match(visible(all.system), /On since 1 Nov 2026/);
});
