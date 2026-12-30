const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\n';
const NEEDS = 'id,tenant_id,need_type,target_table,target_id,from_date,to_date,source,set_by,set_on\n';
const THERMOS = 'id,name,area_id\nthm-1,Sample thermometer,area-r1\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c\nrdg-1,area-r1,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,12.0,15.0\nrdg-0,area-r1,2025-11-05T09:00:00Z,2025-11-05T00:00:00+00:00,12.0,15.0\n';
const SUBJ = 'id,tenant_id,name,sex,dob\npup-1,t,Sample pup,F,2026-01-04\n';
const OCC = 'id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out\nocc-1,t,pup-1,area-r1,,2026-01-04,\n';
const RULES = 'id,rule_key,value,effective_from\n';
const ALINK = 'id,area_id,linked_area_id,from_date,to_date\n';
const OUTDOOR = 'on_date,reading_kind,max_temp,min_temp\n2026-01-05,sample,5.3,-1.9\n';
const FAIL = /Couldn\u2019t load temperatures\. Try again\./;

function world(guard) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-req', 'BLD-requirement.csv', NEEDS);
  upsert('bld-thermo', 'BLD-thermometer.csv', THERMOS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  upsert('bld-subj', 'BLD-subject.csv', SUBJ);
  upsert('bld-occ', 'BLD-occupancy.csv', OCC);
  upsert('bld-rule', 'BLD-breeding_rule.csv', RULES);
  upsert('bld-alink', 'BLD-area_link.csv', ALINK);
}
async function go(page) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: OUTDOOR }));
  await page.goto('cdhub/history.html');
}
async function failed(page) {
  await expect(page.locator('#main')).toContainText(FAIL, LOADED);
  await expect(page.locator('#livepill')).not.toHaveText('Up to date');
  await expect(page.locator('#main')).not.toContainText(/readings|No limit row/);
}

test('a good load draws the page and says Up to date', async ({ page, guard }) => {
  world(guard);
  await go(page);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await expect(page.locator('#main')).not.toContainText(FAIL);
});

for (const name of ['BLD-area_reading.csv', 'BLD-temperature_band.csv', 'BLD-area.csv', 'BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-requirement.csv', 'BLD-thermometer.csv', 'BLD-area_link.csv', 'BLD-breeding_rule.csv']) {
  test('lookup finds nothing (twice): ' + name + ', the page says it could not load and draws nothing', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
    world(guard);
    guard.world.files = guard.world.files.filter((x) => x.name !== name);
    await go(page);
    await failed(page);
  });
}

for (const name of ['BLD-area_reading.csv', 'BLD-temperature_band.csv', 'BLD-area.csv', 'BLD-thermometer.csv', 'BLD-requirement.csv', 'BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-area_link.csv', 'BLD-breeding_rule.csv']) {
  test('lookup error: ' + name + ', even after the quiet retry, the page says it could not load', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
    world(guard);
    guard.world.failFor = encodeURIComponent("name='" + name + "'").replace(/'/g, '%27');
    guard.world.failWith = { status: 500, reason: 'backendError', message: 'Pretend failure', times: 50 };
    await go(page);
    await failed(page);
  });
  test('read error: ' + name + ', the page says it could not load', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
    world(guard);
    guard.world.failFor = guard.world.files.find((x) => x.name === name).id;
    guard.world.failWith = { status: 500, reason: 'backendError', message: 'Pretend failure', times: 50 };
    await go(page);
    await failed(page);
  });
}

test('one failed lookup is retried quietly: the page loads', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
  world(guard);
  guard.world.failFor = encodeURIComponent("name='BLD-area_reading.csv'").replace(/'/g, '%27');
  guard.world.failWith = { status: 500, reason: 'backendError', message: 'Pretend failure', times: 1 };
  await go(page);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
});

test('a year change that fails halfway draws nothing from it, and Save as PDF, Print / PDF and missing slots refuse', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
  world(guard);
  await go(page);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; window.__downloads = 0; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads++; else c.call(this); }; });
  guard.world.failFor = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv').id;
  guard.world.failWith = { status: 500, reason: 'backendError', message: 'Pretend failure', times: 50 };
  const ok = await page.evaluate(() => historyYear(2025));
  expect(ok).toBe(false);
  await failed(page);
  await page.evaluate(() => { repPrint(); missDownload(); });
  expect(await page.evaluate(() => [window.__printed, window.__downloads, LOAD_OK])).toEqual([0, 0, false]);
  await expect(page.locator('#rpPanel:not([hidden]), [data-rp-panel]:not([hidden])')).toHaveCount(0);
});

for (const name of ['BLD-area_reading.csv', 'BLD-temperature_band.csv', 'BLD-area.csv', 'BLD-thermometer.csv', 'BLD-requirement.csv', 'BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-area_link.csv', 'BLD-breeding_rule.csv']) {
  test('a partial search answer (incompleteSearch) for ' + name + ' is a failed load, never "absent"', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/load failed|not found|search incomplete|Failed to load resource|500|Pretend failure/);
    world(guard);
    await page.route((url) => /googleapis\.com\/drive\/v3\/files\?/.test(url.href) && decodeURIComponent(url.search).indexOf("name='" + name + "'") >= 0,
      (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ incompleteSearch: true, files: [] }) }));
    await go(page);
    await failed(page);
  });
}

test('two files with the exact name of a list: a failed load, not the first one', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/load failed|more than one|Failed to load resource/);
  world(guard);
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv');
  guard.world.file('bld-readings-2', 'BLD-area_reading.csv', READINGS, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  await go(page);
  await failed(page);
});

test('the lookup asks Google once which drive the folder is in, then searches that drive only', async ({ page, guard }) => {
  world(guard);
  const lookups = [], folderAsks = [];
  page.on('request', (r) => {
    const u = decodeURIComponent(r.url());
    if (/googleapis\.com\/drive\/v3\/files\?/.test(r.url())) lookups.push(u);
    if (/googleapis\.com\/drive\/v3\/files\/[^/?]+\?fields=id,driveId/.test(u)) folderAsks.push(u);
  });
  await go(page);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  const drive = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv').driveId;
  const mine = lookups.filter((u) => u.indexOf("' in parents and name='") >= 0);
  expect(mine.length).toBeGreaterThan(5);
  expect(mine.every((u) => u.indexOf('corpora=drive&driveId=' + drive) >= 0 && /incompleteSearch/.test(u) && !/allDrives/.test(u))).toBe(true);
  expect(folderAsks.length).toBe(1);
});

test('an ordinary folder (no driveId): the lists are searched without a drive, and load', async ({ page, guard }) => {
  world(guard);
  const lookups = [];
  page.on('request', (r) => { if (/googleapis\.com\/drive\/v3\/files\?/.test(r.url())) lookups.push(decodeURIComponent(r.url())); });
  await page.route(/googleapis\.com\/drive\/v3\/files\/[^/?]+\?fields=id(,|%2C)driveId/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'folder' }) }));
  await go(page);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  expect(lookups.filter((u) => u.indexOf("' in parents and name='") >= 0).every((u) => !/corpora=/.test(u))).toBe(true);
});

for (const [what, answer] of [['refused', { status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 500, message: 'Pretend failure' } }) }], ['a wrong driveId', { status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'folder', driveId: 'drv-not-this-one' }) }]]) {
  test('the question which drive the folder is in, ' + what + ': a failed load, never an empty page', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/load failed|not found|Failed to load resource|500|Pretend failure/);
    world(guard);
    await page.route(/googleapis\.com\/drive\/v3\/files\/[^/?]+\?fields=id(,|%2C)driveId/, (route) => route.fulfill(answer));
    await go(page);
    await failed(page);
  });
}

for (const name of ['BLD-area_reading.csv', 'BLD-temperature_band.csv', 'BLD-area.csv', 'BLD-thermometer.csv', 'BLD-requirement.csv', 'BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-area_link.csv', 'BLD-breeding_rule.csv']) {
  test('a partial search answer that still holds exactly one ' + name + ': it is used, and the page loads', async ({ page, guard }) => {
    world(guard);
    const f = guard.world.files.find((x) => x.name === name);
    await page.route((url) => /googleapis\.com\/drive\/v3\/files\?/.test(url.href) && decodeURIComponent(url.search).indexOf("name='" + name + "'") >= 0,
      (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ incompleteSearch: true, files: [{ id: f.id, name: f.name, mimeType: f.mimeType }] }) }));
    await go(page);
    await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  });
}

for (const name of ['BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-requirement.csv', 'BLD-thermometer.csv', 'BLD-area_link.csv', 'BLD-breeding_rule.csv']) {
  test('a list with only its heading row reads as empty and the page opens: ' + name, async ({ page, guard }) => {
    world(guard);
    const f = guard.world.files.find((x) => x.name === name);
    f.content = f.content.split('\n')[0] + '\n'; f.size = String(f.content.length);
    await go(page);
    await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  });
}
