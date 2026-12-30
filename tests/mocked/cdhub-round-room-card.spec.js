// The Round room card in one order: heading with the band and youngest, the dogs (each with its ⋯), one row of room actions,
// then the temperatures. Invented animals only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { pinTestDay } = require('../support/test-day');
const { unfold } = require('../support/fold-open');

async function seed(page, dob) {
  await pinTestDay(page);
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate((dob) => {
    var area = (CD.areas || []).filter(function (a) { return BLDOccupancy.takesDogs(a, todayLondon(), CD.req || []); })[0];
    window.__area = area.id;
    T['BLD-litter.csv'] = (T['BLD-litter.csv'] || []).concat([{ id: 'lit-rc', dob: '2026-11-01', born_on: '2026-11-01' }]);
    T['BLD-subject.csv'].push(
      { id: 'sub-rca', name: 'Young A', sex: 'Female', dob: dob, kind: 'Pup', birth_litter_id: 'lit-rc', species: 'dog' },
      { id: 'sub-rcb', name: 'Young B', sex: 'Male', dob: dob, kind: 'Pup', birth_litter_id: 'lit-rc', species: 'dog' });
    ['sub-rca', 'sub-rcb'].forEach(function (id) {
      T['BLD-occupancy.csv'].push({ subject_id: id, area_id: area.id, classification: 'Litter', off_site_kind: '', moved_in: '2026-11-01' });
      T['BLD-subject_status.csv'].push({ subject_id: id, state: 'Active', from_date: '2026-11-01' });
    });
    T['BLD-occupancy.csv'] = T['BLD-occupancy.csv'].filter(function (o) { return o.area_id !== area.id || /^sub-rc/.test(o.subject_id); });
    T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
    build(); CD._pups = null; CD._cnt = null; go('round');
  }, dob);
  await unfold(page.locator('#main [data-dog-open="sub-rca"]'));
  return page.locator(`#main .card[data-area="${await page.evaluate(() => window.__area)}"]`).first();
}

test('Round room card: band and youngest under the room name, dogs, one row of room actions, then temperatures; plain words @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  const card = await seed(page, '2026-11-01');
  const order = await card.evaluate((c) => {
    const top = (q) => { const e = c.querySelector(q); return e ? Math.round(e.getBoundingClientRect().top) : null; };
    return { h: top('h4'), band: top('.rband'), flap: top('select.racc'), dog: top('.drow'), actions: top('[data-room-actions]'), temps: top('.tmp') };
  });
  expect(order.h).toBeLessThan(order.band);
  expect(order.band).toBeLessThan(order.flap);
  expect(order.flap).toBeLessThan(order.dog);
  expect(order.dog).toBeLessThan(order.actions);
  expect(order.actions).toBeLessThan(order.temps);
  await expect(card.locator('.rband')).toContainText(' \u00b7 youngest: Young A');
  await expect(card).not.toContainText('\u2014');   // the card's lines and its add… list
  await expect(card.locator('select.radd option[value="sub-rca"]')).toContainText('Young A \u00b7 here');
  await expect(card.locator('[data-room-actions] button')).toHaveText(['All present', 'Collected (several)\u2026', 'Move\u2026']);
  const dogRow = card.locator('.drow').first();
  await expect(dogRow.locator('button[data-here]')).toHaveText('Present');
  await expect(dogRow.locator('button[data-nothere]')).toHaveText('Away');
  await expect(page.locator('#main button[data-pall-site]')).toHaveText('No changes');
  await expect(page.locator('#main [data-pwhy-apply]')).toHaveText('Apply');
  await expect(card.locator('select.racc option')).toHaveText(['flap', 'free access: flap open', 'limited: flap shut']);
  // a dog's ⋯ opens its own menu; Move… there opens the move list for that dog only
  const row = card.locator('.drow').filter({ has: page.locator('[data-dog-open="sub-rca"]') });
  await expect(row.locator('.dmenu')).toBeHidden();
  await row.locator('button[data-dmenu]').click();
  await row.locator('.dmenu button[data-move-dog]').click();
  const pick = card.locator('[data-move-host] [data-move-panel]');
  await expect(pick).toBeVisible();
  await expect(pick.locator('.movehead')).toContainText('Move Young A to:');
  await expect(pick.locator('[data-move-to]:not([data-move-dog="sub-rca"])')).toHaveCount(0);
});

test('Round room card: dogs with no date of birth say so in one plain sentence @regression', async ({ page }) => {
  const card = await seed(page, '');
  await expect(card.locator('.rband')).toHaveText('No date of birth, so no band.');
});
