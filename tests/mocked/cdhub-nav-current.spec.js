// The bottom bar keeps the open tab marked (aria-current) through every later nav redraw. Invented data only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('nav: the open tab stays marked when the nav is drawn again after a read, while typing, and on a page under a tab @regression', async ({ page }) => {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later !== 'wait');
  const cur = () => page.evaluate(() => [...document.querySelectorAll('#nav [aria-current="page"]')].map((b) => b.dataset.go));
  await page.evaluate(() => go('compliance'));
  await expect.poll(cur).toEqual(['compliance']);
  await page.evaluate(() => needsRefresh());
  expect(await cur()).toEqual(['compliance']);
  await page.evaluate(() => {   // a read lands while a box on the page has the cursor
    var i = document.createElement('input'); i.setAttribute('data-test-typing', ''); document.getElementById('main').appendChild(i); i.focus();
    redrawAfterRead(); i.remove();
  });
  expect(await cur()).toEqual(['compliance']);
  const dog = await page.evaluate(() => CD.dogs[0].id);
  await page.evaluate((id) => go('dogs/' + id), dog);
  await expect.poll(cur).toEqual(['dogs']);
  await page.evaluate(() => needsRefresh());
  expect(await cur()).toEqual(['dogs']);
});
