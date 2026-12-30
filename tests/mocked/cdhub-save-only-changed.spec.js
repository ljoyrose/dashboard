const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const LINK = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date';
const member = (id, dog) => `${id},t,subject,${dog},member_of,group,pg1,2026-01-01,`;
const settled = (page) => page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && !LOAD.laterCopy);

async function open(page, guard, links) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['a', 'b', 'c'].map((x) => `sub-${x},t,Dog ${x.toUpperCase()},Female,2021-01-01,Breeding Female,entire`)));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['a', 'b', 'c'].map((x) => `s-${x},t,sub-${x},Active`)));
  put(guard.world, 'BLD-group.csv', csv('id,tenant_id,name,kind,sort', ['pg1,t,Group 1,play,1']));
  put(guard.world, 'BLD-links.csv', csv(LINK, links));
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  const sent = [];
  await page.route(SINK + '?status=1', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: '1.0.0', switches: [], tables: [] }) }));
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const dup = b.action === 'link_add' && sent.dup === b.fields.from_id;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dup ? { ok: false, code: 'DUPLICATE', message: 'That link is already there.', duplicate_of: 'l-dup' } : { ok: true, result: { status: 'saved', id: 'n' + sent.length } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); PG.open = 'pg1'; go('dogs'); }, SINK);
  const set = page.locator('[data-pg-set="pg1"]');
  await expect(set).toBeVisible();
  return { sent, set, tick: (x) => set.locator(`input[value="sub-${x}"]`), links: () => sent.filter((b) => /^link_/.test(b.action)).map((b) => [b.action, b.fields.from_id || b.fields.id]) };
}
async function landWithCursorIn(page, box) {
  await box.focus();
  await page.evaluate(() => load());
  await settled(page);
  await expect(box).toBeFocused();
}

test('play groups: a member someone else added while my cursor was on a tick is not ended by my save @regression', async ({ page, guard }) => {
  const g = await open(page, guard, [member('l1', 'sub-a')]);
  await g.tick('c').check();
  put(guard.world, 'BLD-links.csv', csv(LINK, [member('l1', 'sub-a'), member('l2', 'sub-b')]));
  await landWithCursorIn(page, g.tick('c'));
  await expect(g.tick('b')).not.toBeChecked();
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toContainText('Saved 1 change.');
  expect(g.links()).toEqual([['link_add', 'sub-c']]);
});

test('play groups: a member someone else ended is not ended again, and mine still goes @regression', async ({ page, guard }) => {
  const g = await open(page, guard, [member('l1', 'sub-a'), member('l2', 'sub-b')]);
  await g.tick('a').uncheck();
  put(guard.world, 'BLD-links.csv', csv(LINK, [member('l1', 'sub-a')]));
  await landWithCursorIn(page, g.tick('a'));
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toContainText('Saved 1 change.');
  expect(g.links()).toEqual([['link_end', 'l1']]);
});

test('play groups: a tick put back before saving sends nothing; one the script already has is never called saved @regression', async ({ page, guard }) => {
  const g = await open(page, guard, [member('l1', 'sub-a')]);
  await g.tick('c').check();
  await g.tick('c').uncheck();
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toContainText('Nothing changed.');
  expect(g.links()).toEqual([]);
  await page.evaluate(() => { PG.open = 'pg1'; PG.msg = ''; go('dogs'); });
  g.sent.dup = 'sub-b';
  await g.tick('b').check();
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toHaveText('Saved 0 of 1. Not saved: That link is already there.');
  await expect(page.locator('[data-pg="pg1"]')).toContainText('(1)');
});

test('play groups: a dog taken out and put back on the same day is told not saved, as the script keeps the end date @regression', async ({ page, guard }) => {
  const g = await open(page, guard, [member('l1', 'sub-a')]);
  const rows = [{ id: 'l1', from_id: 'sub-a', to_date: '' }], day = '2026-12-01';
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    let out = { ok: true, result: { status: 'saved', id: 'n1' } };
    if (b.action === 'link_end') rows.find((r) => r.id === b.fields.id).to_date = b.fields.to_date;
    if (b.action === 'link_add') {
      const there = rows.find((r) => r.from_id === b.fields.from_id && (!r.to_date || r.to_date >= day));
      if (there) out = { ok: false, code: 'DUPLICATE', message: 'That link is already there.', duplicate_of: there.id };
      else rows.push({ id: 'n1', from_id: b.fields.from_id, to_date: '' });
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await g.tick('a').uncheck();
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toContainText('Saved 1 change.');
  await page.locator('[data-pg="pg1"] [data-pg-open="pg1"]').click();
  await g.tick('a').check();
  await g.set.locator('[data-pg-save]').click();
  await expect(page.locator('[data-pg-msg]')).toHaveText('Saved 0 of 1. Not saved: That link is already there.');
  await expect(page.locator('[data-pg="pg1"]')).toContainText('(0)');
  expect(rows).toEqual([{ id: 'l1', from_id: 'sub-a', to_date: day }]);
});
