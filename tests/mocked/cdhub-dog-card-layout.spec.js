// The record card: most-used sections first, each closed to one line (its fixed name, a count, the latest), Today open
// only while something is not yet done; Records holds the chip, documents, findings, DNA, litters and Rx; Links holds
// BFFs and videos. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard } = require('../support/dog-jobs-world');

test('@regression record card: sections in use order, each closed to one line; Records and Links open on a tap', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const order = await c.locator('.dc-sects > *').evaluateAll((els) => els.map((e) => e.getAttribute('data-k') || (e.querySelector('[data-k]') || {}).getAttribute && e.querySelector('[data-k]').getAttribute('data-k')));
  const want = ['daily', 'meds', 'weight', 'notes', 'vacc', 'records', 'linksec'];
  expect(order.filter((k) => want.includes(k))).toEqual(want);
  await expect(c.locator('details.dj-today')).toHaveAttribute('open', '');   // something is not yet done today
  await expect(c.locator('details.dj-today > summary .dj-gname')).toHaveText('Today');
  await expect(c.locator('details.dj-today > summary [data-dj-pill="due"]')).toHaveText('1 not yet');
  for (const k of ['records', 'linksec']) await expect(c.locator(`details[data-k="${k}"]`)).not.toHaveAttribute('open', '');
  await expect(c.locator('details.meds > summary .dcs-name')).toHaveText('Medicines');
  await expect(c.locator('details.wtc > summary .dcs-name')).toHaveText('Weight');
  await expect(c.locator('details[data-k="notes"] > summary .dcs-name')).toHaveText('Notes');
  await expect(c.locator('details.vacc > summary .dcs-name')).toHaveText('Vaccines');
  await expect(c.locator('details[data-k="records"] > summary .dcs-name')).toHaveText('Records');
  await expect(c.locator('details[data-k="linksec"] > summary .dcs-name')).toHaveText('Links');
  await expect(c.locator('[data-k="records"] [data-k="chip"]')).toBeHidden();
  await c.locator('details[data-k="records"] > summary').click();
  await expect(c.locator('[data-k="records"] [data-k="chip"]')).toBeVisible();
  await expect(c.locator('[data-k="linksec"] details[data-k="friends"]')).toBeHidden();
  await c.locator('details[data-k="linksec"] > summary').click();
  await expect(c.locator('[data-k="linksec"] details[data-k="friends"]')).toBeVisible();
  await expect(c.locator('[data-k="linksec"] details[data-k="videos"]')).toBeVisible();
});

test('@regression record card at 412px: closed lines are 44px taps and nothing scrolls sideways', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  const c = await openCard(page, HUBS, guard);
  for (const s of ['details.dj-today > summary', 'details.dj-rep > summary', 'details.meds > summary', 'details.wtc > summary', 'details[data-k="records"] > summary', 'details[data-k="linksec"] > summary']) {
    const r = await c.locator(s).boundingBox();
    expect(r.height, s).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
