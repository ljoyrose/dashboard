const { test, expect } = require('../support/test');
const J = require('../../cdhub/staff/print/due-list.js');

function group(k, n) {
  const rows = [];
  for (let i = 1; i <= n; i++) rows.push({ kind: 'dog', id: 'd' + k + '-' + i, name: 'Dog ' + k + '-' + i, room: 'Room ' + (i % 9 + 1), state: 'Late by ' + i + ' days', late: true, never: false, next_due: '2026-11-01', days_late: i });
  return { key: 'job_' + k, label: 'Job ' + k, every_days: 30, unit: 'days', column: { key: 'kg', label: 'kg' }, rows };
}
function list(...sizes) {
  const groups = sizes.map((n, k) => group(k + 1, n));
  return { span: 'week', from: '2026-12-02', to: '2026-12-08', groups, coming: [], late: sizes.reduce((a, b) => a + b, 0), due: 0 };
}
async function show(page, ...sizes) {
  const html = J.dueListHtml({ title: 'Due list', span: 'This week', printed: 'Day one, 09:15' }, list(...sizes));
  await page.setContent('<!doctype html><html><head><style>:root{--ink:#111;--line:#999;--card:#eee;--paper:#fff}' + J.DUE_LIST_CSS + '</style></head><body class="dl-printing"><div id="dlReport">' + html + '</div></body></html>');
  await page.emulateMedia({ media: 'print' });
}
async function pages(page, ...sizes) {
  await show(page, ...sizes);
  const buf = await page.pdf({ preferCSSPageSize: true });
  return (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
}

test('due list print: a job with more rows than one sheet starts on the first page, not after a blank one', async ({ page }) => {
  expect(await pages(page, 10)).toBe(1);
  expect(await pages(page, 30)).toBe(2);
});

test('due list print: page numbers come from the page margin, where Chrome counts pages', () => {
  expect(J.DUE_LIST_CSS).toMatch(/@page\{[^}]*@bottom-right\{content:"Page " counter\(page\) " of " counter\(pages\)/);
  expect(J.DUE_LIST_CSS).not.toMatch(/\.dl-pages:after/);
});

for (const sizes of [[3, 28, 9, 50], [12, 25, 40], [1, 1, 1, 30, 30]]) {
  test('due list print: jobs of ' + sizes.join('+') + ' rows have nothing fixed or laid over a row, and every row prints', async ({ page }) => {
    await show(page, ...sizes);
    const laid = await page.evaluate(() => Array.from(document.querySelectorAll('#dlReport *')).filter((el) => getComputedStyle(el).position !== 'static').length);
    expect(laid).toBe(0);
    expect(await page.locator('#dlReport footer').count()).toBe(0);
    expect(await page.locator('#dlReport tbody tr').count()).toBe(sizes.reduce((a, b) => a + b, 0));
    await expect(page.locator('#dlReport .dl-meta')).toContainText('Printed Day one, 09:15');
  });
}

const { test: hubTest, expect: hubExpect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const shape = async (page) => {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const m = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  return Number(m[1]) > Number(m[2]) ? 'landscape' : 'portrait';
};
const dueList = async (page) => {
  await page.evaluate(() => go('compliance/compJobs'));
  await page.locator('#dlSpan').selectOption('week');
  await page.locator('#dlPrint').click();
  await hubExpect(page.locator('body')).toHaveClass(/dl-printing/);
};
const checksRegister = async (page) => {
  await page.evaluate(() => go('compliance/compChecksReg'));
  await page.waitForFunction(() => !!window.BLDChecksRegister);
  await page.locator('#ckrPrint').click();
  await hubExpect(page.locator('body')).toHaveClass(/ckr-printing/);
};
const done = (page) => page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

hubTest('due list then checks register, and the other way round: each prints in its own page shape', async ({ page, guard }) => {
  put(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-wt,t,weight_condition,Weight and condition,dog,2020-01-01,true,30']));
  await page.addInitScript(() => { window.print = () => {}; });
  await HUBS.cdhub.open(page, guard);
  await checksRegister(page);
  expect(await shape(page)).toBe('landscape');
  await done(page);
  await dueList(page);
  expect(await shape(page)).toBe('portrait');
  await done(page);
  await hubExpect(page.locator('#dlCss')).toHaveCount(0);
  await checksRegister(page);
  expect(await shape(page)).toBe('landscape');
  await hubExpect(page.locator('#ckrReport')).not.toContainText('Page 1 of');
  await done(page);
  await dueList(page);
  expect(await shape(page)).toBe('portrait');
});
