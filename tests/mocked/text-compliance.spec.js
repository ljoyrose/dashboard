// FEWER, PLAINER WORDS (4 Dec 2026, the owner: "the sentences in this app, many are not needed, others nonsense"; "version
// being high on scroll is not normal... a side note, not top of page"). Compliance keeps only what the user must know or do,
// with side notes after the content. The usability guard's help and meta rules check it. Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { usabilityInPage } = require('../support/usability-guard');
const U = usabilityInPage.toString();
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test('the help and meta rules find a second help line, a long one, an internal word, and a side note above the content @regression', async ({ page }) => {
  await page.setContent('<!doctype html><html><body></body></html>');
  const run = (html) => page.evaluate(([h, u]) => { const d = document.createElement('div'); d.id = 'zz'; d.innerHTML = h; document.body.appendChild(d); const out = (0, eval)('(' + u + ')')('#zz', { help: true, meta: true }); d.remove(); return out.filter((o) => o.rule === 'help' || o.rule === 'meta').map((o) => o.rule + ': ' + o.got); }, [html, U]);
  expect(await run('<p class="help">One short line.</p><ul><li>a</li><li>b</li><li>c</li></ul><p data-meta>As of 09:30</p>')).toEqual([]);
  expect(await run('<p class="help">One.</p><p class="help">Two.</p>')).toEqual(['help: 2 help lines under one heading']);
  expect(await run('<h3>Fold A</h3><p class="help">One.</p><h3>Fold B</h3><p class="help">Two.</p>')).toEqual([]);   // one under each heading
  expect(await run('<p class="help">' + 'word '.repeat(21) + '</p>')).toEqual(['help: 21 words']);
  expect(await run('<p class="mut">Add rows compliance.calendar.job in the BLD-rule sheet.</p>')).toEqual([expect.stringMatching(/^help: internal word/)]);
  expect(await run('<p data-meta>As of 09:30</p><ul style="display:block;height:60px"><li>a</li></ul>')).toEqual(['meta: above ul']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('Compliance says only what to know or do; the as-of line and passing record checks sit last @regression', async ({ page }) => {
    await page.clock.setFixedTime(c27.NOW);
    await page.goto('cdhub/#/compliance');
    await page.locator('#signinbtn').click();
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
    await page.evaluate(() => { history.replaceState(null, '', '#/compliance'); go('compliance', false); });
    const main = page.locator('#main');
    await expect(main.locator('h2').first()).toHaveText('Compliance');
    for (const gone of ['A valid staff code saves through the save script', 'From saved records. Counts are', 'is flagged but never counted',
      'internal checks never count', 'Worked out from dated rows', 'Ending it discards everything', 'litters and matings are checked against',
      'compliance.calendar.']) await expect(main, gone).not.toContainText(gone);
    // the as-of line is the last thing; record checks that pass are in Details
    const asOf = main.locator('#compAsOf');
    await expect(asOf).toHaveAttribute('data-meta', '');
    expect(await page.evaluate(() => { const a = document.getElementById('compAsOf'), c = document.getElementById('checksCard'); return !!(c && (c.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)); })).toBe(true);
    const more = main.locator('#checksCard details.ck-more');
    await expect(more.locator('summary')).toHaveText('Details');
    await expect(more.locator('#ck-tables')).toBeAttached();
    await expect(main.locator('#checksCard > .ckrow#ck-tables')).toHaveCount(0);
    const found = (await page.evaluate(`(${U})('#main', {help: true, meta: true})`)).filter((o) => o.rule === 'help' || o.rule === 'meta').map((o) => o.rule + ': ' + o.el + ' "' + o.text + '": ' + o.got);
    expect(found).toEqual([]);
    // a jump to a record check opens Details
    await page.evaluate(() => { history.replaceState(null, '', '#/compliance/ck-tables'); go('compliance/ck-tables', false); });
    await expect(page.locator('#ck-tables')).toBeVisible();
  });
});
