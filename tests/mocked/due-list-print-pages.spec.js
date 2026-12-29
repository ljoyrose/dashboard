const { test, expect } = require('../support/test');
const J = require('../../cdhub/staff/print/due-list.js');

function list(n) {
  const rows = [];
  for (let i = 1; i <= n; i++) rows.push({ kind: 'dog', id: 'd' + i, name: 'Dog ' + i, room: 'Room ' + (i % 9 + 1), state: 'Late by ' + i + ' days', late: true, never: false, next_due: '2026-11-01', days_late: i });
  return { span: 'week', from: '2026-12-02', to: '2026-12-08', groups: [{ key: 'weight_condition', label: 'Weight and condition', every_days: 30, unit: 'days', column: { key: 'kg', label: 'kg' }, rows }], coming: [], late: n, due: 0 };
}
async function pages(page, n) {
  const html = J.dueListHtml({ title: 'Due list', span: 'This week', printed: '2 Dec 2026' }, list(n));
  await page.setContent('<!doctype html><html><head><style>:root{--ink:#111;--line:#999;--card:#eee;--paper:#fff}' + J.DUE_LIST_CSS + '</style></head><body class="dl-printing"><div id="dlReport">' + html + '</div></body></html>');
  await page.emulateMedia({ media: 'print' });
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
