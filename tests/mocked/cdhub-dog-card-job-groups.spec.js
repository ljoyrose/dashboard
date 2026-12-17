// The dog card's jobs, grouped (the owner approved the design 2 Dec 2026, "BUILD IT ... exactly as shown"): Grouped by
// default, a per-person Grouped / One by one switch kept on this device, a group opens by itself when it has a late or due
// job, a 14-day strip with the concern line and Year / Month views for daily jobs, and as-needed jobs that show their last
// date, never "not yet today". Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard, day, TODAY, SINK } = require('../support/dog-jobs-world');
const { waitLaterLoaded } = require('../support/later');

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const words = (iso) => (+iso.slice(8)) + ' ' + MON[+iso.slice(5, 7) - 1] + (iso.slice(0, 4) !== TODAY.slice(0, 4) ? ' ' + iso.slice(0, 4) : '');

test('grouped is the default: every day groups with a 14-day strip, repeating groups by job group with late and due in the folded line @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const j = c.locator('[data-k="daily"]');
  await expect(j.getByRole('button', { name: 'Grouped' })).toHaveAttribute('aria-pressed', 'true');
  await expect(j.getByRole('button', { name: 'One by one' })).toHaveAttribute('aria-pressed', 'false');
  const daily = j.locator('details.dj-grp[data-dj-grp="Daily checks"]');
  await expect(daily).toHaveAttribute('open', '');
  await expect(daily.locator(':scope > summary')).toContainText('3 jobs');
  await expect(daily.locator(':scope > summary')).toContainText('not yet today: Exercise and play');
  const present = daily.locator('[data-dj-daily="roundpresence"]');
  await expect(present).toContainText('done today · 28 of 29 days · 1 not here');
  await expect(present.locator('.dj-d')).toHaveCount(14);
  await expect(present.locator('.dj-d.missed')).toHaveCount(1);
  await expect(present.locator('.dj-d.away')).toHaveCount(1);
  await expect(present.locator('.dj-d').last()).toHaveClass(/\bt\b/);   // today last
  const health = daily.locator('[data-dj-daily="healthcheckall"]');
  await expect(health.locator('.dj-d.con')).toHaveCount(1);
  await expect(health.locator('[data-dj-concern]')).toHaveText('Concern ' + words(day(-1)) + ': sore paw.' + (day(-90).slice(0, 4) === TODAY.slice(0, 4) ? ' 2 this year.' : ''));
  await expect(daily.locator('[data-dj-daily="exerciseall"]')).toContainText('not yet today');
  const groom = j.locator('details.dj-grp[data-dj-grp="Grooming"]');
  await expect(groom.locator(':scope > summary')).toContainText('5 jobs');
  await expect(groom.locator(':scope > summary [data-dj-pill="late"]')).toHaveText('1 late');
  await expect(groom.locator(':scope > summary [data-dj-pill="due"]')).toHaveText('1 due');
  await expect(groom).toHaveAttribute('open', '');   // late or due: open by itself
  await expect(groom.locator('[data-ddue="brush_bath_clip"] [data-ddue-state="late"]')).toHaveText('Late by 12 days');
  await expect(groom.locator('[data-ddue="ear_strip"] [data-ddue-state="today"]')).toHaveText('Due today');
  await expect(groom.locator('[data-djob="full_groom"]')).toContainText('next ' + words(day(64)) + ' · covers mini groom');
  await expect(groom.locator('[data-djob="full_groom"] [data-ddue-done]')).toHaveCount(0);   // up to date: no Done
  await expect(groom.locator('[data-ddue="full_shave"]')).toContainText('as needed · last ' + words(day(-120)));
  const health2 = j.locator('details.dj-grp[data-dj-grp="Health"]');
  await expect(health2.locator('[data-ddue="weight_condition"]').getByRole('button', { name: 'Add kg: Weight and condition' })).toBeVisible();
  const para = j.locator('details.dj-grp[data-dj-grp="Parasites and medicine"]');
  await expect(para.locator(':scope > summary [data-dj-pill="ok"]')).toHaveText('up to date');
  await expect(para).not.toHaveAttribute('open', '');   // nothing late or due: folded
  const rec = j.locator('details.dj-grp[data-dj-grp="Records and ID"]');
  await expect(rec).not.toHaveAttribute('open', '');
  await expect(j).not.toContainText('In season');   // an as-needed job with no group, never done for this dog: not listed
  const order = await j.locator('details.dj-grp').evaluateAll((els) => els.map((e) => e.getAttribute('data-dj-grp')));
  expect(order).toEqual(['Daily checks', 'Grooming', 'Health', 'Parasites and medicine', 'Records and ID']);
});

test('an as-needed job never says not yet today; medicine has no Done on the card (its own form) @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const para = c.locator('details.dj-grp[data-dj-grp="Parasites and medicine"]');
  await para.locator(':scope > summary').click();
  await expect(para.locator('[data-ddue="parasites"]')).toContainText('as needed · last ' + words(day(-18)));
  await expect(para.locator('[data-ddue="parasites"]')).not.toContainText('not yet');
  await expect(para.locator('[data-djob="medicine"]')).toContainText('as needed · none recorded');
  await expect(para.locator('[data-djob="medicine"] button')).toHaveCount(0);
});

test('One by one lists every job: needs doing late first, then up to date, then as needed; the choice is kept on this device for this person @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  await c.getByRole('button', { name: 'One by one' }).click();
  const j = page.locator('#rows article.dc[data-dog="sub-g1"] [data-k="daily"]');
  await expect(j.getByRole('button', { name: 'One by one' })).toHaveAttribute('aria-pressed', 'true');
  await expect(j.getByRole('button', { name: 'One by one' })).toBeFocused();
  await expect(j.locator('details.dj-grp')).toHaveCount(0);
  const secs = await j.locator('.dj-sec').allTextContents();
  expect(secs.map((s) => s.toUpperCase())).toEqual(['NEEDS DOING', 'UP TO DATE', 'AS NEEDED']);
  const names = await j.locator('.dj-row .dj-n').allTextContents();
  expect(names.slice(0, 4)).toEqual(['Weight and condition', 'Brush, bath, clip', 'Ear strip', 'Exercise and play']);
  expect(names.slice(-3)).toEqual(['Flea, worm and tapeworm', 'Full shave', 'Medicine given']);
  const key = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf('cdhub.dogjobs.view.') === 0));
  expect(key).toHaveLength(1);
  expect(key[0]).not.toContain('pretend-code');   // the staff code itself is never the key
  expect(await page.evaluate((k) => localStorage.getItem(k), key[0])).toBe('one');
  await page.reload();
  await page.evaluate(() => go('dogs/sub-g1'));
  await expect(page.locator('#rows article.dc[data-dog="sub-g1"] [data-dj-view="one"]')).toHaveAttribute('aria-pressed', 'true');
  // another person on this phone (another staff code) still gets the default
  await page.evaluate(() => localStorage.setItem('cdhub.sink.code', 'another-pretend-code'));
  await page.reload();
  await page.evaluate(() => go('dogs/sub-g1'));
  await expect(page.locator('#rows article.dc[data-dog="sub-g1"] [data-dj-view="grouped"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Year view shows the job a year at a time; a month opens that month; Month opens this month @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const daily = c.locator('details.dj-grp[data-dj-grp="Daily checks"]');
  await daily.getByRole('button', { name: 'Year view' }).click();
  const yr = c.locator('[data-dday-year-view]');
  await expect(yr).toHaveAttribute('data-dday-year-view', TODAY.slice(0, 4));
  await expect(yr.locator('[data-dday-yr]')).toHaveCount(+TODAY.slice(5, 7));
  await yr.locator('[data-dday-month="' + TODAY.slice(0, 7) + '"]').click();
  await expect(c.locator('[data-dday-cal]')).toHaveAttribute('data-dday-ym', TODAY.slice(0, 7));
  await c.locator('[data-dday-close]').click();
  await expect(c.locator('[data-dday-cal]')).toHaveCount(0);
  await c.locator('details.dj-grp[data-dj-grp="Daily checks"]').getByRole('button', { name: 'Month' }).click();
  await expect(c.locator('[data-dday-cal]')).toHaveAttribute('data-dday-ym', TODAY.slice(0, 7));
  await c.locator('[data-dj-daily="roundpresence"] .dj-n').click();
  await expect(c.locator('[data-dday-cal]')).toHaveAttribute('data-dday-key', 'roundpresence');
});

test('Done in a group sends one check_log add; the group stays as the person left it @regression @live', async ({ page, guard }) => {
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new-' + bodies.length, at: new Date().toISOString() } }) });
  });
  const c = await openCard(page, HUBS, guard);
  const rec = c.locator('details.dj-grp[data-dj-grp="Records and ID"]');
  await rec.locator('summary').click();
  await expect(rec).toHaveAttribute('open', '');
  await c.locator('[data-ddue="brush_bath_clip"]').getByRole('button', { name: 'Done: Brush, bath, clip' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toMatchObject({ table: 'check_log', action: 'add' });
  expect(bodies[0].fields).toMatchObject({ check_type_id: 'ct-bbc', subject_id: 'sub-g1', outcome: 'ok' });
  const card = page.locator('#rows article.dc[data-dog="sub-g1"]');
  // 3 Dec 2026 (the owner): the words show at the job's own row, not far down the card
  await expect(card.locator('[data-djob="brush_bath_clip"] [data-ddue-rmsg]')).toContainText(/Saved \d\d:\d\d/);
  await expect(card.locator('[data-ddue-msg]')).toHaveText('');
  await expect(card.locator('details.dj-grp[data-dj-grp="Records and ID"]')).toHaveAttribute('open', '');
});

test('the switch, the group lines and Done are 44px taps on a phone, with no sideways scroll', async ({ page, guard }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const c = await openCard(page, HUBS, guard);
  await waitLaterLoaded(page);   // the second batch of records is in (tests/support/later.js)
  for (const b of [c.getByRole('button', { name: 'Grouped' }), c.getByRole('button', { name: 'One by one' }), c.locator('details.dj-grp[data-dj-grp="Grooming"] summary'), c.getByRole('button', { name: 'Done: Brush, bath, clip' }), c.getByRole('button', { name: 'Year view' })]) {
    const r = await b.boundingBox();
    expect(r.height).toBeGreaterThanOrEqual(44);
  }
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test('another screen can add a button under a daily line through window.BLDDogJobsExtra @regression', async ({ page, guard }) => {
  await page.addInitScript(() => { window.BLDDogJobsExtra = (dog, key) => (key === 'healthcheckall' ? '<button type="button" class="dj-extra-btn" data-hc-open="' + dog + '">Check this dog</button>' : ''); });
  const c = await openCard(page, HUBS, guard);
  await waitLaterLoaded(page);   // the second batch of records is in (tests/support/later.js)
  const line = c.locator('[data-dj-daily="healthcheckall"]');
  await expect(line.getByRole('button', { name: 'Check this dog' })).toHaveAttribute('data-hc-open', 'sub-g1');
  await expect(c.locator('[data-dj-extra]')).toHaveCount(1);
  const b = await line.getByRole('button', { name: 'Check this dog' }).boundingBox();
  expect(b.height).toBeGreaterThanOrEqual(44);
});
