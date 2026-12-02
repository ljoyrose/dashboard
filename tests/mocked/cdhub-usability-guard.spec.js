// Usability guard (the owner 2 Dec 2026: many screens are hard to use, not only ones that spill). Every input wide enough
// to type in and the house height, every tap target the house height, no control on another, labels by their control,
// the same control in the same column down a list (tests/support/usability-guard.js). A finger is 44px at any width, a
// mouse 36px: touch emulated at 412, 600 and 860 (a folding phone closed, its inner screen and open wide), a mouse at 1440. Screens join this list
// as their fixes land. Invented 27-animal set, pretend Google and Drive.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { usabilityInPage } = require('../support/usability-guard');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
const U = usabilityInPage.toString();
const SCREENS = ['#/round', '#/staff', '#/items', '#/breed', '#/compliance', '#/compliance/compJobs', '#/map', '#/litters', '#/today', '#/today/bitches', '#/decide', '#/work', '#/dogs', '#/sops', '#/sops/Cleaning'];
const STAFF = ['home', 'm/temperature', 'm/moves', 'm/where', 'm/jobs', 'm/report', 'scan', 'device'];
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];
const line = (where) => (o) => `${where}: ${o.rule}: ${o.el} "${o.text}": ${o.got}`;

async function signIn(page, world, width) {
  const add = (name, lines) => { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = f.content.replace(/\n?$/, '\n') + lines.join('\n') + '\n'; f.size = String(f.content.length); };
  add('BLD-breeding_rule.csv', ['br-photo,ten-sample,job.temps_keep_photo,yes,2026-01-01,invented,,,,']);
  add('BLD-area_reading.csv', ['rdg-x1,ten-sample,ar-1,thm-1a,temperature,,,2026-03-10T00:00:00+00:00,2026-03-10T08:00:00Z,sample staff,yes,,typed,']);
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(c27.NOW);
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,reading_kind,max_temp,min_temp\n2026-03-09,observed,11.0,3.0\n' }));
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
}

for (const run of RUNS) {
  test.describe(`${run.touch ? 'a touch screen' : 'a mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    test(`usability guard, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px: the hub screens on the list, every fold open @regression`, async ({ page, world }) => {
      test.setTimeout(180_000);
      await signIn(page, world, run.width);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(run.touch);
      const bad = [];
      for (const h of SCREENS) {
        await page.goto('cdhub/' + h);
        await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
        await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
        await page.waitForTimeout(250);
        (await page.evaluate(`(${U})('#main')`)).forEach((o) => bad.push(line(h)(o)));
      }
      await page.goto('cdhub/history.html');
      await page.waitForTimeout(800);
      (await page.evaluate(`(${U})('body')`)).forEach((o) => bad.push(line('history.html')(o)));
      expect(bad).toEqual([]);
    });
    test(`usability guard, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px: every staff page @regression`, async ({ page, allowedConsole }) => {
      test.setTimeout(120_000);
      allowedConsole.push(/404/);   // the page asks for optional helper files that are not all published
      await page.setViewportSize({ width: run.width, height: 800 });
      await page.clock.setFixedTime(c27.NOW);
      await c27.staffScript(page);
      const bad = [];
      for (const r of STAFF) {
        await page.goto('about:blank');
        await page.goto('cdhub/staff/#' + r);
        await expect(page.locator('#screen')).not.toBeEmpty({ timeout: 15000 });
        await page.waitForTimeout(300);
        (await page.evaluate(`(${U})('#screen')`)).forEach((o) => bad.push(line('staff #' + r)(o)));
      }
      expect(bad).toEqual([]);
    });
  });
}
