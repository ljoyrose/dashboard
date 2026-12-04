// WORDS AND SIDE NOTES, every view (4 Dec 2026, the owner: "many sentences are not needed, others nonsense"; "a side note,
// not top of page"). The usability guard's help rule (one help line of 20 words or fewer, no file, table or script words)
// and meta rule (side notes after the main content) on each hub and staff view the wording fixes touched. 390px wide.
// Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { usabilityInPage } = require('../support/usability-guard');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
const U = usabilityInPage.toString();
/* the help lines are measured as shown: the owner's "show help" setting puts the show-help class on the page */
const findings = (page, root) => page.evaluate(() => document.documentElement.classList.add('show-help')).then(() => page.evaluate(`(${U})('${root}', {help: true, meta: true})`))
  .then((out) => out.filter((o) => o.rule === 'help' || o.rule === 'meta').map((o) => o.rule + ': ' + o.el + ' "' + o.text + '": ' + o.got));

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('hub views keep one short help line with no internal words, and side notes after the main content @regression', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
  const all = [];
  for (const view of ['round', 'dogs', 'items', 'sops', 'outstanding', 'compliance']) {
    await page.evaluate((v) => { history.replaceState(null, '', '#/' + v); go(v, false); }, view);
    await page.waitForTimeout(200);
    (await findings(page, '#main')).forEach((f) => all.push(view + ' ' + f));
  }
  expect(all).toEqual([]);
});

test('staff views keep one short help line with no internal words, and side notes after the main content @regression', async ({ page, allowedConsole }) => {
  allowedConsole.push(/404/);   // optional helper files the page asks for
  await page.clock.setFixedTime(c27.NOW);
  await c27.staffScript(page);
  for (const r of ['', 'device', 'm/jobs', 'm/temperature', 'm/where']) {
    await page.goto('about:blank');
    await page.goto('cdhub/staff/#' + r);
    await expect(page.locator('#screen')).not.toBeEmpty({ timeout: 15000 });
    await page.waitForTimeout(300);
    expect(await findings(page, '#screen'), r || 'home').toEqual([]);
  }
});

test('the sweep catches a long help line, an internal word and a side note above the content on a real view @regression', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
  await page.evaluate(() => { history.replaceState(null, '', '#/dogs'); go('dogs', false); });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const m = document.getElementById('main');
    m.insertAdjacentHTML('afterbegin', '<p class="mut" data-meta>As of 09:30</p><p class="help">one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone</p><p class="mut">Read from BLD-subject.csv</p>');
  });
  const got = (await findings(page, '#main')).join('\n');
  expect(got).toMatch(/help: .*21 words/);
  expect(got).toMatch(/help: .*internal word "BLD-"/);
  expect(got).toMatch(/meta: .*above/);
});
