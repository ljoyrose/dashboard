const { test, expect } = require('../support/test');

test('an outside forecast, a usual value or a missing day is never shown as the reading of a past day', async ({ page }) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const keep = CD.outdoor;
    const row = (on, kind, max) => ({ on, kind, min: '1', max, phrase: '', cap: '', rain: '', wind: '' });
    const past = '2020-01-0', now = todayISO();
    CD.outdoor = [row(past + '1', 'forecast', '9'), row(past + '2', 'climate_normal', '9'), row(past + '3', 'missing', ''),
      row(past + '4', 'today', '7'), row(past + '4', 'actual', '8'), row(past + '4', 'climate_normal', '9'),
      row(past + '5', 'today', '6'), row(now, 'forecast', '5')];
    const out = ['1', '2', '3', '4', '5'].map((d) => outdoorLine(past + d)).concat(outdoorLine(now));
    CD.outdoor = keep;
    return out;
  });
  expect(r).toEqual(['', '', '', '8 / 1 °C', '6 / 1 °C', '5 / 1 °C']);
});

test('Temperature history leaves out forecast, usual and missing rows and prefers the finished row', async ({ page }) => {
  await page.goto('cdhub/history.html');
  const r = await page.evaluate(() => {
    const row = (on_date, reading_kind, max_temp) => ({ on_date, reading_kind, max_temp });
    const by = outsideDays([row('2020-01-01', 'forecast', '9'), row('2020-01-02', 'climate_normal', '9'), row('2020-01-03', 'missing', ''),
      row('2020-01-04', 'actual', '8'), row('2020-01-04', 'today', '7'), row('2020-01-05', 'today', '6'), row('2020-01-06', '', '5')]);
    return Object.keys(by).map((d) => d.slice(-1) + ':' + by[d].max_temp);
  });
  expect(r).toEqual(['4:8', '5:6', '6:5']);
});
