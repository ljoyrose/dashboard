'use strict';
/**
 * A CORRECTION KEEPS THE ORIGINAL, AND ITS EVIDENCE (1.5.98; the owner 12:06Z 17 Dec 2026: "do not delete anything unless
 * I specify"; an amend at 18:20Z lost its photo because the reading it was linked to was deleted). A temperature
 * correction no longer deletes the reading it corrects, and each open link from that reading to a file is copied, same
 * role, to the correction. Nothing is re-pointed or ended. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const LINKS_H = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at';
const rows = (env, title) => env.ctx.csvRecords_(env.text(title)).records;

function env0(props) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct', TABLE_ON_links: 'true' }, props || {}) });
  env.addFile('BLD-links.csv', LINKS_H + '\r\n');
  return env;
}
function withPhoto(env, readingId) {
  const t = env.props.TENANT_ID, f = env.file('BLD-links.csv')[0];
  f.content = LINKS_H + '\r\n' + [`lnk-ev1,${t},area_reading,${readingId},evidence,files,fil-1,2026-10-15,,App,staff,2026-10-15,,,,2026-10-15T10:35:00Z,`,
    `lnk-ev2,${t},area_reading,${readingId},evidence_checked,files,fil-1,2026-10-15,,App,staff,2026-10-15,,,,2026-10-15T10:35:00Z,`,
    `lnk-old,${t},area_reading,${readingId},evidence,files,fil-0,2026-09-01,2026-09-05,App,staff,2026-09-01,,,ended,2026-09-01T10:00:00Z,`].join('\r\n') + '\r\n';
  delete f.sheet;
}
const correct = (env, id, extra) => save(env, req(env, Object.assign({ code: env.codes.owner, action: 'correct', corrects_id: id, fields: { area_id: 'area-t1', min_c: '21.7', max_c: '24.1' } }, extra || {})));

test('@regression an owner correction keeps the reading it corrects; it cannot be corrected twice', () => {
  const env = env0();
  const first = save(env, req(env));
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.original, undefined);   // nothing deleted
  const all = JSON.stringify(rows(env, 'BLD-area_reading.csv').map((r) => [r.id, r.corrects_id]));
  assert.equal(all, JSON.stringify([[first.result.id, ''], [c.result.id, first.result.id]]));
  const ev = rows(env, 'BLD-_pending.csv').map((e) => e.event);
  assert.ok(!ev.includes('original_copy') && !ev.includes('original_deleted'));
  const again = correct(env, first.result.id);
  assert.equal(again.ok, false);
  assert.match(again.fields.corrects_id, /already has a correction/);
});

test('@regression an owner correction copies the original\'s open file links, same role, to the correction; nothing is re-pointed', () => {
  const env = env0();
  const first = save(env, req(env));
  withPhoto(env, first.result.id);
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.links_copied, 2);
  const links = rows(env, 'BLD-links.csv');
  const mine = links.filter((l) => l.from_id === c.result.id).map((l) => [l.role, l.to_table, l.to_id, l.to_date].join('|')).sort();
  assert.equal(JSON.stringify(mine), JSON.stringify(['evidence_checked|files|fil-1|', 'evidence|files|fil-1|']));
  // the original's links stay as they were (not re-pointed, not ended), and an ended link is not copied
  assert.equal(JSON.stringify(links.filter((l) => l.from_id === first.result.id).map((l) => [l.id, l.to_date])), JSON.stringify([['lnk-ev1', ''], ['lnk-ev2', ''], ['lnk-old', '2026-09-05']]));
});

test('@regression an approved correction (the approval path) copies the evidence links too, once', () => {
  const env = env0({ OWNER_CORRECT_DIRECT: 'false' });
  const first = save(env, req(env));
  withPhoto(env, first.result.id);
  const c = correct(env, first.result.id, { reason: 'wrong digit' });
  assert.equal(c.result.status, 'queued');
  env.email = 'owner@example.test';
  const d = env.ctx.ui_decide(c.result.pending_id, 'approve', '');
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(d.result.links_copied, 2);
  assert.equal(rows(env, 'BLD-links.csv').filter((l) => l.from_id === c.result.id).length, 2);
  assert.ok(rows(env, 'BLD-area_reading.csv').some((r) => r.id === first.result.id));   // the original stays
});

test('a correction with links switched off copies nothing and still saves', () => {
  const env = env0({ TABLE_ON_links: 'false' });
  const first = save(env, req(env));
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.links_copied, 0);
});

test('@regression a correction does not copy a photo link that was never in force (a later start withdrawn the day before)', () => {
  const env = env0();
  const first = save(env, req(env));
  withPhoto(env, first.result.id);
  const t = env.props.TENANT_ID, f = env.file('BLD-links.csv')[0];
  f.content += `lnk-never,${t},area_reading,${first.result.id},evidence,files,fil-9,2099-01-02,2099-01-01,App,staff,2026-10-15,,,withdrawn,2026-10-15T10:40:00Z,\r\n`;
  delete f.sheet;
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.links_copied, 2);
  assert.ok(!rows(env, 'BLD-links.csv').some((l) => l.from_id === c.result.id && l.to_id === 'fil-9'));
});

test('@regression a correction whose photo links cannot be copied says so in its answer and in the status warnings, never silently', () => {
  const env = env0();
  const first = save(env, req(env));
  withPhoto(env, first.result.id);
  env.ctx.linksRead_ = () => { throw new Error('pretend links file failure'); };
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));   // the correction itself is saved
  assert.equal(c.result.links_copied, -1);
  assert.equal(c.result.photo_note, 'Photo not carried over to the correction; the original keeps it.');
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  const w = st.sheetWarnings.filter((x) => x.from === first.result.id);
  assert.equal(w.length, 1);
  assert.equal(w[0].to, c.result.id);
  assert.match(w[0].message, /not carried over/);
});

test('@regression a copied photo link keeps the end date of the link it copies, never copied as open for good', () => {
  const env = env0();
  const first = save(env, req(env));
  const t = env.props.TENANT_ID, f = env.file('BLD-links.csv')[0];
  f.content = LINKS_H + '\r\n' + `lnk-end,${t},area_reading,${first.result.id},evidence,files,fil-5,2026-10-15,2099-12-31,App,staff,2026-10-15,,,,2026-10-15T10:35:00Z,` + '\r\n';
  delete f.sheet;
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.links_copied, 1);
  const copy = rows(env, 'BLD-links.csv').filter((l) => l.from_id === c.result.id)[0];
  assert.equal(copy.to_id, 'fil-5');
  assert.equal(copy.to_date, '2099-12-31');
});

test('a link already ended before the correction is not copied at all', () => {
  const env = env0();
  const first = save(env, req(env));
  const t = env.props.TENANT_ID, f = env.file('BLD-links.csv')[0];
  f.content = LINKS_H + '\r\n' + `lnk-gone,${t},area_reading,${first.result.id},evidence,files,fil-6,2026-09-01,2026-09-05,App,staff,2026-09-01,,,ended,2026-09-01T10:00:00Z,` + '\r\n';
  delete f.sheet;
  const c = correct(env, first.result.id);
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.links_copied, 0);
  assert.equal(rows(env, 'BLD-links.csv').filter((l) => l.from_id === c.result.id).length, 0);
});
