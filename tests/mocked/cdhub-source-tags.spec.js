// Source tags (owner decision A, 8 Dec 2026): new saves write "App, <area>". Old saved tags are not rewritten: they show in
// today's words, and a check on owner-typed text accepts the old and the new wording. Invented rows only.
const { test, expect } = require('../support/test');
const { openView } = require('../support/tabs');

async function signedIn(page) {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof bbOnlyType === 'function' && typeof LOAD !== 'undefined' && LOAD.state === 'ok');
}

test('an old product-name check type and an old "not CD Hub" work row still match, and so do the new words @regression', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const keep = T['BLD-WORK.csv'];
    const bb = [{ group: 'Breed Better' }, { group: BB_NAME }, { note: 'Breed Better: hips' }, { note: BB_NAME + ' : hips' }, { group: 'Health', note: 'hips' }, null].map(bbOnlyType);
    T['BLD-WORK.csv'] = [{ id: 'w1', evidence: 'not CD Hub work' }, { id: 'w2', evidence: 'not in the app' }, { id: 'w3', evidence: 'done in the app' }, { id: 'w4', area: 'CCP' }];
    const work = workRows().map((r) => r.id);
    T['BLD-WORK.csv'] = keep;
    return { bb, work };
  });
  expect(got).toEqual({ bb: [true, true, true, true, false, false], work: ['w3'] });
});

test('old source tags show in the current words on the hub, and the saved row keeps its value @regression', async ({ page }) => {
  await signedIn(page);
  const got = await page.evaluate(() => {
    const row = { source: 'CD Hub, Arrange Main' };
    const out = ['CD Hub, Arrange Main', 'CD Hub Settings, Menu', 'dashboard', 'staff phone', 'Breed Better certificate', 'owner'].map(hideSource);
    return { out, row: row.source, name: BB_NAME };
  });
  expect(got.out).toEqual(['App, Arrange Main', 'App settings, Menu', 'App, Medicines', 'App, Jobs', got.name + ' certificate', 'owner']);
  expect(got.row).toBe('CD Hub, Arrange Main');
});

test('Compliance: no rule source line shows the old app or product name @live', async ({ page }) => {
  await signedIn(page);
  await openView(page, 'compliance');
  await expect(page.locator('#compRules')).toHaveCount(1);
  const lines = await page.locator('#compRules tr[data-rule] ul.notes li').allTextContents();
  const src = lines.filter((t) => /^Source:/.test(t));
  expect(src.filter((t) => /CD Hub|Breed Better/.test(t))).toEqual([]);
});
