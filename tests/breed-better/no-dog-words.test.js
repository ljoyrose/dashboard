'use strict';
// Breed Better is cross-species (the owner, 4 Dec 2026): no hard-coded dog words in its text. The words for the animals
// come from the owner's own species row (BLD-species: common_name, plural_word, young_word, group_word); without one, the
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
  const v = { T: t, today: '2026-11-13', esc, canWrite: () => true, saveSetup: () => Promise.resolve(), setupOn: () => true };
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
  assert.match(visible(all.add), /New young[\s\S]*Young from this birth group\.[\s\S]*New animal/);
});

test('with the owner species row, the same screens use her words (Dogs, pups), and only from that row @regression', () => {
  const t = T({ 'BLD-species.csv': [{ id: 'sp-x', common_name: 'Dog', plural_word: 'Dogs', young_word: 'pup', group_word: 'litter' }] });
  const all = screens(t);
  assert.match(visible(all.dogs), /All dogs/);
  assert.match(visible(all.more), /Grades, chances per pup, set-up/);
  assert.match(visible(all.dna), /Chances per pup/);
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
