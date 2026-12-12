'use strict';
// CHANGE LOG STARTED BY THE OWNER'S PATHS (1.5.58, 9 Dec 2026, overseer). The change log existed nowhere, so every switch
// flip and Set up on the owner page refused ("does not exist yet"). The owner-only paths now make it, empty, with exactly
// its own columns, inside their lock and before any other change. A log with other columns still refuses; staff edits
// still refuse when it is missing. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const LOG = 'BLD-audit_log.csv';
function envO(props) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct' }, props || {}) });
  env.email = 'owner@example.test';
  return env;
}
const logRows = (env) => env.rows(LOG);

test('a missing change log is made once by a switch flip, with exactly the change-log columns, and the flip is its first line @regression', () => {
  const env = envO();
  assert.equal(env.file(LOG).length, 0, 'no log to start with');
  const r = env.ctx.ui_switchSet('TABLE_ON_area_reading', false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.file(LOG).length, 1, 'made once');
  const rows = logRows(env);
  assert.deepEqual(rows[0], Array.from(env.ctx.EDIT_.AUDIT_COLS));
  assert.equal(rows.length, 2, 'header and the switch line, nothing else');
  assert.equal(rows[1][rows[0].indexOf('action')], 'switch');
  assert.equal(env.props.TABLE_ON_area_reading, 'false');
  // a second call finds it and makes nothing
  const made = env.created.length;
  assert.equal(env.ctx.ui_switchSet('TABLE_ON_area_reading', true).ok, true);
  assert.equal(env.created.length, made, 'not made again');
  assert.equal(env.file(LOG).length, 1);
  assert.equal(logRows(env).length, 3);
});

test('Set up on a feature with no change log yet makes the log first, then its lists, and logs the set-up', () => {
  const env = envO();
  const r = env.ctx.ui_tableSetup('TABLE_ON_feeding_plan_lines');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.created[0], LOG, 'the log is made before anything else');
  assert.equal(env.file(LOG).length, 1);
  const rows = logRows(env);
  assert.deepEqual(rows[0], Array.from(env.ctx.EDIT_.AUDIT_COLS));
  assert.equal(rows[1][rows[0].indexOf('action')], 'table_setup');
  assert.doesNotMatch(r.result.message, /BLD-|\.csv/, 'no file names in the owner\'s words');
});

test('a change log with other columns still refuses, and nothing is written or made', () => {
  const env = envO();
  env.addFile(LOG, 'id,when,what\r\n');
  const before = env.file(LOG)[0].content;
  const s = env.ctx.ui_switchSet('TABLE_ON_area_reading', false);
  assert.equal(s.code, 'HEADER_MISMATCH');
  assert.equal(env.props.TABLE_ON_area_reading, 'true', 'switch unchanged');
  const t = env.ctx.ui_tableSetup('TABLE_ON_feeding_plan_lines');
  assert.equal(t.code, 'HEADER_MISMATCH');
  assert.equal(env.created.length, 0, 'nothing made');
  assert.equal(env.file(LOG).length, 1);
  assert.equal(env.file(LOG)[0].content, before, 'the odd log is never overwritten or fixed');
});

test('staff edits still refuse when the change log is missing, and never make it', () => {
  const env = envO();
  // the staff edit, archive and delete paths (Edit.gs) read the log with editAuditRead_, which is unchanged: it refuses
  // and makes nothing (the full staff edit route is proved in area-link.test.js: "no change log file = nothing changed")
  let code = '';
  try { env.ctx.editAuditRead_(); } catch (e) { code = e.code; }
  assert.equal(code, 'NOT_CONFIGURED');
  assert.equal(env.file(LOG).length, 0);
  assert.equal(env.created.length, 0);
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'apps-script', 'Edit.gs'), 'utf8');
  const staff = src.slice(src.indexOf('function sinkRecordEdit_'));
  assert.doesNotMatch(staff, /editAuditEnsure_\(/, 'staff edit, archive and delete never make the log');
});
