'use strict';
// 9 Dec 2026: after a Sheet append the save checked the row above and read the new row back with two Sheet reads.
// When the row above sits right on top of the new rows (every plain append) it is now one read of both. The same
// answer: a save still adds one row and returns the same text, and a changed row above still undoes the save.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

function sheetEnv() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.maxRows = 1000; delete f.content;
  });
  const reads = [];
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const book = open.apply(this, arguments), get = book.getSheets;
    book.getSheets = () => get().map((tab) => {
      const gr = tab.getRange;
      tab.getRange = function (r, c, nr, nc) {
        const rg = gr.apply(this, arguments), dv = rg.getDisplayValues;
        rg.getDisplayValues = function () { reads.push([r, nr || 1]); return dv.apply(this, arguments); };
        return rg;
      };
      return tab;
    });
    return book;
  };
  return { env, reads };
}
const slot = (env, h) => new Date(env.nowMs - h * 3600000).toISOString().slice(0, 13) + ':00:00+00:00';

test('a Sheet append reads the row above and the new row back in ONE read, with the same result @regression', () => {
  const { env, reads } = sheetEnv();
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2', period_start: slot(env, 2) } })).ok, true);
  reads.length = 0;
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '12.0', max_c: '15.0', period_start: slot(env, 1) } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows('BLD-area_reading.csv').length, 3);
  // 1.5.102 W1 (18 Dec 2026): the pre-check no longer reads row 1 again after this save's own tail read read it (5 -> 4);
  // the read-back below is unchanged
  assert.equal(reads.length, 4, 'Sheet display reads in this save (6 on 1.5.53, 5 before 1.5.102): ' + JSON.stringify(reads));
  const back = reads.filter(([row]) => row >= 2);
  // the read-back after the write: rows 2-3 (row above + new row) together, never row 3 on its own
  assert.ok(back.some(([row, n]) => row === 2 && n === 2), JSON.stringify(reads));
  assert.equal(back.filter(([row, n]) => row === 3 && n === 1).length, 0, JSON.stringify(reads));
});

test('the one read still catches a changed row above: the new row is taken out again', () => {
  const { env } = sheetEnv();
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2', period_start: slot(env, 2) } })).ok, true);
  const f = env.file('BLD-area_reading.csv')[0], flush = env.ctx.SpreadsheetApp.flush;
  const col = f.sheet[0].indexOf('notes') >= 0 ? f.sheet[0].indexOf('notes') : 1;
  env.ctx.SpreadsheetApp.flush = function () { f.sheet[1][col] = 'changed by someone else'; env.ctx.SpreadsheetApp.flush = flush; return flush.apply(this, arguments); };
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '12.0', max_c: '15.0', period_start: slot(env, 1) } }));
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.code, 'VERIFY_FAILED', JSON.stringify(r));
  assert.equal(env.rows('BLD-area_reading.csv').length, 2);      // header + the first row only
});
