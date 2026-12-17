// EVIDENCE FOLLOWS A CORRECTION (17 Dec 2026: a morning reading's photo was kept and linked to that reading; the owner then
// amended the reading, the save script wrote a correction and removed the original, and the card no longer showed the
// photo). A reading's evidence is any evidence link from its own id or from any id it corrects, along the chain.
// Invented room, readings, links and files; no save is sent.
const { test, expect, HUBS } = require('../fixtures/job34/load');

const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };
const DAY = '2026-11-11';

async function open(page, guard, rows) {
  await HUBS.cdhub.open(page, guard);
  const area = await page.evaluate(([r, day, rs]) => {
    T['BLD-breeding_rule.csv'] = r;
    go('round', false);
    const a = document.querySelector('.tmin[data-slot="am"]').getAttribute('data-area');
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).filter((x) => x.area_id !== a)
      .concat(rs.map((x) => Object.assign({ area_id: a, period_start: isoAt(day, '00') }, x)));
    T['BLD-links.csv'] = [{ id: 'lnk-1', from_table: 'area_reading', from_id: 'rdg-old', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: day }];
    showTables();
    return a;
  }, [[RULE], DAY, rows]);
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round', false); }, [RULE]);
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  return page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
}

test('@regression an amended reading still shows the photo kept with the reading it corrects (the original removed)', async ({ page, guard }) => {
  const ctl = await open(page, guard, [{ id: 'rdg-new', corrects_id: 'rdg-old', min_c: '11.4', max_c: '12.6', taken_at: DAY + 'T18:20:00Z' }]);
  await expect(ctl).toContainText('\u2713 Photo saved');
});

test("@regression a reading amended twice, every step still in the sheet, still shows the first photo along the chain", async ({ page, guard }) => {
  const ctl = await open(page, guard, [
    { id: 'rdg-mid', corrects_id: 'rdg-old', min_c: '11.3', max_c: '12.6', taken_at: DAY + 'T12:00:00Z' },
    { id: 'rdg-new', corrects_id: 'rdg-mid', min_c: '11.4', max_c: '12.6', taken_at: DAY + 'T18:20:00Z' }]);
  await expect(ctl).toContainText('\u2713 Photo saved');
});
