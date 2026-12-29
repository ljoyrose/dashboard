const { test: base, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { buildWorld, IDS } = require('../support/world');

const FV = 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason\nfv-t1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,every row\n';
const AUD = 'id,code,name,description,is_signed_in,rank,notes\naud-staff,staff,Staff,works here,yes,60,\n';
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  d.file('adm-fv', 'BLD-field_visibility.csv', FV, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  d.file('adm-aud', 'BLD-audience.csv', AUD, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  await use(d);
} });
const SINK = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const read = (page) => page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
const loaded = (page) => page.evaluate(() => typeof AdminView !== 'undefined');
function asks(page, name) { const got = []; page.on('request', (r) => { if (new URL(r.url()).pathname.endsWith('/cdhub/' + name)) got.push(Date.now()); }); return got; }

test('first open does not fetch admin.js; Settings and Staff are still offered, load it once and show', async ({ page, guard }) => {
  const got = asks(page, 'admin.js');
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('load');
  await read(page);
  expect(got).toHaveLength(0);
  expect(await page.evaluate(() => ['admin', 'staff', 'qrprint', 'imports'].map((v) => navHas(v)))).toEqual([true, true, true, true]);
  await page.evaluate(() => go('admin'));
  await expect(page.locator('#cdWait')).toHaveCount(0);
  await expect(page.locator('#main .adm-card').first()).toBeVisible();
  await page.evaluate(() => go('staff'));
  await expect(page.locator('#main h2').first()).toBeVisible();
  await expect(page.locator('#cdWait')).toHaveCount(0);
  expect(got).toHaveLength(1);
  const f = await page.evaluate(() => [LAZY.adm.files, AdminView.FILES, WANT]);
  expect(f[0].slice().sort()).toEqual(f[1].slice().sort());
  for (const x of f[1]) expect(f[2], x).toContain(x);
});

base('without the permission rows Settings is not offered, before or after admin.js loads', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await read(page);
  expect(await page.evaluate(() => navHas('admin'))).toBe(false);
  expect(await page.evaluate(() => BLDLazy.load(LAZY.adm.src).then(() => navHas('admin')))).toBe(false);
});

test('Main, Today, the counts and the Compliance link work before admin.js loads, and the link opens Settings on its card', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await read(page);
  const before = await page.evaluate(() => JSON.stringify([chipCounts(), needsToday().map((x) => x.title), navLayout()]));
  await page.evaluate(() => go('today'));
  await expect(page.locator('#main h2').first()).toBeVisible();
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#cdWait')).toHaveCount(0);
  const link = page.locator('[data-adm-pre="codes"]');
  await expect(link).toHaveCount(1);
  expect(await loaded(page)).toBe(false);
  await link.evaluate((b) => b.click());
  await expect.poll(() => loaded(page)).toBe(true);
  await expect.poll(() => page.evaluate(() => AdminView._state.open)).toBe('codes');
  await expect(page.locator('#main .adm-card').first()).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([chipCounts(), needsToday().map((x) => x.title), navLayout()]))).toBe(before);
});

test('a link to one visit in Settings still opens that visit when admin.js was not loaded yet', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await read(page);
  await page.evaluate(() => go('admin?visit_tag=vt-1'));
  await expect(page.locator('#main .adm-card').first()).toBeVisible();
  expect(await page.evaluate(() => AdminView._state.open)).toBe('visits');
});

for (const id of ['admin', 'staff']) {
  test(`${id}: a failed load says so with Try again, and Try again opens the page`, async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
    let fail = true;
    await page.route('**/cdhub/admin.js*', (r) => (fail ? r.fulfill({ status: 500, body: '' }) : r.fallback()));
    await HUBS.cdhub.open(page, guard);
    await read(page);
    await page.evaluate((v) => go(v), id);
    await expect(page.locator('#cdWait')).toContainText('This page could not load');
    const again = page.locator('#cdWait').getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    fail = false;
    await again.click();
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect.poll(() => loaded(page)).toBe(true);
    await expect(page.locator('#main h2').first()).toBeVisible();
  });
}

test('an unsent Settings entry is sent from Main without opening Settings', async ({ page, guard }) => {
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (r) => {
    const b = JSON.parse(r.request().postData() || '{}'); if (b.table === 'check_setting') sent.push(b);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'cst-1' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await read(page);
  const kept = await page.evaluate((u) => {
    localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    const k = hubKeep({ v: 1, request_id: 'rid-set-1', table: 'check_setting', action: 'add', fields: { check_type_id: 'cty-1', every_days: '2' } });
    hubFlush(); return k;
  }, SINK);
  expect(kept).toBeTruthy();
  await expect.poll(() => sent.map((b) => b.request_id)).toEqual(['rid-set-1']);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await loaded(page)).toBe(false);
});

test.describe('with the service worker running', () => {
  test.use({ serviceWorkers: 'allow' });
  test('after one normal load, Settings and Staff open with no signal', async ({ page, guard, context, allowedConsole }) => {
    allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/);
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await read(page);
    expect(await loaded(page)).toBe(false);
    await context.setOffline(true);
    await page.evaluate(() => go('admin'));
    await expect(page.locator('#main .adm-card').first()).toBeVisible();
    await page.evaluate(() => go('staff'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect(page.locator('#main h2').first()).toBeVisible();
    await context.setOffline(false);
  });
});
