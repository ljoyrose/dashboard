// A job log too big for Google Drive's CSV export (the owner 29 Nov 2026: "if I import more than a month, BLD-check_log
// gets bigger and Chrome can't load"). Drive exports a Sheet as CSV only up to 10 MB; past that the hub now reads the
// Sheet in blocks through the Sheets API, and a big log it cannot read at all no longer stops the hub. Invented rows only.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions'.split(',');
function rows(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(['clg-big-' + i, 't', 'cty-pretend-' + (i % 3), 'area-1', 'sub-x1', '', '', 'ok', '2026-0' + (1 + (i % 9)) + '-1' + (i % 9) + 'T12:00:00Z', 'pretend note ' + i, '2026-11-27T11:40:00Z', 'Staff A', '', '', 'tapped', '', '', '', '', '', '', '', '']);
  return out;
}
async function bigLog(page, guard, n, sheetsWork) {
  const w = guard.world, data = rows(n);
  const csv = [H.join(',')].concat(data.map((r) => r.join(','))).join('\n') + '\n';
  let f = w.files.find((x) => x.name === 'BLD-check_log.csv');
  if (f) { f.content = csv; f.mimeType = 'application/vnd.google-apps.spreadsheet'; }
  else { w.file('bld-big-log', 'BLD-check_log.csv', csv, { parents: [IDS.bld], driveId: 'drv-alpha1', mimeType: 'application/vnd.google-apps.spreadsheet' }); f = w.files.find((x) => x.name === 'BLD-check_log.csv'); }
  const calls = { export: 0, sheets: 0 };
  // Drive refuses the CSV export of this Sheet, as it does past 10 MB
  w.failWith = { status: 403, message: 'This file is too large to be exported.', reason: 'exportSizeLimitExceeded' };
  w.failFor = f.id + '/export';
  page.on('request', (r) => { if (r.url().includes(f.id + '/export')) calls.export++; });
  await page.route('https://sheets.googleapis.com/**', (route) => {
    calls.sheets++;
    if (!sheetsWork) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 500, message: 'Pretend failure' } }) });
    const m = /values\/([^?]+)/.exec(route.request().url()), range = decodeURIComponent(m[1]);
    const [, a, b] = /^A(\d+):ZZ(\d+)$/.exec(range).map(Number);
    const all = [H].concat(data);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ range, majorDimension: 'ROWS', values: all.slice(a - 1, b) }) });
  });
  return calls;
}

test('a job log too big for Drive\'s CSV export (50,000 rows) is read in blocks through the Sheets API and the hub opens @regression @live', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(120000);
  allowedConsole.push(/status of 403/);   // Drive's refusal of the export, as on the live site
  const calls = await bigLog(page, guard, 50000, true);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav a, #nav button').first()).toBeVisible({ timeout: 90000 });
  await expect.poll(() => page.evaluate(() => (T['BLD-check_log.csv'] || []).length), { timeout: 60000 }).toBe(50000);
  expect(await page.evaluate(() => T['BLD-check_log.csv'][49999].id)).toBe('clg-big-49999');
  expect(calls.export).toBeGreaterThan(0);
  expect(calls.sheets).toBe(1 + 5 + 1);   // the heading row, five full blocks of 10,000, one empty block
  await expect(page.locator('[data-soft-read]')).toHaveCount(0);
});

test('job records that cannot be read at all do not stop the hub: it opens and says so plainly @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 403/, /status of 500/);
  await bigLog(page, guard, 10, false);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav a, #nav button').first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator('[data-soft-read]').first()).toContainText('Could not read just now: the job records');
});
