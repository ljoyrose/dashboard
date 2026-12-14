// The owner, 14 Dec 2026 (dog card, Daily checks: "It says 1 not yet - identify what"): every count of not done or missed
// names its items, or opens to them in one select. The jobs not yet done today come first and are marked; "N missed"
// opens the N dates; a missed count never sits beside a tick; every day square has a readable key; the section names
// its dog. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard } = require('../support/dog-jobs-world');

test('dog card daily checks: N not yet today marks exactly N jobs first, N missed opens exactly N dates, no tick beside a missed count, a readable key, the dog named @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const j = c.locator('[data-k="daily"]');
  await expect(j.locator('[data-dj-who]')).toHaveText('Jobs for Dog A');
  const daily = j.locator('details.dj-grp[data-dj-grp="Daily checks"]');
  const n = await daily.locator('.dj-daily.nt').count();
  expect(n).toBeGreaterThan(0);
  // exactly N lines are marked not done, and they are the first N lines
  const lines = daily.locator('.dj-daily');
  await expect(daily.locator('.dj-daily.nt')).toHaveCount(n);
  for (let i = 0; i < n; i++) await expect(lines.nth(i)).toHaveClass(/\bnt\b/);
  for (let i = 0; i < n; i++) await expect(lines.nth(i).locator('.dj-stat')).toContainText('not yet today');
  // every missed count opens exactly that many dates, and no missed count sits beside a tick
  const missed = daily.locator('[data-dj-missed]');
  expect(await missed.count()).toBeGreaterThan(0);
  for (let i = 0; i < await missed.count(); i++) {
    const m = missed.nth(i), k = +(await m.textContent()).match(/^(\d+) missed$/)[1];
    const list = m.locator('xpath=..').locator('[data-dj-mdays]');
    await expect(list).toBeHidden();
    await m.click();
    await expect(list).toBeVisible();
    const dates = (await list.textContent()).replace(/^Missed: /, '').split(', ').filter(Boolean);
    expect(dates.length, 'dates listed for "' + k + ' missed"').toBe(k);
    for (const d of dates) expect(d).toMatch(/^\d{1,2} [A-Z][a-z]{2}( \d{4})?$/);
    const line = m.locator('xpath=ancestor::div[contains(@class,"dj-daily")]');
    await expect(line.locator('.dj-stat')).not.toContainText('✓');
  }
  // the key is readable (not hidden) and names every kind of square the strips use
  const key = j.locator('ul.dj-key');
  await expect(key).toBeVisible();
  await expect(key).not.toHaveAttribute('aria-hidden', 'true');
  const keyKinds = await key.locator('.dj-d').evaluateAll((els) => els.map((e) => [...e.classList].filter((c) => c !== 'dj-d' && c !== 't').sort().join(' ')));
  const used = await daily.locator('.dj-strip .dj-d').evaluateAll((els) => [...new Set(els.map((e) => [...e.classList].filter((c) => c !== 'dj-d' && c !== 't').sort().join(' ')))]);
  for (const u of used) expect(keyKinds, 'key has an entry for squares "' + u + '"').toContain(u);
});

// The owner, 14 Dec 2026 (screenshot: "Daily checks · 5 jobs · 1 not yet today", "where can I see what is missing"):
// the pill names the job when there are 1 or 2, and selecting it opens the group at the first job not yet done.
test('dog card: not yet today names its 1-2 jobs, and selecting it opens a folded group at the first one @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const daily = c.locator('[data-k="daily"] details.dj-grp[data-dj-grp="Daily checks"]');
  const nt = daily.locator('.dj-daily.nt');
  const n = await nt.count();
  expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(3);
  const labels = await nt.locator('.dday-line').allTextContents();
  const pillEl = daily.locator(':scope > summary .dj-ny');
  await expect(pillEl).toHaveText('not yet today: ' + labels.join(' and '));
  await expect(daily.locator('[data-dj-nyl]')).toHaveCount(0);
  await daily.locator(':scope > summary .dj-gname').click();   // fold it: only the summary shows
  await expect(daily).not.toHaveAttribute('open', '');
  await pillEl.click();
  await expect(daily).toHaveAttribute('open', '');
  await expect(nt.first()).toBeInViewport();
  await pillEl.click();   // selecting it again keeps it open
  await expect(daily).toHaveAttribute('open', '');
});

test('dog card: 3 or more not yet today shows the count and a "Not yet today:" line naming each job @regression @live', async ({ page, guard }) => {
  const types = ['ct-d1,t,daily_one,Pretend daily one,dog,2020-01-01,true,1,Daily checks,,,,,', 'ct-d2,t,daily_two,Pretend daily two,dog,2020-01-01,true,1,Daily checks,,,,,'];
  const c = await openCard(page, HUBS, guard, 'sub-g1', { types });
  const daily = c.locator('[data-k="daily"] details.dj-grp[data-dj-grp="Daily checks"]');
  const labels = await daily.locator('.dj-daily.nt .dday-line').allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(3);
  await expect(daily.locator(':scope > summary .dj-ny')).toHaveText(labels.length + ' not yet today');
  await expect(daily.locator('[data-dj-nyl]')).toHaveText('Not yet today: ' + labels.join(', '));
});
