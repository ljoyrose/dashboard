// A setting changed twice the same day (owner 4 Dec 2026: Breed Better My system "inherit at birth" could not be corrected
// on the day it was set, and the refused save went into the outbox). The hub sends a same-day change; only a date before a
// later version is refused, before sending, in plain words. Invented rows only.
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-rule-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

test('a setting can be changed again the same day; a date before a later change is refused before sending @regression @live', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date\r\n'
    + 'brl-1,t,link_kind.enrolled_in.inherit_at_birth,sch_2,2026-12-04,Owner setting,,2026-12-04T05:46:00Z,o,\r\n'
    + 'brl-2,t,pretend.later,1,2027-01-10,x,,,,\r\n');
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'brl-new-' + sent.length, at: new Date().toISOString(), who: 'Test Owner' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  // the same day: sent, and the page keeps the new row
  const same = await page.evaluate(() => bbSetRule('link_kind.enrolled_in.inherit_at_birth', 'none', '2026-12-04', 'Owner setting').then(() => 'ok', (e) => e.message));
  expect(same).toBe('ok');
  expect(sent.map((b) => b.fields && b.fields.value)).toEqual(['none']);
  expect(await page.evaluate(() => (T['BLD-breeding_rule.csv'] || []).filter((r) => r.rule_key === 'link_kind.enrolled_in.inherit_at_birth').map((r) => r.value))).toEqual(['sch_2', 'none']);
  // before a later version: refused here, nothing sent, nothing queued
  const back = await page.evaluate(() => bbSetRule('pretend.later', '2', '2026-12-04', 'x').then(() => 'ok', (e) => e.message));
  expect(back).toContain('already has a change from');
  expect(sent).toHaveLength(1);
  expect(await page.evaluate(() => hubList(HUB_BOX).length)).toBe(0);   // nothing waits in the outbox
});
