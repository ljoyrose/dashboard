// Outdoor forecast strip: a line says how old the forecast is once it is over 6 hours old. Invented rows only.
const { test, expect } = require('../support/test');

test('stale forecast: "Forecast updated" with days left, "No forecast since" with none, nothing when fresh', async ({ page }) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const keep = CD.outdoor;
    const row = (on, kind, cap) => ({ on, kind, min: '5', max: '9', phrase: '', cap, rain: '0', wind: '5' });
    const cap = '2026-12-21T00:42Z';
    CD.outdoor = [row('2026-12-21', 'today', cap), row('2026-12-22', 'forecast', cap), row('2026-12-27', 'forecast', cap)];
    const stale = outdoorStrip('2026-12-23');
    const none = outdoorStrip('2026-12-28');
    const fresh = outdoorStaleLine(true, new Date('2026-12-21T05:00Z'));
    const old = outdoorStaleLine(true, new Date('2026-12-21T07:00Z'));
    CD.outdoor = [];
    const empty = outdoorStrip('2026-12-23');
    CD.outdoor = keep;
    return { stale, none, fresh, old, empty };
  });
  expect(r.stale).toContain('class="wk"');
  expect(r.stale).toContain('Forecast updated: Mon 21 Dec');
  expect(r.none).not.toContain('class="wk"');
  expect(r.none).toContain('No forecast since Mon 21 Dec');
  expect(r.fresh).toBe('');
  expect(r.old).toContain('Forecast updated: Mon 21 Dec');
  expect(r.empty).toBe('');
});

test('the MET Norway credit shows under the strip only when a shown forecast day came from MET Norway', async ({ page }) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const keep = CD.outdoor;
    const row = (on, src) => ({ on, kind: 'forecast', min: '5', max: '9', phrase: '', cap: new Date().toISOString(), src, rain: '0', wind: '5' });
    CD.outdoor = [row('2026-12-24', 'MET Norway Locationforecast (CC BY 4.0)'), row('2026-12-25', 'Open-Meteo (free, no key)')];
    const met = outdoorStrip('2026-12-23');
    CD.outdoor = [row('2026-12-24', 'Open-Meteo (free, no key)')];
    const other = outdoorStrip('2026-12-23');
    CD.outdoor = keep;
    return { met, other };
  });
  expect(r.met).toContain('Weather data: MET Norway');
  expect(r.met).not.toContain('data-outdoor-stale');
  expect(r.other).not.toContain('Weather data');
});
