'use strict';
/**
 * LAST ROWS FIRST (1.5.85, overseer; live 17 Dec 2026 10:35Z: an evidence link_add took 24.4 s, about 18 s of it untimed,
 * reading every column of all 31,600 temperature rows inside the save lock to see that its reading exists). The record a
 * link joins is looked for in the last rows first; only when it is not there are the id and tenant columns of every row
 * read. Same answer and same NOT_FOUND. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const T = 'BLD-area_reading.csv';
const LINKS_H = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
const N = 600;   // more than SAVE_TAIL_ROWS (200), so a read of every row shows
let n = 0;

function env() {
  const e = standardEnv({ props: { TABLE_ON_links: 'true' } });
  const t = e.props.TENANT_ID;
  const f = e.file(T)[0];
  const H = e.ctx.csvParse_(f.content)[0];
  f.sheet = [H.slice()];
  for (let i = 0; i < N; i++) {
    const r = H.map(() => ''); r[H.indexOf('id')] = 'rdg-' + String(i).padStart(4, '0'); r[H.indexOf('tenant_id')] = fx.TENANT;
    r[H.indexOf('area_id')] = 'area-t1'; r[H.indexOf('taken_at')] = new Date(Date.UTC(2026, 0, 1) + i * 3600000);
    f.sheet.push(r);
  }
  f.fmt = {}; f.cfmt = {}; f.maxRows = N + 50; delete f.content;
  e.addFile('BLD-files.csv', 'id,tenant_id,name\r\nfil-1,' + t + ',one.jpg\r\n');
  e.addFile('BLD-links.csv', LINKS_H + '\r\n');
  const rules = [RULE_H, `r1,${t},link_kind.evidence,Evidence,2026-01-01,test,,,,`, `r2,${t},link_kind.evidence.to_tables,files,2026-01-01,test,,,,`,
    `r3,${t},link_kind.evidence.who_may,STAFF,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const br = e.file('BLD-breeding_rule.csv');
  if (br.length) { br[0].content = rules; br[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  e.ranges.length = 0;
  return e;
}
function link(e, fromId) {
  n += 1;
  const body = { v: 1, request_id: 'req-lex-' + String(n).padStart(4, '0'), code: e.codes.staff, action: 'link_add',
    fields: { from_table: 'area_reading', from_id: fromId, role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-11-11' } };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
// reads of the temperatures that reach past the last rows
const tall = (e) => e.ranges.filter((r) => r[0] === T && r[3] > 250);
// a read of any column beyond id and tenant (19 Dec 2026, B: id and tenant may come back in one call when side by side)
const wide = (e) => { const H = e.file(T)[0].sheet[0], ok = [H.indexOf('id') + 1, H.indexOf('tenant_id') + 1];
  return tall(e).filter((r) => { for (let c = r[2]; c < r[2] + r[4]; c++) if (ok.indexOf(c) < 0) return true; return false; }); };

test('a link from a reading in the last rows reads no whole column of the temperatures @regression', () => {
  const e = env();
  const r = link(e, 'rdg-0590');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(tall(e), [], 'read past the last rows: ' + JSON.stringify(tall(e)));
});

test('a link from an older reading is still found, reading only its id and tenant columns, never every column @regression', () => {
  const e = env();
  const r = link(e, 'rdg-0005');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(wide(e), [], 'read every column of every row: ' + JSON.stringify(wide(e)));
});

test('a link from a reading that does not exist is still NOT_FOUND @live', () => {
  const e = env();
  const r = link(e, 'rdg-none');
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
});

test('a link to a list that does not exist yet is still NOT_FOUND, as before @regression', () => {
  const e = env();
  e.drive.splice(e.drive.findIndex((f) => f.title === 'BLD-files.csv'), 1);
  const r = link(e, 'rdg-0590');
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
});
