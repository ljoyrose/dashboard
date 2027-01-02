// Daily records calendars on Compliance (the owner 17 Nov 2026: "make a calendar view which will help the user, simple to use
// and log all done so staff or user say done then it shows as green"). Invented rows only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { londonDay, londonToday } = require('../support/london-day');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-jcal-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';
const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
// n calendar days before today in the UK. Not "now minus n x 24 h": late in the evening (23:00-00:00 UTC) a time in
// summer time is 1 h ahead, so that moved one day forward and two values of n gave the same date (29 Nov 2026, live
// check 839: two duplicate import rows were refused, 598 of 601 instead of 600).
const ukDaysAgo = (n) => { const d = new Date(london(new Date()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

test('Compliance opens with a calendar per daily job; yesterday done is green; Done today saves one whole-site record and turns today green @live', async ({ page, guard }) => {
  const today = london(new Date()), yest = london(new Date(Date.now() - 86400000));
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'j2,t,whole_site_clean,Pretend site cleaned,none,true,2020-01-01,,1,,daily_clean,Cleaning,one_line'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [
    `l1,t,j1,,,,,ok,,,${yest}T09:00:00Z,Pretend Staff,,,site_tap`
  ]));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const cal = page.locator('#jobCals');
  await expect(cal).toBeVisible();
  await expect(cal.locator('.jcal')).toHaveCount(2);
  const bowls = cal.locator('[data-jcal="food_bowls"]');
  if (yest.slice(0, 7) === today.slice(0, 7)) await expect(bowls.locator(`[data-day="${yest}"]`)).toHaveClass(/\bdone\b/);
  await expect(bowls.locator(`[data-day="${today}"]`)).toHaveClass(/\bdue\b/);
  await expect(cal.locator('[data-jcal="whole_site_clean"] .jd.missed')).toHaveCount(0);   // never recorded: not tracked, not "missed"

  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'chk-1', ids: ['chk-1'], at: new Date().toISOString(), who: 'Pretend Owner' } }; }; });
  await bowls.locator('[data-jcal-done="food_bowls"]').click();
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="food_bowls"] [data-jcal-done]')).toHaveCount(0);
  await expect(page.locator('[data-jcal="food_bowls"]')).toContainText('Done today');
  const sent = await page.evaluate(() => window.__sent);
  expect(sent).toEqual([{ table: 'check_log', action: 'add_site', fields: { check_type_id: 'j1', outcome: 'ok', how_recorded: 'site_tap', happened_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) } }]);   // never blank (8 Dec 2026)
});

// the owner 17 Nov 2026: "Board is hard to find" and "I need to print areas and dogs": one tap each from Main.
test('a job done n times a day is part done after one entry, including a past day, and Done today sends the next part @regression', async ({ page, guard }) => {
  const today = london(new Date()), yest = london(new Date(Date.now() - 86400000));
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'j2,t,water_bowls,Water bowls,none,true,2020-01-01,,1,,,Cleaning,one_line'
  ]));
  addTable(guard.world, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
    'r1,t,job.times_per_day.food_bowls,2,2020-01-01,test,,,',
    'r2,t,job.times_per_day.water_bowls,3,2020-01-01,test,,,'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [
    `l1,t,j1,,,,,ok,,,${yest}T09:00:00Z,A1,,,site_tap`,
    `l2,t,j2,,,,,ok,,,${yest}T09:00:00Z,A1,,,site_tap`
  ]));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const cal = page.locator('#jobCals');
  const bowls = cal.locator('[data-jcal="food_bowls"]');
  const water = cal.locator('[data-jcal="water_bowls"]');
  if (yest.slice(0, 7) !== today.slice(0, 7)) await cal.locator('[data-jcal-month]').first().click();
  await expect(bowls.locator(`[data-day="${yest}"]`)).toHaveClass(/\bpart\b/);
  await expect(water.locator(`[data-day="${yest}"]`)).toHaveClass(/\bpart\b/);
  await expect(bowls.locator(`[data-day="${yest}"]`)).toHaveAttribute('aria-label', /part done \(1 of 2/);
  await expect(water.locator(`[data-day="${yest}"]`)).toHaveAttribute('aria-label', /part done \(1 of 3/);
  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'chk-1', ids: ['chk-1'], at: new Date().toISOString(), who: 'A1' } }; }; });
  // on the 1st, yesterday is last month: Done today is on this month's calendar only (1 Dec 2026, the test failed every 1st)
  if (yest.slice(0, 7) !== today.slice(0, 7)) await cal.getByRole('button', { name: 'Next month' }).first().click();
  await bowls.locator('[data-jcal-done="food_bowls"]').click();
  await expect(bowls.locator(`[data-day="${today}"]`)).toHaveClass(/\bpart\b/);
  await page.evaluate(() => { window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'chk-2', ids: ['chk-2'], at: new Date().toISOString(), who: 'A1' } }; }; });
  await bowls.locator('[data-jcal-done="food_bowls"]').click();
  await expect(bowls.locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(bowls.locator(`[data-day="${today}"]`)).not.toHaveAttribute('aria-label', /part done/);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent).toHaveLength(2);
  expect(sent.map((b) => b.fields.time_given)).toEqual(['part:1', 'part:2']);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'j1', outcome: 'ok' } });
});

test('Main has The Board and Print cards', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await expect(page.locator('[data-open-board]')).toHaveAttribute('href', './staff/');
  await expect(page.locator('[data-open-print]')).toHaveAttribute('href', './staff/print/');
});

// the owner 22 Nov 2026: "can it also have the photos as then we would click and show image as we will for diary entries".
test('tapping a day on a calendar opens who and when, and its diary photo; tapping again closes it', async ({ page, guard }) => {
  const yest = london(new Date(Date.now() - 86400000));
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [`l1,t,j1,,,,,ok,,From the diary,${yest}T09:00:00Z,Pretend Staff,,,paper`]));
  addTable(guard.world, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on,created_at,updated_at',
    ['f1,t,upload,1FAKEDIARYPAGEIDFORTESTS000000aa,,image/jpeg,diary-page.jpg,1,,,,o,,,']));
  addTable(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,set_by,set_at',
    [`k1,t,check_log,l1,evidence,files,f1,${yest},,o,`]));
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.route(/\/drive\/v3\/files\/1FAKEDIARYPAGEIDFORTESTS000000aa\?alt=media/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  if (yest.slice(0, 7) !== london(new Date()).slice(0, 7)) await page.locator('#jobCals [data-jcal-month]').first().click();
  const day = page.locator(`[data-jcal="food_bowls"] [data-jcal-day="${yest}"]`);
  await expect(day).toHaveClass(/\bph\b/);
  await day.click();
  const detail = page.locator(`[data-jcal="food_bowls"] [data-jcal-detail="${yest}"]`);
  await expect(detail).toContainText('Pretend Staff');
  await expect(detail).toContainText('From the diary');
  await expect(detail.locator('[data-jcal-photo]')).toHaveAttribute('href', 'https://drive.google.com/file/d/1FAKEDIARYPAGEIDFORTESTS000000aa/view');
  await expect(detail.locator('[data-jcal-photo] img')).toHaveAttribute('alt', 'evidence: diary-page.jpg');
  await expect(detail.locator('[data-jcal-photo] img')).toHaveAttribute('src', /^blob:/);   // read with the sign-in, never a public Google address
  await page.locator(`[data-jcal="food_bowls"] [data-jcal-day="${yest}"]`).click();
  await expect(page.locator('[data-jcal-detail]')).toHaveCount(0);
});

// the owner 22 Nov 2026 ("A"): import past daily records. The file is checked and shown first; one press saves the ready rows.
test('Import: a chosen file is checked row by row; Import saves only the ready rows, marked import, and the days turn green', async ({ page, guard }) => {
  const today = london(new Date()), d1 = london(new Date(Date.now() - 2 * 86400000)), d2 = london(new Date(Date.now() - 3 * 86400000));
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="jobs"]').click();   // the Jobs tab
  await page.locator('[data-jcal-import]').click();
  await expect(page.locator('[data-jcal-template]')).toHaveAttribute('href', /^data:text\/csv/);
  const file = `date,job,outcome,note\n${d1},Pretend bowls washed,done,\n${d2},food_bowls,,from paper\n${d2},Nothing here,done,\n2999-01-01,food_bowls,done,\n`;
  await page.locator('[data-jcal-file]').setInputFiles({ name: 'records.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.locator('[data-jcal-imp-count]')).toContainText('2 of 4 rows ready');
  await expect(page.locator('.jcal-imp-t tr[data-ok="0"]')).toHaveCount(2);
  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'imp-' + window.__sent.length, ids: ['imp-' + window.__sent.length], at: new Date().toISOString(), who: 'Pretend Owner' } }; }; });
  await page.locator('[data-jcal-import-go]').click();
  await expect(page.locator('[data-jcal-imp-done]')).toHaveText('Imported 2 of 2.');
  const sent = await page.evaluate(() => window.__sent);
  expect(sent.map((b) => b.fields)).toEqual([
    { check_type_id: 'j1', outcome: 'ok', how_recorded: 'import', happened_at: d1 + 'T12:00:00Z' },
    { check_type_id: 'j1', outcome: 'ok', how_recorded: 'import', happened_at: d2 + 'T12:00:00Z', note: 'from paper' }
  ]);
  if (d2.slice(0, 7) === today.slice(0, 7)) await expect(page.locator(`[data-jcal="food_bowls"] [data-day="${d2}"]`)).toHaveClass(/\bdone\b/);
});

// the owner 22 Nov 2026: "add a cancel function to the import". Cancel clears the checked file (nothing saved); during an
// import it reads Stop, and rows not yet sent are not sent.
test('Import: Cancel clears the file with nothing saved; Stop during an import leaves the unsent rows unsent', async ({ page, guard }) => {
  const day = ukDaysAgo;
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="jobs"]').click();   // the Jobs tab
  await page.locator('[data-jcal-import]').click();
  const file = `Csv,,,\ndate,job,outcome,note\n${day(2)},food_bowls,done,\n${day(3)},food_bowls,done,\n${day(4)},food_bowls,done,\n`;
  await page.locator('[data-jcal-file]').setInputFiles({ name: 'records.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.locator('[data-jcal-imp-count]')).toContainText('3 of 3 rows ready');   // the title line is not a row
  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'x' } }; }; });
  await page.locator('[data-jcal-import-cancel]').click();
  await expect(page.locator('[data-jcal-cancelled]')).toContainText('Nothing was saved');
  await expect(page.locator('[data-jcal-import-go]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
  // choose the file again; this time Import, then Stop after the first row
  await page.locator('[data-jcal-file]').setInputFiles({ name: 'records.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.locator('[data-jcal-imp-count]')).toContainText('3 of 3 rows ready');
  await page.evaluate(() => { window.__sent = []; let n = 0; window.sinkSend = (b) => { window.__sent.push(b); n++; return new Promise((r) => { window.__release = () => r({ ok: true, result: { status: 'saved', id: 's' + n } }); }); }; });
  await page.locator('[data-jcal-import-go]').click();
  await expect(page.locator('[data-jcal-import-cancel]')).toHaveText('Stop');
  await page.locator('[data-jcal-import-cancel]').click();
  await page.evaluate(() => window.__release());
  await expect(page.locator('[data-jcal-imp-done]')).toHaveText('Imported 1 of 3. Stopped: the other 2 were not sent.');
  expect(await page.evaluate(() => window.__sent.length)).toBe(1);
});
// the owner 23 Nov 2026 (phone screenshot: "Make it clearer between part done (orange) and missed (red)". Missed is a red
// frame with a small cross, part done an orange frame on a light orange fill; the key shows all three the same way.
test('daily records: done, part done and missed look different (not by colour alone), the key matches, and the cross reads in light and dark @regression', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  const ago3 = london(new Date(Date.now() - 3 * 86400000));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [`l1,t,j1,,,,,ok,,,${ago3}T09:00:00Z,Pretend Staff,,,site_tap`]));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const key = page.locator('#jobCals .jcal-key');
  await expect(key.locator('[data-jcal-legend]')).toHaveCount(3);
  await expect(key).toContainText('done');
  await expect(key).toContainText('part done');
  await expect(key).toContainText('missed');
  const lum = (rgb) => { const c = rgb.match(/\d+/g).slice(0, 3).map((v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    const look = await key.evaluate((k) => {
      const s = (n) => getComputedStyle(k.querySelector('[data-jcal-legend="' + n + '"]'));
      const a = getComputedStyle(k.querySelector('[data-jcal-legend="missed"]'), '::after');
      const card = getComputedStyle(k.closest('.card') || document.body).backgroundColor;
      return { part: { frame: s('part').boxShadow, fill: s('part').backgroundColor }, missed: { frame: s('missed').boxShadow, fill: s('missed').backgroundColor, mark: a.content, markColour: a.color }, done: s('done').backgroundColor, card: card };
    });
    expect(look.missed.mark).toBe('"✕"');                          // missed has its own mark, so it never relies on colour
    expect(look.part.frame).not.toBe(look.missed.frame);           // different frame colours
    expect(look.part.fill).not.toBe(look.missed.fill);             // part done has a fill, missed has none
    expect(look.done).not.toBe(look.part.fill);
    const [l1, l2] = [lum(look.missed.markColour), lum(look.card)].sort((x, y) => y - x);
    expect((l1 + 0.05) / (l2 + 0.05), scheme + ' cross contrast').toBeGreaterThanOrEqual(4.5);
  }
  // a real missed day in the month carries the class (and so the cross). The missed days come after the sample day, so yesterday
  // is one: only on the 1st is it in the month before (going by the sample day's month failed on the 1st to 3rd of a month)
  if (londonDay(-1).slice(0, 7) !== londonToday().slice(0, 7)) await page.locator('#jobCals').getByRole('button', { name: 'Previous month' }).first().click();
  await expect(page.locator('#jobCals [data-jcal="food_bowls"] .jd.missed').first()).toBeVisible();
  // done days are green, not the grey button fill (the owner: the ticks were grey); the done sample day may be a month further back
  if (ago3.slice(0, 7) !== londonDay(-1).slice(0, 7)) await page.locator('#jobCals').getByRole('button', { name: 'Previous month' }).first().click();
  const doneBg = await page.locator('#jobCals button.jd.done').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(doneBg.replace(/\s/g, '')).toMatch(/28,106,39/);
});

test('copied water bowls ticks show on the calendar and new saves use the original @regression', async ({ page, guard }) => {
  const today = london(new Date()), yest = london(new Date(Date.now() - 86400000));
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'cty-water_bowls-1,t,water_bowls,Water bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'cty-water_bowls-2,t,water_bowls_2,Water bowls washed,none,true,2026-11-22,,1,,,Cleaning,one_line',
    'cty-bedding-1,t,bedding,Bedding,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'cty-toys-1,t,toys,Toys,none,true,2020-01-01,,1,,,Cleaning,one_line'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [
    `l2,t,cty-water_bowls-2,,,,,ok,,,${yest}T09:00:00Z,Pretend Staff,,,site_tap`
  ]));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const cal = page.locator('#jobCals');
  await expect(cal.locator('[data-jcal="bedding"]')).toBeVisible();
  await expect(cal.locator('[data-jcal="toys"]')).toBeVisible();
  await expect(cal.locator('[data-yp="cal"]')).toBeVisible();
  const bowls = cal.locator('[data-jcal="water_bowls"]');
  await expect(bowls).toBeVisible();
  if (yest.slice(0, 7) !== today.slice(0, 7)) await cal.locator('[data-jcal-month]').first().click();
  await expect(bowls.locator(`[data-day="${yest}"]`)).toHaveClass(/\bdone\b/);
  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b); return { ok: true, result: { status: 'saved', id: 'chk-wb', ids: ['chk-wb'], at: new Date().toISOString(), who: 'Pretend Owner' } }; }; });
  if (yest.slice(0, 7) !== today.slice(0, 7)) await cal.getByRole('button', { name: 'Next month' }).first().click();   // back to this month
  await bowls.locator('[data-jcal-done="water_bowls"]').click();
  const sent = await page.evaluate(() => window.__sent);
  expect(sent[0].fields.check_type_id).toBe('cty-water_bowls-1');
});

test('September before the daily run is not tracked, and a vet dot is only on Health @regression', () => {
  const assert = require('node:assert/strict');
  const C = require('../../cdhub/job-calendar.js');
  const testTypes = [
    { id: 'cty-hc', type_key: 'health_check_all', label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' },
    { id: 'cty-fb', type_key: 'food_bowls', label: 'Food bowls washed', target: 'none', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play: all dogs', target: 'none', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' }
  ];
  const dogs = [{ id: 'd1', area_id: 'a1' }, { id: 'd2', area_id: 'a2' }, { id: 'd3', area_id: 'iso' }];
  const log = (id, type, day, dog) => ({ id, check_type_id: type, outcome: 'ok', taken_at: day + 'T10:00:00Z', subject_id: dog || '', taken_by: 'Pretend' });
  const v = {
    today: '2026-11-25', types: testTypes, dogs, esc: (s) => String(s), dmy: (s) => s, dogNames: { d1: 'Pretend Dog' },
    logs: [log('h1', 'cty-hc', '2026-06-02', 'd1'), log('h2', 'cty-hc', '2026-06-02', 'd2'), log('h3', 'cty-hc', '2026-10-01', 'd1'), log('h4', 'cty-hc', '2026-10-01', 'd2'), log('f1', 'cty-fb', '2026-10-01', '')],
    rules: [
      { rule_key: 'compliance.calendar.health_check_all', value: '1', effective_from: '2026-01-01' },
      { rule_key: 'compliance.calendar.food_bowls', value: '2', effective_from: '2026-01-01' },
      { rule_key: 'compliance.calendar.exercise_all', value: '3', effective_from: '2026-01-01' }
    ],
    vetVisits: [{ subject_id: 'd1', performed_on: '2026-09-03', status: 'done', reason: 'check' }]
  };
  const st = (key, iso) => C.month(v, key, iso.slice(0, 7)).cells.find((c) => c.iso === iso).state;
  assert.equal(st('health_check_all', '2026-09-04'), 'before');
  assert.equal(st('food_bowls', '2026-09-04'), 'before');
  const html = C.html(v, '2026-09', false);
  assert.match(html.slice(html.indexOf('data-jcal="health_check_all"'), html.indexOf('data-jcal="food_bowls"')), /class="jd before vet"/);
  assert.doesNotMatch(html.slice(html.indexOf('data-jcal="exercise_all"')), /class="jd [^"]*vet/);
});

test('exercise counts the adult dogs only and hides a backfill note @regression', () => {
  const assert = require('node:assert/strict');
  const C = require('../../cdhub/job-calendar.js');
  const ex = { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play: all dogs', target: 'none', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01' };
  const dogs = [
    { id: 'd1', area_id: 'a1', name: 'Dog A', kind: 'Breeding Female', dob: '2020-01-01' },
    { id: 'p1', area_id: 'a1', name: 'Dog C x Dog D 2026 - Black male 1', kind: 'Pup', dob: '2026-06-01', birthLitter: 'lit-1' }
  ];
  const v = {
    today: '2026-11-25', types: [ex], dogs, esc: (s) => String(s), dmy: (s) => s,
    logs: [{ id: 'e1', check_type_id: 'cty-ex', subject_id: 'd1', outcome: 'ok', happened_at: '2026-11-08T12:00:00Z', note: 'backfill 25 Nov', taken_by: 'Owner A' }],
    rules: [{ rule_key: 'compliance.calendar.exercise_all', value: '1', effective_from: '2026-01-01' }],
    calOpen: { key: 'exercise_all', iso: '2026-11-08' }
  };
  const day = C.month(v, 'exercise_all', '2026-11').cells.find((c) => c.iso === '2026-11-08');
  assert.equal(day.state, 'done');
  assert.equal(day.need, 1);
  const html = C.html(v, '2026-11', false);
  assert.match(html, /class="jd done"/);
  assert.doesNotMatch(html, /backfill/i);
});

// After Done today a photo is offered (the same helper as the staff page). Skip is fine.
test('Done today on Compliance offers a photo; a chosen one is kept and linked to the record as evidence', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="jobs"]').click();   // the Jobs tab
  await page.evaluate(() => { window.__sent = []; window.sinkSend = async (b) => { window.__sent.push(b);
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'chk-1';
    return { ok: true, result: { status: 'saved', id, ids: b.action === 'add_site' ? ['chk-1'] : undefined, at: new Date().toISOString(), who: 'Pretend Owner' } }; }; });
  await page.locator('[data-jcal-done="food_bowls"]').click();
  const card = page.locator('[data-jcal="food_bowls"]');
  await expect(card.locator('[data-ev-photo]')).toContainText('Add photo');
  await card.locator('[data-ev-photo] input[type=file]').setInputFiles({ name: 'bowls.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await expect(card.getByText('✓ Photo kept with the record.')).toBeVisible();
  const sent = await page.evaluate(() => window.__sent);
  expect(sent.map((b) => b.action)).toEqual(['add_site', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'check_log', from_id: 'chk-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
});

// the owner 29 Nov 2026: importing more than a month of daily records crashed the hub (the preview drew every row; a
// per-dog job adds one row per dog, so the list grew past what the hub can open). The preview is bounded and says how many
// rows the import adds before anything is saved.
test('Import: a large daily records file shows a short preview and says how many rows it adds (one per dog for a per-dog job) @regression @live', async ({ page, guard }) => {
  test.setTimeout(120000);
  const day = ukDaysAgo;
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,per_dog'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="jobs"]').click();   // the Jobs tab
  await page.locator('[data-jcal-import]').click();
  const lines = ['date,job,outcome,note'];
  for (let n = 2; n < 302; n++) { lines.push(`${day(n)},food_bowls,done,`); lines.push(`${day(n)},bedding,done,`); }
  lines.push(`${day(2)},Nothing here,done,`);   // one row with a problem, past the first 50
  await page.locator('[data-jcal-file]').setInputFiles({ name: 'records.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n') + '\n') });
  await expect(page.locator('[data-jcal-imp-count]')).toContainText('600 of 601 rows ready', { timeout: 60000 });
  // bounded: the first 50 rows and the problem row, never all 601
  await expect(page.locator('.jcal-imp-t tbody tr')).toHaveCount(51);
  await expect(page.locator('.jcal-imp-t tbody tr[data-ok="0"]')).toContainText('job not found');
  await expect(page.locator('[data-jcal-imp-more]')).toHaveText('550 more rows checked and not shown.');
  // the size line counts the rows written: 300 one-line rows plus one row per dog for each per-dog day
  const expected = await page.evaluate(() => { const v = jobsV(); return JCAL.rows.filter((x) => x.ok).reduce((n, x) => n + BLDJobCal.rowsAdded(v, x), 0); });
  expect(expected).toBeGreaterThan(600);
  const one = await page.evaluate(() => spW('common_name', 'animal').toLowerCase());   // the species word (cross-species, 6 Dec 2026)
  await expect(page.locator('[data-jcal-imp-size]')).toHaveText('Importing adds ' + expected + ' rows to the daily records (a job recorded per ' + one + ' adds one row for each).');
  await expect(page.locator('[data-jcal-imp-size]')).toHaveClass(/warn/);
});

// 1 Dec 2026: the owner ran Import on a large file of past days (about 20-70 s a day on the live script) and said "Nothing is
// saving": her taps for today waited behind the imported days. The Import now has its own lane, which sends only while no
// save for today is waiting or sending.
test('Import never holds today up: a tap goes while an imported day is still saving, and the next imported day waits for it @regression @live', async ({ page, guard }) => {
  const day = ukDaysAgo;
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="jobs"]').click();   // the Jobs tab
  await page.locator('[data-jcal-import]').click();
  const file = `Csv,,,\ndate,job,outcome,note\n${day(2)},food_bowls,done,\n${day(3)},food_bowls,done,\n`;
  await page.locator('[data-jcal-file]').setInputFiles({ name: 'records.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(page.locator('[data-jcal-imp-count]')).toContainText('2 of 2 rows ready');
  await page.evaluate(() => {
    window.__sent = []; window.__hold = {};
    window.sinkGate = async () => ({ ok: true, url: 'https://script.google.com/macros/s/PRETENDSCRIPT/exec', code: 'pretend-staff-1' });
    // the pretend script answers only when the test says so
    window.sinkFetchNow = (b) => { window.__sent.push(b.action); return new Promise((r) => { (window.__hold[b.action] = window.__hold[b.action] || []).push(() => r({ ok: true, result: { status: 'saved', id: 'x' + window.__sent.length } })); }); };
  });
  await page.locator('[data-jcal-import-go]').click();
  await expect.poll(() => page.evaluate(() => window.__sent)).toEqual(['add_site']);
  // a tap for today while the first imported day is still saving: it is sent at once, not after the import
  await page.evaluate(() => { window.__tap = sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } }); });
  await expect.poll(() => page.evaluate(() => window.__sent)).toEqual(['add_site', 'add']);
  // the first imported day answers; the second waits while the tap is still saving
  await page.evaluate(() => window.__hold.add_site.shift()());
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__sent)).toEqual(['add_site', 'add']);
  await page.evaluate(() => window.__hold.add.shift()());
  await expect.poll(() => page.evaluate(() => window.__sent)).toEqual(['add_site', 'add', 'add_site']);
  await page.evaluate(() => window.__hold.add_site.shift()());
  await expect(page.locator('[data-jcal-imp-done]')).toHaveText('Imported 2 of 2.');
  expect((await page.evaluate(() => window.__tap)).ok).toBe(true);
});

test('Done today: an already-in-the-records answer ticks today like a save, not a failure @regression', async ({ page, guard }) => {
  const today = london(new Date());
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const bowls = page.locator('#jobCals [data-jcal="food_bowls"]');
  await expect(bowls.locator(`[data-day="${today}"]`)).toHaveClass(/\bdue\b/);
  await page.evaluate(() => { window.sinkSend = async () => ({ ok: false, code: 'DUPLICATE', message: 'Already in the records.' }); });
  await bowls.locator('[data-jcal-done="food_bowls"]').click();
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="food_bowls"] [data-jcal-done]')).toHaveCount(0);
});
