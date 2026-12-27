// Daily records: All done today (3 Dec 2026, the owner: each Done today tick was its own save and 8 sat in the outbox).
// One button above the calendars marks every job not yet done today in ONE list save: a whole-site job as one item, a
// per-dog job as one item per dog. A job that needs a note stays a single tick and is named in the confirm line. On a
// failed save nothing shows as done and the outbox keeps every item. Invented rows only; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { londonToday } = require('../support/london-day');
const { SINK } = require('../support/dog-photo-world');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-jcal-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

async function open(page, guard, answer) {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,',
    'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,per_dog,',
    'j3,t,water_bowls,Pretend water bowls,none,true,2020-01-01,,1,,,Cleaning,one_line,true'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (answer === 'abort') return route.abort('failed');
    const items = (b.items || []).map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'chk-' + i, at: new Date().toISOString(), who: 'Pretend Staff' } }));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { items } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  await expect(page.locator('#jobCals')).toBeVisible();
  return sent;
}

test('Daily records: All done today sends every job not done today as ONE list save, a per-dog job as one row per dog, and ticks the calendars together @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const today = londonToday();
  const dogs = await page.evaluate(() => { const v = jobsV(); return BLDJobCal.allDoneToday(v).items.filter((x) => x.key === 'bedding').map((x) => x.fields.subject_id); });
  expect(dogs.length).toBeGreaterThanOrEqual(2);                                   // the per-dog job expands to its dogs
  const all = page.locator('[data-jcal-all]');
  await expect(all).toHaveText('All done today (2)');                              // bowls + bedding; the notes job needs a note
  await all.click();
  const msg = page.locator('[data-jcal-all-msg]');
  await expect(msg).toContainText('Mark 2 jobs done for today?');
  await expect(msg).toContainText('Not included (they need a note, an amount or a photo; tick each one): Pretend water bowls.');
  expect(sent).toHaveLength(0);                                                    // nothing goes before Yes
  await page.locator('[data-jcal-all-yes]').click();
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="bedding"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="water_bowls"] [data-jcal-done]')).toHaveCount(1);   // still its own tick
  // ONE request: an add_many with 1 whole-site item and one item per dog, each with its own request id
  expect(sent).toHaveLength(1);
  expect(sent[0].action).toBe('add_many');
  const items = sent[0].items;
  expect(items).toHaveLength(1 + dogs.length);
  expect(new Set(items.map((x) => x.request_id)).size).toBe(items.length);
  expect(items[0]).toMatchObject({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'j1', outcome: 'ok', how_recorded: 'site_tap' } });
  expect(items.slice(1).map((x) => x.fields.subject_id).sort()).toEqual([...dogs].sort());
  items.slice(1).forEach((x) => { expect(x.action).toBeUndefined(); expect(x.fields).toMatchObject({ check_type_id: 'j2', outcome: 'ok', how_recorded: 'site_tap' }); });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);   // all settled
  await expect(page.locator('[data-jcal-all]')).toHaveCount(0);                    // nothing left to mark
});

test('Daily records: when All done today cannot be sent, nothing shows as done and the outbox keeps every item @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);   // the pretend save script is unreachable on purpose
  const sent = await open(page, guard, 'abort');
  const today = londonToday();
  const n = await page.evaluate(() => BLDJobCal.allDoneToday(jobsV()).items.length);
  await page.locator('[data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await expect(page.locator('[data-jcal-all-msg]')).toContainText('Nothing marked done.');
  expect(sent).toHaveLength(1);
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).not.toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="bedding"]').locator(`[data-day="${today}"]`)).not.toHaveClass(/\bdone\b/);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id));
  expect(kept).toHaveLength(n);                                                    // every item kept on the phone
  expect(kept.sort()).toEqual(sent[0].items.map((x) => x.request_id).sort());
});

test('All done today leaves out a dog already wormed today on the dog card: a parasite dose counts for the parasites job @regression', async ({ page, guard }) => {
  await open(page, guard);
  const r = await page.evaluate(() => {
    const v = jobsV();
    v.types = v.types.concat([{ id: 'j9', type_key: 'parasites', label: 'Pretend parasite control', target: 'none', active: 'true', effective_from: '2020-01-01', every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' }]);
    v.rules = (v.rules || []).concat([{ rule_key: 'compliance.calendar.bedding', value: '1', effective_from: '2020-01-01' }, { rule_key: 'compliance.calendar.parasites', value: '2', effective_from: '2020-01-01' }]);
    const before = BLDJobCal.allDoneToday(v).items.filter((x) => x.key === 'parasites').map((x) => x.fields.subject_id);
    v.records = Object.assign({}, v.records, { dispense: [{ id: 'dsp-w1', subject_id: before[0], given_on: v.today, product: 'Pretend wormer', dose_volume: '1 tablet' }] });
    const after = BLDJobCal.allDoneToday(v).items.filter((x) => x.key === 'parasites').map((x) => x.fields.subject_id);
    return { before, after };
  });
  expect(r.before.length).toBeGreaterThanOrEqual(2);
  expect(r.after).toEqual(r.before.slice(1));   // the wormed dog drops out; the others are still to do
});

// 4 Dec 2026 (the owner's phone: All done today for 17 items went as one list; the phone waits up to 6 minutes for it, near
// the script's own limit, the save lane held nothing else meanwhile, and nothing landed). Lists of 6, one after another.
test('All done today for many items goes as lists of at most 6, one after another, and every item gets its own answer @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const ans = await page.evaluate(() => sinkSendMany(Array.from({ length: 17 }, (_, i) => ({ table: 'check_log', action: 'add', fields: { check_type_id: 'j2', subject_id: 'sub-pretend-' + i, outcome: 'ok', how_recorded: 'site_tap' } }))));
  expect(sent.map((b) => b.action)).toEqual(['add_many', 'add_many', 'add_many']);
  expect(sent.map((b) => b.items.length)).toEqual([6, 6, 5]);
  expect(new Set(sent.flatMap((b) => b.items.map((x) => x.request_id))).size).toBe(17);
  expect(ans).toHaveLength(17);
  expect(ans.every((a) => a.ok)).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
});

// 4 Dec 2026 (overseer: assume All done today was pressed more than once). Each item's request id is fixed by the day, job
// and dog, so a second press while the first is still kept on this phone queues nothing new, and never a second row.
test('All done today pressed again while the first is still kept on this phone sends nothing new and keeps one of each @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);
  const sent = await open(page, guard, 'abort');
  const n = await page.evaluate(() => BLDJobCal.allDoneToday(jobsV()).items.length);
  await page.locator('[data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await expect(page.locator('[data-jcal-all-msg]')).toContainText('Nothing marked done.');
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id).sort());
  expect(first).toHaveLength(n);
  const before = sent.length;
  await page.locator('[data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await expect(page.locator('[data-jcal-all-msg]')).toContainText('Already kept on this device: nothing new to send.');
  expect(sent.length).toBe(before);                                                  // nothing new sent
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id).sort());
  expect(after).toEqual(first);                                                      // one of each, same ids
  // the ids are fixed by the day, job and dog: the same plan gives the same ids
  const same = await page.evaluate(() => { const v = jobsV(), p = BLDJobCal.allDoneToday(v); return p.items.map((it) => jcalRid(v.today, it)).sort(); });
  expect(same).toEqual(first);
});
