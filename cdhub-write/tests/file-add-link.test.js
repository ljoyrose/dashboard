'use strict';
/**
 * PHOTO KEPT AND LINKED IN ONE CALL (1.5.93, overseer; TEST drill on 1.5.86: a proof photo took 18.4 s from file_add to link,
 * two round trips of about 2-3 s each, two sign-ins, the settings read twice). file_add_link keeps the file and links it to
 * each record in one lock; a link refused leaves nothing in Drive; repeats count as done. Invented rows, one pixel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { standardEnv } = require('./harness');

const T = 'BLD-files.csv', R = 'BLD-area_reading.csv', L = 'BLD-links.csv';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SHA = crypto.createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex');
const H = 'id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on,created_at,updated_at'.split(',');
const LINKS_H = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
let n = 0;

function env({ kept = false, linksOn = true } = {}) {
  const props = { TABLE_ON_files: 'true', FILES_FOLDER_ID: 'FOLDER-FILES' };
  if (linksOn) props.TABLE_ON_links = 'true';
  const e = standardEnv({ props });
  const t = e.props.TENANT_ID;
  const files = [H.join(',')];
  if (kept) files.push(['fil-old', t, 'photo', 'drv-old', '', 'image/png', 'a.png', '68', '2026-11-01', SHA, 'test', 'owner', '2026-11-01', '2026-11-01T00:00:00Z', ''].join(','));
  e.addFile(T, files.join('\r\n') + '\r\n');
  e.addFile(L, LINKS_H + '\r\n');
  const f = e.file(R)[0];
  const RH = e.ctx.csvParse_(f.content)[0];
  f.sheet = [RH.slice()];
  ['rdg-a', 'rdg-b'].forEach((id) => { const r = RH.map(() => ''); r[RH.indexOf('id')] = id; r[RH.indexOf('tenant_id')] = t; r[RH.indexOf('area_id')] = 'area-t1'; f.sheet.push(r); });
  f.fmt = {}; f.cfmt = {}; f.maxRows = 50; delete f.content;
  const rules = [RULE_H, `r1,${t},file.types,image/png|image/jpeg,2026-01-01,test,,,,`, `r2,${t},file.max_bytes,5000,2026-01-01,test,,,,`,
    `r3,${t},link_kind.evidence,Evidence,2026-01-01,test,,,,`, `r4,${t},link_kind.evidence.to_tables,files,2026-01-01,test,,,,`,
    `r5,${t},link_kind.evidence.who_may,STAFF,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const br = e.file('BLD-breeding_rule.csv');
  if (br.length) { br[0].content = rules; br[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  return e;
}
function call(e, from_ids, extra = {}, rid) {
  n += 1;
  const body = { v: 1, request_id: rid || 'req-fal-' + String(n).padStart(4, '0'), code: e.codes.owner, action: 'file_add_link',
    fields: { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', taken_on: '2026-01-05', source: 'Round reading',
      link: { from_table: 'area_reading', from_ids, role: 'evidence', from_date: '2026-01-05' }, ...extra } };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const rows = (e, t) => { const x = e.file(t)[0]; return x.sheet ? x.sheet.slice(1) : e.ctx.csvParse_(x.content).slice(1); };

test('@regression one call keeps the photo and links it to each reading, in one lock', () => {
  const e = env();
  let locks = 0; const lock = e.ctx.withLock_; e.ctx.withLock_ = function () { locks++; return lock.apply(this, arguments); };
  const r = call(e, ['rdg-a', 'rdg-b']);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.status, 'saved'); assert.equal(r.result.already, false);
  assert.equal(r.result.links.length, 2);
  assert.equal(locks, 1, 'one save lock');
  assert.equal(rows(e, T).length, 1);
  const ln = rows(e, L);
  assert.equal(ln.length, 2);
  assert.ok(ln.every((x) => x.includes(r.result.id) && x.includes('evidence')));
  assert.equal(e.stored.length, 1, 'one file in Drive');
});

test('the same picture already kept: no new file in Drive, linked to the row already holding it', () => {
  const e = env({ kept: true });
  const r = call(e, ['rdg-a']);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.id, 'fil-old'); assert.equal(r.result.already, true);
  assert.equal((e.stored || []).length, 0);
  assert.equal(rows(e, L).length, 1);
});

test('a link already there counts as done; the same request again is answered as a repeat', () => {
  const e = env();
  const first = call(e, ['rdg-a'], {}, 'req-fal-same-0001');
  const again = call(e, ['rdg-a']);   // a new request for the same picture and reading
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.equal(again.result.links[0].already, true);
  assert.equal(rows(e, L).length, 1);
  const rep = call(e, ['rdg-a'], {}, 'req-fal-same-0001');
  assert.equal(rep.result.repeat, true); assert.equal(rep.result.id, first.result.id);
});

test('a reading that is nowhere is refused NOT_FOUND before anything is made in Drive', () => {
  const e = env();
  const r = call(e, ['rdg-a', 'rdg-nobody']);
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
  assert.equal((e.stored || []).length, 0);
  assert.equal(rows(e, T).length, 0); assert.equal(rows(e, L).length, 0);
});

test('links switched off: refused TABLE_OFF, nothing made', () => {
  const e = env({ linksOn: false });
  const r = call(e, ['rdg-a']);
  assert.equal(r.code, 'TABLE_OFF');
  assert.equal((e.stored || []).length, 0);
});

test('no record, or more than 20, is refused INVALID; a wrong kind of link is refused before Drive', () => {
  const e = env();
  assert.equal(call(e, []).code, 'INVALID');
  assert.equal(call(e, Array.from({ length: 21 }, (_, i) => 'rdg-' + i)).code, 'INVALID');
  const bad = call(e, ['rdg-a'], { link: { from_table: 'area_reading', from_ids: ['rdg-a'], role: 'nothing_like_it' } });
  assert.equal(bad.code, 'INVALID');
  assert.equal((e.stored || []).length, 0);
});

// the reading's own save holds the lock while the photo call waits: the row is written just before the photo's turn
function during(e, act) { const lock = e.ctx.withLock_; e.ctx.withLock_ = (fn, k) => lock(() => { act(); try { e.ctx.store_forget_(R); } catch (x) { /* none kept */ } return fn(); }, k); }

test('a reading saved while the photo call waited is found; the file is made only then', () => {
  const e = env(); const f = e.file(R)[0], RH = f.sheet[0];
  let made = -1;
  during(e, () => { const r = RH.map(() => ''); r[RH.indexOf('id')] = 'rdg-late'; r[RH.indexOf('tenant_id')] = e.props.TENANT_ID; r[RH.indexOf('area_id')] = 'area-t1'; f.sheet.push(r); made = (e.stored || []).length; });
  const r = call(e, ['rdg-late']);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(made, 0, 'nothing was made in Drive before the lock');
  assert.equal(e.stored.length, 1); assert.equal(rows(e, L).length, 1);
});

test('a reading deleted (corrected) while the photo call waited: NOT_FOUND, no file row, no link', () => {
  const e = env(); const f = e.file(R)[0];
  e.ctx.TABLES.area_reading.deleteOnCorrect = true;   // the delete path, behind its switch (off from 1.5.98)
  during(e, () => { f.sheet.splice(f.sheet.findIndex((x, i) => i > 0 && x[f.sheet[0].indexOf('id')] === 'rdg-a'), 1); });
  const r = call(e, ['rdg-a']);
  assert.equal(r.code, 'NOT_FOUND', JSON.stringify(r));
  assert.equal(rows(e, T).length, 0); assert.equal(rows(e, L).length, 0);
  assert.equal(e.stored.length, 1); assert.match(e.stored[0].title, /^ZZ_DUP_/, 'the file made before the lock is set aside as ZZ_DUP_, never linked');
});

test('@regression the same picture already kept answers with its Drive id, in one call and in file_add', () => {
  const e = env({ kept: true });
  const r = call(e, ['rdg-a']);
  assert.equal(r.result.already, true); assert.equal(r.result.drive_file_id, 'drv-old');
  n += 1;
  const body = { v: 1, request_id: 'req-fal-fa-' + n, code: e.codes.owner, action: 'file_add',
    fields: { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', taken_on: '2026-01-05' } };
  const f = JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  assert.equal(f.result.already, true); assert.equal(f.result.drive_file_id, 'drv-old');
});

test('a link from the already-kept file to itself is refused INVALID, nothing written', () => {
  const e = env({ kept: true });
  const r = call(e, ['fil-old'], { link: { from_table: 'files', from_ids: ['fil-old'], role: 'evidence', from_date: '2026-01-05' } });
  assert.equal(r.code, 'INVALID', JSON.stringify(r));
  assert.equal(rows(e, L).length, 0);
});
