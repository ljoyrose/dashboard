// No dead ends (1 Dec 2026): a litter or dog named on the Litters card, the youngest dog on The round, and a room named
// by the room-limits data check each open their record. Invented rows only; nothing is posted.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('a litter, a dog in whelp, the youngest dog and an over-limit room each open their record @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');   // the later reads rebuild CD.matings: add the mating after them
  await page.evaluate(() => {
    const d = CD.dogs.find((x) => x.sex === 'Female') || CD.dogs[0];
    CD.matings = (CD.matings || []).concat([{ dam: d.id, sire: '', on: dayMinus(todayISO(), 30), litter: '', produced: '', method: '', due: '' }]);
    window.gestOn = () => ({ from: 58, to: 68, due: 63 });   // gestation rows are the owner's; a pretend set here
    window.__dam = d.id;
    go('litters', false);
  });
  const card = page.locator('#littersCard');
  const dam = await page.evaluate(() => window.__dam);
  await expect(card.locator('a[data-whelp-dog]')).toHaveAttribute('href', '#/dogs/' + dam);
  await expect(card.locator('a[data-litter-open]').first()).toHaveAttribute('href', /#\/litters\/.+/);
  await card.locator('a[data-litter-open]').first().click();
  await expect(page).toHaveURL(/#\/litters\/.+/);
  await page.evaluate(() => go('round', false));
  const young = page.locator('a[data-youngest]').first();
  await expect(young).toHaveAttribute('href', /#\/dogs\/.+/);
  const rooms = await page.evaluate(() => { const a = liveCabins()[0]; window.roomAudit = () => ({ over: [{ areaId: a.id, label: a.code || a.cabin, mix: '2 adults', alternatives: '1 adult', message: 'over', reasons: [] }], unknown: [] }); go('compliance', false); return a.id; });
  const link = page.locator('[data-ck-rooms] a[data-room-link]');
  await expect(link).toHaveAttribute('href', '#/areas/' + rooms);
});
