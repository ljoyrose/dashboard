'use strict';
/**
 * CHECKS BEFORE THE LOCK (1.5.92, overseer; TEST drill on 1.5.86: link_add 4.8-7.3 s, four sheets opened inside the save
 * lock, about 1.5-2 s untimed, and a reading saved just after a link waited 3.7 s for the lock). The link's fields, its kind
 * (from the kept settings copy) and both record checks now run before the lock; inside it only the links list is read,
 * checked and appended to. Same refusals. Invented rows only.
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

// What is read inside the save lock, by file title.
function watch(e) {
  const seen = { inLock: [], before: [] }; let inside = false;
  const lock = e.ctx.withLock_;
  e.ctx.withLock_ = (fn) => lock(() => { inside = true; try { return fn(); } finally { inside = false; } });
  for (const name of ['store_read_', 'store_readTail_', 'store_readSmall_']) {
    const real = e.ctx[name];
    e.ctx[name] = function (title) { (inside ? seen.inLock : seen.before).push(name + ':' + title); return real.apply(this, arguments); };
  }
  return seen;
}

test('@regression a link takes its kinds and both record checks before the lock; inside it only the links list and the last rows of a deletable table', () => {
  const e = env(); const seen = watch(e);
  e.ctx.TABLES.area_reading.deleteOnCorrect = true;   // the delete path, behind its switch (off from 1.5.98)
  const r = link(e, 'rdg-0590');
  assert.equal(r.ok, true, JSON.stringify(r));
  // the temperatures delete a corrected reading (deleteOnCorrect), so that one record is looked for again: last rows only
  assert.deepEqual(seen.inLock.filter((x) => !/BLD-links\.csv$/.test(x)), ['store_readTail_:' + T], 'inside the lock: ' + JSON.stringify(seen.inLock));
  assert.ok(!seen.inLock.some((x) => x.includes('BLD-files.csv') || x.includes('breeding_rule')), 'no files list or settings inside the lock');
  assert.ok(seen.before.some((x) => x.endsWith(T)), 'the reading was looked for before the lock');
  assert.ok(seen.before.some((x) => x === 'store_readSmall_:BLD-breeding_rule.csv'), 'kinds from the kept copy');
});

test('the settings are not read again on the next link: the kept copy is used', () => {
  const e = env(); link(e, 'rdg-0590');
  const before = e.ranges.filter((x) => x[0] === 'BLD-breeding_rule.csv').length;
  const r = link(e, 'rdg-0591');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(e.ranges.filter((x) => x[0] === 'BLD-breeding_rule.csv').length, before);
});

test('a record written while the link waited for the lock is still found (asked again inside the lock)', () => {
  const e = env();
  const f = e.file(T)[0], H = f.sheet[0];
  const lock = e.ctx.withLock_;
  e.ctx.withLock_ = (fn) => lock(() => {   // the reading's own save held the lock and writes its row first
    const row = H.map(() => ''); row[H.indexOf('id')] = 'rdg-late'; row[H.indexOf('tenant_id')] = fx.TENANT; row[H.indexOf('area_id')] = 'area-t1';
    f.sheet.push(row); f.maxRows = Math.max(f.maxRows, f.sheet.length + 10);
    try { e.ctx.store_forgetTable_ && e.ctx.store_forgetTable_(T); } catch (x) { /* no kept copy */ }
    return fn();
  });
  const r = link(e, 'rdg-late');
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('a record that is nowhere is still refused NOT_FOUND, and nothing is written', () => {
  const e = env();
  const r = link(e, 'rdg-nobody');
  assert.equal(r.code, 'NOT_FOUND');
  const lf = e.file('BLD-links.csv')[0];
  const rows = lf.sheet ? lf.sheet.length - 1 : e.ctx.csvParse_(lf.content).length - 1;
  assert.equal(rows, 0, 'no link row written');
});

test('a wrong field is refused without waiting for the lock', () => {
  const e = env(); e.lockBusy = true;
  n += 1;
  const body = { v: 1, request_id: 'req-lbl-' + String(n).padStart(4, '0'), code: e.codes.staff, action: 'link_add',
    fields: { from_table: 'area_reading', from_id: 'rdg-0590', role: 'nothing_like_it', to_table: 'files', to_id: 'fil-1' } };
  const r = JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  assert.equal(r.code, 'INVALID', JSON.stringify(r));
});

test('a reading deleted by a correction while the link waited for the lock is refused NOT_FOUND, no link written', () => {
  const e = env();
  e.ctx.TABLES.area_reading.deleteOnCorrect = true;   // the delete path, behind its switch (off from 1.5.98)
  const f = e.file(T)[0];
  const lock = e.ctx.withLock_;
  e.ctx.withLock_ = (fn) => lock(() => {   // an owner correction held the lock and deleted the reading (deleteOnCorrect)
    const at = f.sheet.findIndex((row, i) => i > 0 && row[f.sheet[0].indexOf('id')] === 'rdg-0590');
    f.sheet.splice(at, 1);
    try { e.ctx.store_forget_(T); } catch (x) { /* nothing kept */ }
    return fn();
  });
  const r = link(e, 'rdg-0590');
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
  const lf = e.file('BLD-links.csv')[0];
  assert.equal(lf.sheet ? lf.sheet.length - 1 : e.ctx.csvParse_(lf.content).length - 1, 0, 'no orphan link');
});

test('with record edits on, every table\'s record is asked again inside the lock', () => {
  const e = env(); e.props.RECORD_EDIT_ON = 'true'; const seen = watch(e);
  assert.equal(link(e, 'rdg-0590').ok, true);
  assert.ok(seen.inLock.some((x) => x.includes('BLD-files.csv')), JSON.stringify(seen.inLock));
});

test('@regression a vaccination deleted (vaccination_delete) while the link waited for the lock is refused NOT_FOUND, no link written', () => {
  const e = env();
  const VH = 'id,tenant_id,subject_id,given_on,product';
  e.addFile('BLD-vaccination.csv', VH + '\r\nvax-1,' + e.props.TENANT_ID + ',sub-test-a,2026-01-02,Shot\r\n');
  const lock = e.ctx.withLock_;
  e.ctx.withLock_ = (fn, k) => lock(() => {   // the owner deleted that vaccination meanwhile
    const v = e.file('BLD-vaccination.csv')[0]; v.content = VH + '\r\n';
    try { e.ctx.store_forget_('BLD-vaccination.csv'); } catch (x) { /* nothing kept */ }
    return fn();
  }, k);
  n += 1;
  const body = { v: 1, request_id: 'req-lbv-' + String(n).padStart(4, '0'), code: e.codes.staff, action: 'link_add',
    fields: { from_table: 'vaccination', from_id: 'vax-1', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-11-11' } };
  const r = JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
  const lf = e.file('BLD-links.csv')[0];
  assert.equal(lf.sheet ? lf.sheet.length - 1 : e.ctx.csvParse_(lf.content).length - 1, 0, 'no orphan link');
});

test('every save path that deletes a row is known to the link check (a new one must be added to LINK_DELETABLE_ or deleteOnCorrect)', () => {
  const fs = require('node:fs'), path = require('node:path'), dir = path.join(__dirname, '..', 'apps-script');
  const callers = [];
  fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).forEach((f) => {
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((l, i) => {
      if (/store_(deleteRow|removeRow|deleteRowById)_\(/.test(l) && !/function store_/.test(l)) callers.push(f + ':' + (i + 1));
    });
  });
  // Dogcard.gs vaccination_delete; Edit.gs record_delete (RECORD_EDIT_ON); Sink.gs deleteCorrected_ (two); Store.gs (the CSV way inside deleteRowById)
  assert.deepEqual(callers.map((c) => c.split(':')[0]).sort(), ['Dogcard.gs', 'Edit.gs', 'Sink.gs', 'Sink.gs', 'Store.gs'], callers.join(', '));
});
