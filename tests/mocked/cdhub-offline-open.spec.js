// After one visit online, every CD Hub page opens with no signal: the service worker keeps the files saved and queued
// at install (SHELL), and the open page asks it to keep the first-use files too (LATER, the 'warm' message), unless
// the device has Data Saver on. Invented rows only; pretend Google and Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const fs = require('fs');
const path = require('path');

const sw = fs.readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
const LATER = (() => { const a = sw.indexOf('var LATER = ['), b = sw.indexOf('];', a); return (sw.slice(a, b).match(/'[^']+'/g) || []).map((x) => x.slice(1, -1)); })();
const kept = (page) => page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname.replace(/^\/dashboard\//, '')); return out; });
const PAGES = ['map', 'today', 'work', 'decide', 'round', 'dogs', 'areas', 'litters', 'sops', 'compliance', 'yearly', 'items', 'shape', 'buyers', 'enquiries', 'imports', 'admin', 'soc', 'rota'];

test.use({ serviceWorkers: 'allow' });

test('after one visit online, every CD Hub page opens with no signal @regression', async ({ page, guard, context, allowedConsole }) => {
  test.setTimeout(180000);
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller || navigator.serviceWorker.ready);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await expect.poll(async () => { const k = await kept(page); return LATER.filter((f) => k.indexOf(f) < 0); }, { timeout: 60000 }).toEqual([]);   // every first-use file kept
  await page.waitForTimeout(1500);   // the copy of the records kept on the device is written after the read
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && document.querySelector('#main h2'), null, { timeout: 30000 });
  const bad = [];
  for (const id of PAGES) {
    await page.evaluate((v) => go(v), id);
    await expect.poll(() => page.evaluate(() => { const w = document.getElementById('cdWait'); return w ? w.getAttribute('data-wait') : 'ok'; }), { timeout: 15000 }).not.toBe('loading');
    // older readings come from Drive, so with no signal Yearly print says it cannot get them: not a page that failed to load
    const w = await page.evaluate(() => { const x = document.getElementById('cdWait'); return x && !/^old/.test(x.getAttribute('data-wait')) ? x.innerText.slice(0, 100) : ''; });
    if (w) bad.push(id + ': ' + w);
  }
  await context.setOffline(false);
  expect(bad).toEqual([]);
});

for (const [name, conn] of [['Data Saver on', { saveData: true }], ['a 2g signal', { effectiveType: '2g' }], ['a slow-2g signal', { effectiveType: 'slow-2g' }]]) {
  test('with ' + name + ', the first-use files are not fetched ahead @regression', async ({ page, guard }) => {
    await page.addInitScript((v) => { Object.defineProperty(navigator, 'connection', { value: v, configurable: true }); }, conn);
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForTimeout(3000);
    const k = await kept(page);
    expect(k).toContain('cdhub/index.html');
    expect(k).not.toContain('enquiries/core.js');
  });
}

test('another hub never asks for CD Hub\'s first-use files @regression', async ({ page }) => {
  await page.goto('money/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(3000);
  expect(await kept(page)).not.toContain('cdhub/job-calendar.js');
});
