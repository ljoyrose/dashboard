// No-move: saving a diet on the dog card leaves the Save button and everything above or beside it in place, once saved
// and once refused, for a dog with a diet and one without. Invented rows; pretend save script; clock fixed.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { markAbove, movedSince } = require('../support/no-move');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const DIET_HEAD = 'id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at';
const KIBBLE = ['d1,t,sub-x1,Pretend kibble,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z'];

for (const start of ['with a diet', 'with no diet']) for (const outcome of ['saved', 'refused']) {
  test('dog card diet, ' + start + ': Save and everything above it stay put once ' + outcome + ' @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource/);
    await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
    put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
    put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, start === 'with a diet' ? KIBBLE : []));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    await page.route((u) => u.href.startsWith(SINK) && u.searchParams.get('status') === '1', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'pretend', switches: [{ name: 'TABLE_ON_diet', on: true }] }) }));
    let release; const gate = new Promise((r) => { release = r; });
    await page.route(SINK, async (route) => {
      await gate;
      if (outcome === 'saved') await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dit-new1' } }) });
      else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'pretend refusal' }) });
    });
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-dog-edit]').click();
    const f = card.locator('form.diet-form');
    await expect(f).toBeVisible();
    await f.locator('input[name=food]').fill('Pretend kibble');
    await f.locator('input[name=grams]').fill('130');
    const save = f.locator('button[type=submit]');
    expect(await markAbove(page, save, '#rows article.dc')).toBeGreaterThan(5);
    await save.click();
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // while saving
    release();
    await expect(card.locator('form.diet-form [data-diet-msg]')).not.toHaveText(/^\s*$/);
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // once answered
  });
}
