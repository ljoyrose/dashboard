// SAVE IS THE ONLY STEP (the owner 17 Dec 2026, 18:22: "Do i need to press send now as well, if I pressed save i shouldn't
// need send"). A fresh save waiting under a minute on a device that is online says only "Sending…" (and do not type it
// again), with no Send now or Stop sending. Those come back once it has waited over a minute, the device is offline, or
// an answer says why it waits. Invented entries; a pretend save address that never answers.
const { test, expect } = require('../support/test');

const SINK = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const chk = (n, msAgo) => ({ id: 'rid-chk-' + n, at: new Date(Date.now() - msAgo).toISOString(), body: { table: 'check_log', action: 'add', fields: { check_type_id: 'ct-' + n, outcome: 'ok' } } });
async function open(page, box) {
  await page.route(SINK + '**', () => new Promise(() => {}));   // the send is under way and never answers
  await page.addInitScript(([b, url]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'test-code-1');
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('cdhub.outbox', JSON.stringify(b)); sessionStorage.setItem('seeded', '1');
  }, [box, SINK]);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  return page.locator('#hub-outbox');
}

test('@regression a fresh save waiting under a minute says only Sending, with no Send now or Stop sending; over a minute they come back', async ({ page }) => {
  const bar = await open(page, [chk(1, 10000)]);
  const line = bar.locator('[data-outbox-waiting]');
  await expect(line).toHaveText('Sending\u2026 Kept on this device: do not type again.');
  await expect(bar.locator('[data-outbox-send]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-stop]')).toHaveCount(0);
  // the same save, now over a minute old: the full line, with Send now and Stop sending
  await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('cdhub.outbox')); b[0].at = new Date(Date.now() - 70000).toISOString(); localStorage.setItem('cdhub.outbox', JSON.stringify(b)); hubAgeRefresh(); });
  await expect(line).toContainText('not sent yet');
  await expect(bar.locator('[data-outbox-send]')).toBeVisible();
  await expect(bar.locator('[data-outbox-stop]')).toBeVisible();
});

test('@regression a fresh save on a device that goes offline shows Send now and Stop sending at once', async ({ page, context }) => {
  const bar = await open(page, [chk(2, 5000)]);
  await expect(bar.locator('[data-outbox-send]')).toHaveCount(0);
  await context.setOffline(true);
  await expect(bar.locator('[data-outbox-send]')).toBeVisible();
  await expect(bar.locator('[data-outbox-stop]')).toBeVisible();
  await context.setOffline(false);
});
