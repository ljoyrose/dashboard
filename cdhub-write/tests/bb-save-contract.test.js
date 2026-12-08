'use strict';
/**
 * Breed Better saves through the save script's own field rules (4 Dec 2026). The browser test stubbed the save, so a plain
 * date in happened_at reached the live script and was refused ("Use a date and time with its time zone"). Here the payloads
 * the Breed Better page really builds (breed-better/hub-view.js) are sent through the real validation. Invented ids only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save, DEFAULT_NOW } = require('./harness');
const fx = require('./fixtures');
const View = require('../../breed-better/hub-view.js');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(DEFAULT_NOW));
const NOW_ISO = new Date(DEFAULT_NOW).toISOString();

function env() {
  const e = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true', TABLE_ON_fit_to_breed: 'true' } });
  const t = e.props.TENANT_ID;
  const row = { id: 'cty-programme_looks-1', tenant_id: t, type_key: 'programme_looks', label: 'Programme and looks', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'test' };
  e.addFile('BLD-check_type.csv', TYPE_H.join(',') + '\r\n' + TYPE_H.map((h) => row[h] || '').join(',') + '\r\n');
  e.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  e.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  e.addFile('BLD-fit_to_breed.csv', fx.headerOnly(e.ctx.TABLES.fit_to_breed.columns));
  return e;
}
const owner = (e, table, fields) => save(e, req(e, { code: e.codes.owner, table, fields }));

test('a Breed Better check for today is accepted by the save script, with a zoned time @regression', () => {
  const e = env();
  const f = View.checkFields('cty-programme_looks-1', 'sub-test-a', TODAY, 'ok', '', TODAY, NOW_ISO);
  assert.match(f.happened_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
  const r = owner(e, 'check_log', f);
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('a Breed Better check for an earlier day is accepted: 12:00 London on that day, kept on purpose @regression', () => {
  const e = env();
  const f = View.checkFields('cty-programme_looks-1', 'sub-test-a', '2026-09-01', 'concern', 'a note', TODAY);
  assert.equal(f.happened_at, '2026-09-01T11:00:00.000Z');   // 12:00 BST
  assert.equal(f.confirm_unusual, 'yes');
  const r = owner(e, 'check_log', f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(View.londonNoon('2026-12-01'), '2026-12-01T12:00:00.000Z');   // 12:00 GMT
});

test('the old plain-date payload is what the script refused (the guard this test keeps)', () => {
  const e = env();
  const r = owner(e, 'check_log', { check_type_id: 'cty-programme_looks-1', subject_id: 'sub-test-a', happened_at: TODAY, outcome: 'ok', note: '', how_recorded: 'typed' });
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /time zone/);
  assert.equal(View.plainErr({ message: r.message + ' ' + JSON.stringify(r.fields || {}) }), 'Not saved: check the date and try again.');   // the owner never sees time words
});

test('a Breed Better Fit to Breed answer (date only) is accepted as the page builds it', () => {
  const e = env();
  const r = owner(e, 'fit_to_breed', { subject_id: 'sub-test-a', assessed_on: '2026-10-01', bcs: '5' });
  assert.equal(r.ok, true, JSON.stringify(r));
});
