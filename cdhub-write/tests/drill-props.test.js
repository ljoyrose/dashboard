'use strict';
// Save drill (4 Dec 2026): the TEST copy of the script declares DRILL_PROPS_ in its own ZZ_Drill.gs. On live it is absent,
// so every setting comes from Script Properties, and nothing in the script can set it from a request, a parameter or a sheet.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { standardEnv, req, save } = require('./harness');

const GS = path.join(__dirname, '..', 'apps-script');

test('live (no DRILL_PROPS_): every setting still comes from Script Properties @regression', () => {
  const e = standardEnv({ props: { BLD_FOLDER_ID: 'live-folder', TENANT_ID: 'ten-live' } });
  assert.equal(typeof e.ctx.DRILL_PROPS_, 'undefined');
  assert.equal(e.ctx.drillProps_(), null);
  assert.equal(e.ctx.prop_('BLD_FOLDER_ID'), 'live-folder');
  assert.equal(e.ctx.prop_('TENANT_ID'), 'ten-live');
  assert.equal(e.ctx.prop_('NOT_SET'), '');
});

test('test copy: DRILL_PROPS_ declared in the same project wins, anything it does not name falls back', () => {
  const e = standardEnv({ props: { BLD_FOLDER_ID: 'live-folder', TENANT_ID: 'ten-live' } });
  e.ctx.DRILL_PROPS_ = { BLD_FOLDER_ID: 'drill-folder' };
  assert.equal(e.ctx.prop_('BLD_FOLDER_ID'), 'drill-folder');
  assert.equal(e.ctx.prop_('TENANT_ID'), 'ten-live');
  e.ctx.DRILL_PROPS_ = ['BLD_FOLDER_ID', 'x'];   // not a plain object: ignored
  assert.equal(e.ctx.prop_('BLD_FOLDER_ID'), 'live-folder');
});

test('a request carrying DRILL_PROPS_ (body, field or parameter) changes nothing @regression', () => {
  const e = standardEnv({ props: { BLD_FOLDER_ID: 'live-folder' } });
  const body = req(e, { code: e.codes.owner, table: 'check_log', fields: { DRILL_PROPS_: { BLD_FOLDER_ID: 'evil' } } });
  body.DRILL_PROPS_ = { BLD_FOLDER_ID: 'evil' };
  save(e, body);
  try { e.ctx.doPost({ postData: { contents: JSON.stringify(body) }, parameter: { DRILL_PROPS_: 'evil' } }); } catch (err) { /* refusal is fine */ }
  try { e.ctx.doGet({ parameter: { DRILL_PROPS_: '{"BLD_FOLDER_ID":"evil"}', status: '1' } }); } catch (err) { /* fine */ }
  assert.equal(typeof e.ctx.DRILL_PROPS_, 'undefined');
  assert.equal(e.ctx.prop_('BLD_FOLDER_ID'), 'live-folder');
});

test('no script file assigns DRILL_PROPS_; only Auth.gs reads it, through typeof', () => {
  const files = fs.readdirSync(GS).filter((f) => /\.(gs|html)$/.test(f));
  assert.deepEqual(files.filter((f) => /^ZZ_|drill/i.test(f)), [], 'a drill file is in the repo script folder');
  const uses = [];
  files.forEach((f) => {
    const src = fs.readFileSync(path.join(GS, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/DRILL_PROPS_\s*(=[^=]|\[|\.\w+\s*=)|var\s+DRILL_PROPS_|let\s+DRILL_PROPS_|const\s+DRILL_PROPS_|['"]DRILL_PROPS_['"]/.test(src)) uses.push(f + ': assigns or names it as a key');
    if (/DRILL_PROPS_/.test(src) && f !== 'Auth.gs') uses.push(f + ': reads it');
  });
  assert.deepEqual(uses, []);
});
