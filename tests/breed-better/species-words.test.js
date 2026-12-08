'use strict';
// The species words (the overseer's ruling, 4 Dec 2026): her own tenant-scoped dated setting rows in BLD-breeding_rule
// (species.<id>.<word>) come first, then the platform's BLD-species row, then the neutral word. The newest row in force
// wins; a same-day change is a later row. Invented rows only.
const test = require('node:test');
const assert = require('node:assert');
const View = require('../../breed-better/hub-view.js');

const base = () => ({
  'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', species_id: 'x' }],
  'BLD-species.csv': [{ id: 'sp-x', code: 'x', common_name: 'Example', young_word: 'kit', group_of_young_word: 'brood' }]
});
const rule = (k, v, from) => ({ rule_key: 'species.sp-x.' + k, value: v, effective_from: from || '2026-12-01', source: 'Breed Better My system' });

test('her own setting row wins over the platform species row; the platform row over the neutral word @regression', () => {
  const T = base();
  assert.equal(View.ageGroups(Object.assign({ 'BLD-breeding_rule.csv': [{ rule_key: 'dog.adult_from_months', value: '12', effective_from: '2026-01-01' }] }, T), '2026-12-04')[0].label, 'Kit');
  T['BLD-breeding_rule.csv'] = [{ rule_key: 'dog.adult_from_months', value: '12', effective_from: '2026-01-01' }, rule('young_word', 'pup'), rule('plural_word', 'Examples'), rule('young_word', 'whelp', '2027-01-01')];
  assert.equal(View.ageGroups(T, '2026-12-04')[0].label, 'Pup');          // hers, in force today
  assert.equal(View.ageGroups(T, '2026-11-30')[0].label, 'Kit');          // before her row: the platform word
  assert.equal(View.ageGroups(T, '2027-01-02')[0].label, 'Whelp');        // her later row from its own date
  T['BLD-breeding_rule.csv'].push(rule('young_word', 'cub', '2026-12-01'));   // a same-day change is a later row
  assert.equal(View.ageGroups(T, '2026-12-04')[0].label, 'Cub');
  T['BLD-species.csv'] = [];
  T['BLD-breeding_rule.csv'] = [{ rule_key: 'dog.adult_from_months', value: '12', effective_from: '2026-01-01' }];
  assert.equal(View.ageGroups(T, '2026-12-04')[0].label, 'Young');        // neither: the neutral word
});
