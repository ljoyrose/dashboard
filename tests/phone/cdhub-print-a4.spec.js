// CD Hub print on A4 from a phone (13 Nov 2026): Print or Save as PDF on a phone gives the same pages as on a
// computer. Chrome's PDF of the phone page is the print preview. Invented rows only. CDHUB_PRINT_PDF=<folder> keeps them.
const { test, expect } = require('../support/test');
const P = require('../support/print-a4');

test.describe('Phone: CD Hub print on A4', () => {
  test('the round sheet: A4, 3 pages for 16 cabins, no bars on the paper', async ({ page, guard }) => {
    await P.openHub(page, guard);
    await page.evaluate(() => go('round'));
    await expect(page.locator('.rcabins > .card[data-area]')).toHaveCount(P.ROOMS);
    const pdf = await P.printPdf(page, 'phone-cdhub-round-sheet');
    expect(pdf.boxes.every((b) => P.isA4(b))).toBe(true);
    expect(pdf.count).toBe(3);
  });

  test('the Dogs page: A4, two whole cards a row', async ({ page, guard }) => {
    await P.openHub(page, guard);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#rows > article.dc')).toHaveCount(P.DOGS);
    await expect(page.locator('img.dogphoto:not(.off)')).toHaveCount(4);   // the photos are on the cards before printing
    await page.waitForFunction(() => Array.from(document.querySelectorAll('img.dogphoto:not(.off)')).every((i) => i.complete && i.naturalWidth > 0));
    const pdf = await P.printPdf(page, 'phone-cdhub-dogs');
    expect(pdf.boxes.every((b) => P.isA4(b))).toBe(true);
    expect(pdf.count).toBeLessThanOrEqual(6);
  });

  test('the Dogs page with play groups: the groups list and its Set members stay off the paper @regression @live', async ({ page, guard }) => {
    await P.openHub(page, guard, {
      'BLD-group.csv': P.csv('id,name,kind,sort,from_date', ['grp-1,Play group 1,play,1,2026-01-01', 'grp-2,Play group 2,play,2,2026-01-01']),
      'BLD-links.csv': P.csv('id,from_table,from_id,role,to_table,to_id,from_date,to_date', Array.from({ length: 8 }, (_, i) => `lnk-${i},subject,sub-${i},member_of,group,grp-${1 + (i % 2)},2026-01-01,`)),
    });
    await page.evaluate(() => go('dogs'));
    const list = page.locator('details.pgroups[data-k="play-groups-list"]');
    await expect(list.locator('> summary')).toContainText('Play groups (2)');
    await list.locator('> summary').click();
    await expect(page.locator('#rows > article.dc').first().locator('[data-k="play-groups"]')).toContainText('Play groups: 1');
    await page.emulateMedia({ media: 'print' });
    await expect(list).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    const pdf = await P.printPdf(page, 'phone-cdhub-dogs-play-groups');
    expect(pdf.boxes.every((b) => P.isA4(b))).toBe(true);
    expect(pdf.count).toBeLessThanOrEqual(6);
  });

  test('dog cards: Full A4, 2 per A4 and 4 per A4 give 1, 2 and 4 whole cards a page', async ({ page }) => {
    await P.openCards(page);
    for (const per of [1, 2, 4]) {
      await page.getByRole('button', { name: P.PER_LABEL[per] }).click();
      const pdf = await P.printPdf(page, 'phone-cdhub-kennel-cards-' + per + '-per-A4');
      expect(pdf.boxes.every((b) => P.isA4(b)), P.PER_LABEL[per]).toBe(true);   // all portrait (the owner's dog card, 18 Nov 2026)
      expect(pdf.count, P.PER_LABEL[per]).toBe(Math.ceil(P.CARDS / per));
    }
  });
});
