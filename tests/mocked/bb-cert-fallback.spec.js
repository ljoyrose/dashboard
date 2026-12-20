// FIT TO BREED CERTIFICATES (4 Dec 2026): the vet certificates are kept with the dogs' Fit to Breed check records, while the
// grades land as new fit_to_breed rows. A result with no certificate of its own shows the latest certificate kept with the same
// dog's Fit to Breed record dated on or before it ("Certificate 13 Aug 2026"); never one dated later, never another dog's.
// Each result line with a certificate has View beside Open. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const CRIT = 'c-handle,s-test,b-health,handle,Handling,BLD-fit_to_breed,subject_id,,handling_finding,assessed_on,latest,,,unknown,,invented';
const POINTS = ['ph1,c-handle,is:tolerant,15,,', 'ph3,c-handle,any,0,,'];
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    let text = fs.readFileSync(path.join(BB, f), 'utf8');
    if (f === 'BLD-score_criterion.csv') text = text.trimEnd() + '\n' + CRIT + '\n';
    if (f === 'BLD-score_point.csv') text = text.trimEnd() + '\n' + POINTS.join('\n') + '\n';
    d.file('bb-' + i, f, text, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });
test.use({ viewport: { width: 390, height: 844 } });

const DOG = 'sub-test-dog-2', OTHER = 'sub-test-dog-1';
async function open(page) {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.waitForFunction(() => typeof bbCertFiles === 'function' && typeof T !== 'undefined');
}
/* a certificate kept with a Fit to Breed check (check_log) of one dog on one day */
function certRows(page, rows) {
  return page.evaluate((rs) => {
    T['BLD-check_log.csv'] = (T['BLD-check_log.csv'] || []).concat(rs.map((r) => ({ id: r.clg, check_type_id: 'cty-fit_to_breed-1', subject_id: r.dog, outcome: 'ok', happened_at: r.on + 'T10:00:00Z' })));
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat(rs.map((r) => ({ id: 'fil-' + r.clg, kind: 'upload', drive_file_id: 'DRIVEcert' + r.clg.replace(/\W/g, ''), name: 'certificate.pdf', taken_on: r.on })));
    T['BLD-links.csv'] = (T['BLD-links.csv'] || []).concat(rs.map((r) => ({ id: 'lnk-' + r.clg, from_table: 'check_log', from_id: r.clg, role: 'certificate', to_table: 'files', to_id: 'fil-' + r.clg, from_date: r.on, to_date: '' })));
  }, rows);
}
const lookup = (page, date) => page.evaluate(([d, dt]) => bbCertFiles('fit_to_breed', 'ftb-new', { subject: d, date: dt }), [DOG, date]);

test('a Fit to Breed result with no certificate of its own shows the same dog certificate dated the same day or earlier, never a later one or one from another dog @regression', async ({ page }) => {
  await open(page);
  expect(await lookup(page, '2026-08-13')).toEqual([]);   // none kept anywhere
  await certRows(page, [{ clg: 'clg-a', dog: DOG, on: '2026-08-13' }, { clg: 'clg-b', dog: DOG, on: '2026-05-01' }, { clg: 'clg-c', dog: DOG, on: '2026-10-01' }, { clg: 'clg-d', dog: OTHER, on: '2026-08-12' }]);
  const same = await lookup(page, '2026-08-13');   // same day: that one
  expect(same).toHaveLength(1);
  expect(same[0]).toMatchObject({ on: '2026-08-13', other: true, url: expect.stringContaining('DRIVEcertclga') });
  const earlier = await lookup(page, '2026-09-30');   // a later grade: the latest certificate on or before it, not the October one
  expect(earlier[0].on).toBe('2026-08-13');
  const before = await lookup(page, '2026-06-01');
  expect(before[0].on).toBe('2026-05-01');
  expect(await lookup(page, '2026-04-30')).toEqual([]);   // every certificate is later: none
  const other = await page.evaluate((d) => bbCertFiles('fit_to_breed', 'ftb-new', { subject: d, date: '2026-08-12' }), OTHER);
  expect(other.map((f) => f.url)).toEqual([expect.stringContaining('DRIVEcertclgd')]);   // the other dog only sees its own
  expect((await lookup(page, '2026-08-12')).map((f) => f.on)).toEqual(['2026-05-01']);   // never the other dog's 12 Aug one
});

test('each result line with a certificate has View beside Open, and Open shows Certificate with its date @regression', async ({ page }) => {
  await open(page);
  await certRows(page, [{ clg: 'clg-a', dog: DOG, on: '2026-08-13' }]);
  await page.evaluate((d) => {
    T['BLD-fit_to_breed.csv'] = (T['BLD-fit_to_breed.csv'] || []).concat([{ id: 'ftb-new', subject_id: d, handling_finding: 'tolerant', assessed_on: '2026-08-13' }]);
    history.replaceState(null, '', '#/breed/score.' + d); go('breed/score.' + d, false);
  }, DOG);
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
  const band = page.locator('details.bb-band', { hasText: 'Handling' });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: 'Handling' });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();
  const view = line.locator('a[data-bb-cert-view]');
  await expect(view).toHaveAttribute('href', /DRIVEcertclga/);
  await expect(view).toHaveAttribute('target', '_blank');
  await line.getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('[data-bb-cert] [data-bb-cert-other]')).toHaveText(/^Certificate 13 Aug 2026 View$/);
});

// IN-PAGE VIEWER (20 Dec 2026): View on a certificate opens the file over the page, read with the signed-in token, so a phone does not
// leave the hub for Drive. No new tab; the link stays as the fallback if the file cannot be read.
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
async function toCertLine(page, before) {
  await open(page);
  if (before) await before();
  await certRows(page, [{ clg: 'clg-a', dog: DOG, on: '2026-08-13' }]);
  await page.evaluate((d) => {
    T['BLD-fit_to_breed.csv'] = (T['BLD-fit_to_breed.csv'] || []).concat([{ id: 'ftb-new', subject_id: d, handling_finding: 'tolerant', assessed_on: '2026-08-13' }]);
    history.replaceState(null, '', '#/breed/score.' + d); go('breed/score.' + d, false);
  }, DOG);
  const band = page.locator('details.bb-band', { hasText: 'Handling' });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: 'Handling' });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();
  return line.locator('a[data-bb-cert-view]');
}
test('View on a certificate shows the picture over the page, with no new tab @regression', async ({ page, context }) => {
  await page.route('**/files/DRIVEcertclga*', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
  const view = await toCertLine(page);
  await expect(view).toHaveAttribute('data-bb-viewfile', 'DRIVEcertclga');
  const pages = context.pages().length;
  await view.click();
  await expect(page.locator('[data-fv] img[data-fv-img]')).toBeVisible();
  expect(context.pages().length).toBe(pages);
  await page.locator('[data-fv-close]').click();
  await expect(page.locator('[data-fv]')).toHaveCount(0);
});
test('when the viewer cannot read the file (no token, no connection) View opens the Drive address in a new tab, as before @regression', async ({ page }) => {
  const view = await toCertLine(page, () => page.evaluate(() => { window.bbViewFile = () => Promise.reject(new Error('no token')); }));
  await page.evaluate(() => { document.querySelector('a[data-bb-viewfile]').setAttribute('href', 'about:blank#DRIVEcertclga'); });
  const [popup] = await Promise.all([page.waitForEvent('popup'), view.click()]);
  expect(popup.url()).toContain('about:blank');
  await expect(page.locator('[data-fv]')).toHaveCount(0);
});
