'use strict';
/**
 * ONE SHEET FOR A DOG LINK (1.5.90, overseer; live 17 Dec 2026 12:31Z: the owner's two subject_link adds took 7.3 s and
 * 6.7 s, 5 sheets each, about 3 s untimed inside the save lock). The link kinds come from the kept settings copy, both
 * dogs are checked in one look at the kept dog list, and the links list is read once and handed to the append. Same
 * refusals (INVALID, NOT_FOUND, DUPLICATE). Invented dogs and rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const LINK_H = 'id,tenant_id,subject_id,other_subject_id,kind,from_date,to_date,source,note,set_at,set_by';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
let n = 0;
function env() {
  const e = standardEnv({ props: { TABLE_ON_subject_link: 'true' } });
  const t = e.props.TENANT_ID;
  const st = 'id,tenant_id,name\r\nsub-test-a,' + t + ',A\r\nsub-test-b,' + t + ',B\r\nsub-test-d,' + t + ',D\r\n';
  const subj = e.file('BLD-subject.csv'); if (subj.length) { subj[0].content = st; subj[0].sheet = undefined; } else e.addFile('BLD-subject.csv', st);
  e.addFile('BLD-subject_link.csv', LINK_H + '\r\n');
  const rules = [RULE_H, `brl-1,${t},link_kind.bff,BFFs,2026-01-01,test,,,,`].join('\r\n') + '\r\n';
  const f = e.file('BLD-breeding_rule.csv'); if (f.length) { f[0].content = rules; f[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  const reads = []; const real = e.ctx.store_read_;
  e.ctx.store_read_ = function (title) { reads.push(title); return real.apply(null, arguments); };
  return { e, reads };
}
function post(e, action, fields) {
  n += 1;
  const body = { v: 1, request_id: 'req-slkf-' + String(n).padStart(4, '0'), code: e.codes.owner, action, fields };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const link = { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff' };

test('a dog link, once the settings and dog list are kept, reads only its links list, once @regression', () => {
  const { e, reads } = env();
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-d', kind: 'bff' }).ok, true);   // the first save keeps them
  reads.length = 0;
  const r = post(e, 'subject_link', link);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(reads.filter((t) => t === 'BLD-subject_link.csv').length, 1, JSON.stringify(reads));
  assert.equal(reads.filter((t) => t === 'BLD-breeding_rule.csv').length, 0, JSON.stringify(reads));
  assert.equal(reads.filter((t) => t === 'BLD-subject.csv').length, 0, JSON.stringify(reads));
  const tm = JSON.parse(e.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastSaveTimings[0] || {};
  ['slk_rules', 'dc_subjects', 'slk_read'].forEach((k) => assert.equal(typeof tm[k], 'number', k + ' in ' + JSON.stringify(tm)));
});

test('a dog link keeps its refusals: a dog not on the list, a kind not set up, the same open link twice @live', () => {
  const { e } = env();
  assert.equal(post(e, 'subject_link', Object.assign({}, link, { other_subject_id: 'sub-nobody' })).code, 'NOT_FOUND');
  assert.equal(post(e, 'subject_link', Object.assign({}, link, { kind: 'nope' })).code, 'INVALID');
  assert.equal(post(e, 'subject_link', link).ok, true);
  assert.equal(post(e, 'subject_link', Object.assign({}, link, { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a' })).code, 'DUPLICATE');
});

test('a dog added a moment ago is found even when the kept dog list is older @live', () => {
  const { e } = env();
  assert.equal(post(e, 'subject_link', link).ok, true);   // the dog list is now kept
  const subj = e.file('BLD-subject.csv')[0];
  subj.content += 'sub-test-c,' + e.props.TENANT_ID + ',C\r\n';
  const r = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-c', kind: 'bff' });
  assert.equal(r.ok, true, JSON.stringify(r));
});
