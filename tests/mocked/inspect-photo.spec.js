// Inspector page (30 Nov 2026): a temperature reading with a kept photo the breeder approved shows a small picture that
// opens full size in place; the page asks the script for it by reading id and gets bytes only, never a Drive address.
// A refused photo stays as the word Photo. Fake script id and code; invented rows.
const { test, expect } = require('../support/test');

const ID = 'FAKE-TEST-ID-123';
const SCRIPT = 'https://script.google.com/macros/s/' + ID + '/exec';
const CORS = { 'access-control-allow-origin': '*' };
const LINK = 'cdhub/staff/inspect/#s=' + ID + '&c=FAKEINSPECTCODEX';
// a 1x1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DATA = {
  subject: { fields: ['id', 'name'], rows: [{ id: 'sub-test-dog-1', name: 'Test Dog One' }] },
  area_reading: { fields: ['min_c', 'max_c', 'taken_at', 'room', 'photo'], rows: [
    { min_c: '17.5', max_c: '23.9', taken_at: '2026-11-29T09:00:00+00:00', room: 'Test Room 1', photo: 'rdg-1' },
    { min_c: '18.0', max_c: '22.0', taken_at: '2026-11-29T08:00:00+00:00', room: 'Test Room 2', photo: '' },
    { min_c: '18.5', max_c: '21.0', taken_at: '2026-11-29T07:00:00+00:00', room: 'Test Room 3', photo: 'rdg-3' }] }
};

async function route(page) {
  const asked = [];
  await page.route(SCRIPT, (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ headers: CORS, json: { saveEnabled: false, readEnabled: true, tables: [], version: 'test' } });
    const b = JSON.parse(r.request().postData()); asked.push(b);
    if (b.action === 'inspect_photo') {
      if (b.reading_id === 'rdg-1') return r.fulfill({ headers: CORS, json: { ok: true, result: { reading_id: 'rdg-1', mime: 'image/png', data_base64: PNG } } });
      return r.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'no' } });
    }
    const t = DATA[b.table];
    if (!t) return r.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'no' } });
    return r.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ ends: '2026-12-19T17:00:00' }, t) } });
  });
  return asked;
}

test('inspector photo @regression @live: an approved photo shows small beside its reading and opens full size; a refused one stays as the word Photo', async ({ page }) => {
  const asked = await route(page);
  await page.goto(LINK);
  const rows = page.locator('.ins-site .ins-row');
  await expect(rows).toHaveCount(3);
  const pic = rows.nth(0).locator('a[data-ins-photo="rdg-1"] img');
  await expect(pic).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(rows.nth(1).locator('[data-ins-photo]')).toHaveCount(0);   // no approved photo: nothing
  await expect(rows.nth(2).locator('[data-ins-photo="rdg-3"]')).toHaveText('Photo');   // refused by the script
  await rows.nth(0).locator('a[data-ins-photo]').click();
  await expect(rows.nth(0).locator('a[data-ins-photo]')).toHaveAttribute('aria-expanded', 'true');
  const photoAsks = asked.filter((b) => b.action === 'inspect_photo');
  expect(photoAsks.map((b) => b.reading_id)).toEqual(['rdg-1', 'rdg-3']);
  expect(photoAsks.every((b) => b.code === 'FAKEINSPECTCODEX' && b.size === 'full')).toBe(true);
  const kept = await page.evaluate(() => JSON.stringify([Object.assign({}, localStorage), Object.assign({}, sessionStorage), document.cookie]));
  expect(kept).not.toContain('FAKEINSPECTCODEX');
});
