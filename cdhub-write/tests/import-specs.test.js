'use strict';
/** Import and export, PR 1: cdhub/import-specs.json is the browser's copy of the save script's TABLES (Specs.gs). It is
 *  generated, never edited: this fails when Specs.gs changes and the copy was not rebuilt
 *  (node cdhub-write/tools/import-specs.js), so a template can never ask for a column the script would refuse. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const G = require('../tools/import-specs.js');

test('the committed copy matches Specs.gs exactly (rebuild with node cdhub-write/tools/import-specs.js)', () => {
  assert.equal(fs.readFileSync(G.OUT, 'utf8'), G.text());
});

test('every table anyone can add to is there with its file, roles and fields; none without an add', () => {
  const T = G.build().tables;
  for (const [k, t] of Object.entries(T)) {
    assert.match(t.file, /^BLD-[a-z_]+\.csv$/, k);
    assert.ok(t.add.length, k);
    assert.ok(Object.keys(t.input).length, k);
    for (const [n, f] of Object.entries(t.input)) {
      assert.match(f.type, /^[a-z_]+$/, `${k}.${n}`);
      if (f.type === 'enum') assert.ok(Array.isArray(f.values) && f.values.length, `${k}.${n} enum has its values`);
    }
  }
  assert.equal(T.check_value, undefined, 'no add: no template');
});

test('job results can name an item: check_log item_id looks up the items table (no new script route needed)', () => {
  const T = G.build().tables;
  assert.deepEqual(T.check_log.input.item_id, { type: 'ref', lookup: 'items' });
  assert.equal(T.check_log.lookups.items.file, 'BLD-items.csv');
  assert.ok(T.items.input.kind_key.required && T.items.input.item_no.required);
  assert.ok(T.item_kinds.input.label.required);
  assert.deepEqual(T.items.add, ['OWNER']);
});

test('approval-held tables are marked pending, so the import can leave them out', () => {
  const T = G.build().tables;
  for (const k of ['person', 'household', 'household_member', 'subject_owner', 'sale', 'occupancy_out']) assert.equal(T[k].pending, true, k);
  assert.equal(T.check_log.pending, false);
});
