// Usability guard on The round's open states (the owner 2 Dec 2026, a folding phone: after Amend the max box was a sliver).
// A reading saved, then Amend open; the photo box open; a save waiting in the outbox line. Touch at 412, 600 and 860, a mouse
// at 1440 (tests/support/usability-guard.js). Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { usabilityInPage } = require('../support/usability-guard');
const { unfold } = require('../support/fold-open');

const U = usabilityInPage.toString();
const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_usable/exec';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];

for (const run of RUNS) {
  test.describe(`${run.touch ? 'a touch screen' : 'a mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    test(`The round open, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px: Amend open, the photo box open, nothing too small, nothing on top of anything @regression`, async ({ page, guard }) => {
      await page.setViewportSize({ width: run.width, height: 900 });
      await page.addInitScript(([u, c]) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', c); } catch (e) {} }, [SCRIPT, 'test-code-1']);
      let n = 0;
      await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + (++n), at: '2026-11-11T13:00:00Z' } }) }));
      await HUBS.cdhub.open(page, guard);
      await tabClick(page, '#nav button[data-go="round"]');
      await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; }, [RULE]);
      await page.locator('#rdate').fill('2026-11-11');
      await page.locator('#rdate').dispatchEvent('change');
      const area = await page.locator('.tmin[data-slot="pm"]').first().getAttribute('data-area');
      const mn = page.locator(`.tmin[data-area="${area}"][data-slot="pm"]`), mx = page.locator(`.tmax[data-area="${area}"][data-slot="pm"]`);
      const msg = page.locator(`.tmsg[data-area="${area}"][data-slot="pm"]`);
      await page.waitForFunction(() => LOAD.later === 'ok');
      await unfold(mn);
      await mn.fill('12.1'); await mn.blur(); await mx.fill('12.5'); await mx.blur();
      await expect(msg.locator('[data-saved="good"]')).toBeVisible();
      await mx.fill('13.0'); await mx.blur();
      await page.locator(`.tamend[data-area="${area}"][data-slot="pm"]`).getByRole('button', { name: 'Amend' }).click();
      await expect(msg.locator('.tc-max')).toBeVisible();
      await page.locator(`.rphoto[data-area="${area}"][data-slot="am"]`).click();
      await expect(page.locator(`[data-round-read^="${area}|am"]`)).toBeVisible();
      const bad = (await page.evaluate(`(${U})('#main')`)).map((o) => `${o.rule}: ${o.el} "${o.text}": ${o.got}`);
      expect(bad).toEqual([]);
    });
  });
}
