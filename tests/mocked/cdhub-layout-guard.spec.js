// Layout guard (the owner 2 Dec 2026: "each element keeps a fixed, predictable place inside its card"; a folding phone is
// about 412px closed and 860px open). On The round, a dog card, Areas, Compliance and the Temperatures page, at 360, 412,
// 860 and 1440px, nothing may end past the screen or past the card it sits in. Invented 27-animal set, pretend Google and
// Drive; one saved "empty" reading and the keep-photo rule on, so the round's rooms draw every cell.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { overflowsInPage } = require('../support/layout-guard');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
const SCREENS = [['The round', 'cdhub/#/round'], ['a dog card', 'cdhub/#/dogs/DOG'], ['Areas', 'cdhub/#/areas'], ['Compliance', 'cdhub/#/compliance'], ['Temperatures', 'cdhub/history.html']];

async function signIn(page, world, width) {
  const add = (name, lines) => { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = f.content.replace(/\n?$/, '\n') + lines.join('\n') + '\n'; f.size = String(f.content.length); };
  add('BLD-breeding_rule.csv', ['br-photo,ten-sample,job.temps_keep_photo,yes,2026-01-01,invented,,,,']);
  add('BLD-area_reading.csv', ['rdg-x1,ten-sample,ar-1,thm-1a,temperature,,,2026-03-10T00:00:00+00:00,2026-03-10T08:00:00Z,sample staff,yes,,typed,']);
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(c27.NOW);
  // the Temperatures page reads one published sheet as CSV: answered here with invented rows
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,reading_kind,max_temp,min_temp\n2026-03-09,observed,11.0,3.0\n' }));
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  return page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
}
/* every other start screen the bottom bar and More list offer (Records, People, Do, Items, Litters…), opened in place */
async function checkAll(page) {
  const ids = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('#nav [data-go]')).map((b) => b.dataset.go))].concat(['litters']));
  const bad = [];
  for (const id of ids) {
    await page.evaluate((i) => { history.replaceState(null, '', '#/' + i); go(i, false); window.scrollTo(0, 0); }, id);
    await page.waitForTimeout(300);
    const over = await page.evaluate(`(${overflowsInPage.toString()})()`);
    const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (doc > 0) bad.push(`#/${id}: the page scrolls sideways by ${doc}px`);
    over.forEach((o) => bad.push(`#/${id}: ${o.el} "${o.text}" ends ${o.by}px past ${o.where}`));
  }
  return bad;
}
async function check(page, dog) {
  const bad = [];
  for (const [name, url] of SCREENS) {
    await page.goto(url.replace('DOG', dog));
    if (/cdhub\/#/.test(url)) await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
    await expect(page.locator('#main').first()).toBeVisible();
    await page.waitForTimeout(300);
    const over = await page.evaluate(`(${overflowsInPage.toString()})()`);
    const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (doc > 0) bad.push(`${name}: the page scrolls sideways by ${doc}px`);
    over.forEach((o) => bad.push(`${name}: ${o.el} "${o.text}" ends ${o.by}px past ${o.where}`));
  }
  return bad;
}

for (const width of [360, 412, 860, 1440]) {
  test(`layout guard at ${width}px: every other hub start screen fits @regression`, async ({ page, world }) => {
    test.setTimeout(120_000);
    await signIn(page, world, width);
    expect(await checkAll(page)).toEqual([]);
  });
  test(`layout guard at ${width}px: the staff page fits @regression`, async ({ page, allowedConsole }) => {
    test.setTimeout(120_000);
    allowedConsole.push(/404/);   // the page asks for optional helper files that are not all published
    await page.setViewportSize({ width, height: 800 });
    await page.clock.setFixedTime(c27.NOW);
    await c27.staffScript(page);
    const bad = [];
    for (const r of ['home', 'm/temperature', 'm/moves', 'm/where', 'm/jobs', 'm/report', 'scan', 'device']) {
      await page.goto('about:blank');
      await page.goto('cdhub/staff/#' + r);
      await expect(page.locator('#screen')).not.toBeEmpty({ timeout: 15000 });
      await page.waitForTimeout(300);
      const over = await page.evaluate(`(${overflowsInPage.toString().replace("'#main *'", "'#screen *'")})()`);
      const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (doc > 0) bad.push(`staff #${r}: the page scrolls sideways by ${doc}px`);
      over.forEach((o) => bad.push(`staff #${r}: ${o.el} "${o.text}" ends ${o.by}px past ${o.where}`));
    }
    expect(bad).toEqual([]);
  });
  test(`layout guard at ${width}px: nothing on the main screens ends past the screen or its card @regression`, async ({ page, world }) => {
    test.setTimeout(120_000);
    const dog = await signIn(page, world, width);
    expect(await check(page, dog)).toEqual([]);
  });
}

test('layout guard on a folding phone closed (412px): the main screens fit @live', async ({ page, world }) => {
  test.setTimeout(120_000);
  const dog = await signIn(page, world, 412);
  expect(await check(page, dog)).toEqual([]);
});

// Inside the cards (2 Dec 2026): every fold on a screen opened, so what a fold holds is checked too. Each start screen, a
// dog card and the first screen one tap in from each kind of link (a room, a SOP, a Compliance list, a group of dogs).
for (const width of [360, 1440]) {
  test(`layout guard at ${width}px: with every fold open, nothing ends past the screen or its card @regression`, async ({ page, world }) => {
    test.setTimeout(240_000);
    const dog = await signIn(page, world, width);
    const ids = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('#nav [data-go]')).map((b) => b.dataset.go))].concat(['litters']));
    const targets = new Map(ids.map((i) => ['#/' + i, '#/' + i]));
    targets.set('#/dogs/' + dog, '#/dogs/' + dog);
    for (const id of ids) {
      await page.evaluate((i) => { history.replaceState(null, '', '#/' + i); go(i, false); }, id);
      await page.waitForTimeout(200);
      const hrefs = await page.evaluate(() => Array.from(document.querySelectorAll('#main a[href^="#/"]')).map((a) => a.getAttribute('href')).filter((h) => /^#\/[\w-]+\/[^/]+$/.test(h)));
      hrefs.forEach((h) => { const k = h.split('/')[1] + '/'; if (![...targets.keys()].some((t) => t.startsWith('#/' + k))) targets.set(h, h); });
    }
    const bad = [];
    for (const h of targets.keys()) {
      await page.goto('cdhub/' + h);
      await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
      if (/^#\/compliance/.test(h)) await page.locator('#cgSel').waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});   // its one redraw (group menu)
      await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
      await page.waitForTimeout(250);
      const over = await page.evaluate(`(${overflowsInPage.toString()})()`);
      const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (doc > 0) bad.push(`${h}: the page scrolls sideways by ${doc}px`);
      over.forEach((o) => bad.push(`${h}: ${o.el} "${o.text}" ends ${o.by}px past ${o.where}`));
    }
    expect(targets.size, 'start screens, a dog card and screens one tap in').toBeGreaterThan(15);
    expect(bad).toEqual([]);
  });
}
