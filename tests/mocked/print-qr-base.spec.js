// Staff card QRs use qr.base_url when set, otherwise the settings default. Invented rows only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };

async function open(page, rules) {
  const tables = {
    area: [{ id: 'ar-a', code: 'Room A' }], requirement: [], subject_status: [], litter: [],
    thermometer: [{ id: 'th1', name: 'Unit A', area_id: 'ar-a' }],
    subject: [{ id: 'd1', name: 'Pretend One', sex: 'Female' }],
    occupancy: [{ subject_id: 'd1', area_id: 'ar-a', moved_in: '2026-10-01' }],
    area_access: [], area_capacity: [], breeding_rule: rules || [],
    qr_tag: [{ tag: 'AAAAAAAA', kind: 'subject', ref_id: 'd1', active: 'true' }, { tag: 'EEEEEEEE', kind: 'area', ref_id: 'ar-a', active: 'true' }, { tag: 'TTTTTTTT', kind: 'thermometer', ref_id: 'th1', active: 'true' }]
  };
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[JSON.parse(route.request().postData()).table] || [] } } });
  });
  // record what every QR holds: the drawer is wrapped as soon as it loads
  await page.addInitScript(([c, u]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    window.__qr = [];
    let real;
    Object.defineProperty(window, 'BLDQr', { configurable: true, get() { return real; },
      set(v) { real = Object.assign({}, v, { svg: (text, label) => { window.__qr.push(text); return v.svg(text, label); } }); } });
  }, ['FAKE-OWNER', SCRIPT]);
  await page.goto('cdhub/staff/print/');
}

test('room, dog and thermometer QRs use the settings default, not the page host', async ({ page }) => {
  await open(page);
  const staff = await page.evaluate(() => DASH_CONFIG.cdhub.qrBaseUrl);
  const host = await page.evaluate(() => location.origin);
  const set = new URL(staff);
  expect(set.protocol).toBe('https:');
  expect(set.pathname).toBe('/dashboard/cdhub/staff/');
  expect(set.hostname.endsWith('github.io')).toBe(true);
  expect(staff).not.toContain('pages.dev');
  expect(staff.startsWith(host)).toBe(false);
  await page.getByRole('button', { name: 'Dog cards' }).click();
  await expect(page.locator('.dcard')).toHaveCount(1);
  await page.getByRole('button', { name: 'Room cards' }).click();
  await expect(page.locator('.rcard')).toHaveCount(1);
  await page.getByRole('button', { name: 'Thermometer cards' }).click();
  await expect(page.locator('.qcard')).toHaveCount(1);
  const qr = await page.evaluate(() => window.__qr);
  expect(qr).toContain(staff + '#s/AAAAAAAA');
  expect(qr).toContain(staff + '#s/EEEEEEEE');
  expect(qr).toContain(staff + '#s/TTTTTTTT');
  expect(qr.filter((t) => t.indexOf(host) === 0 || t.indexOf('/print/') >= 0 || t.indexOf('pages.dev') >= 0)).toEqual([]);
  expect(await page.locator('.sheet').innerText()).not.toMatch(/https?:|www\./);
});

test('a page-host setting does not replace the settings default', async ({ page }) => {
  await open(page);
  const staff = await page.evaluate(() => {
    DASH_CONFIG.cdhub.publicStaffBase = 'https://example.test/staff/';
    return DASH_CONFIG.cdhub.qrBaseUrl;
  });
  await page.getByRole('button', { name: 'Dog cards' }).click();
  await expect(page.locator('.dcard')).toHaveCount(1);
  expect(await page.evaluate(() => window.__qr)).toEqual([staff + '#s/AAAAAAAA']);
});

test('a Cloudflare host is never the address in a printed QR @regression', async ({ page }) => {
  await open(page, [
    { rule_key: 'qr.base_url', value: 'https://dashboard-eyo.pages.dev/cdhub/staff/', from_date: '2026-01-01', source: 'Pretend' }]);
  await page.getByRole('button', { name: 'Dog cards' }).click();
  await expect(page.locator('.dcard')).toHaveCount(1);
  const qr = await page.evaluate(() => window.__qr);
  expect(qr[0].indexOf('https://ljoyrose.github.io/dashboard/cdhub/staff/#s/')).toBe(0);
  expect(qr.join(' ')).not.toContain('pages.dev');
});

test('the owner\'s qr.base_url row in force wins; a future row, an ended row and a bad address do not', async ({ page }) => {
  await open(page, [
    { rule_key: 'qr.base_url', value: 'https://example.org/old/', from_date: '2026-01-01', to_date: '2026-02-01', source: 'Pretend' },
    { rule_key: 'qr.base_url', value: 'https://example.org/now/', from_date: '2026-03-01', source: 'Pretend' },
    { rule_key: 'qr.base_url', value: 'http://example.org/insecure/', from_date: '2026-04-01', source: 'Pretend' },
    { rule_key: 'qr.base_url', value: 'https://example.org/later/', from_date: '2999-01-01', source: 'Pretend' }]);
  await page.getByRole('button', { name: 'Dog cards' }).click();
  await expect(page.locator('.dcard')).toHaveCount(1);
  expect(await page.evaluate(() => window.__qr)).toEqual(['https://example.org/now/#s/AAAAAAAA']);
});
