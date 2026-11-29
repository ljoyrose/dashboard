// Dog cards print load (29 Nov 2026: about 38 s on the live site at "Loading lists 17 of 18" before any card showed).
// The first list goes alone, then the rest go together, so the wait is about one slow list, not four rounds; the
// coat colour, coat pattern and nose lists are not read (no card prints them). Invented rows and codes only.
const { test, expect } = require('../fixtures/job34/load');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const DELAY = 1000;  // each pretend read takes this long
const tables = {
  area: [{ id: 'ar-a', code: 'Room A', takes_dogs: 'true' }], requirement: [], subject_status: [], area_capacity: [], area_access: [],
  subject: [{ id: 'dog-a', call_name: 'Dog A', sex: 'Female', dob: '2022-01-01', kind: 'dog' }],
  occupancy: [{ subject_id: 'dog-a', area_id: 'ar-a', moved_in: '2026-01-01' }],
  qr_tag: [{ tag: 'DDDDDDDD', kind: 'subject', ref_id: 'dog-a', active: 'true' }],
  breeding_rule: [], weight: [], links: [], files: [], microchip: [], check_type: [], subject_video: []
};

test('dog cards read only the lists they print, many at once, and show within the time budget @regression @live', async ({ page }) => {
  const reads = [];
  let open = 0, most = 0;
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    const body = JSON.parse(route.request().postData());
    reads.push(body.table); open++; most = Math.max(most, open);
    await new Promise((r) => setTimeout(r, DELAY));
    open--;
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[body.table] || [], role: 'OWNER' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE', SCRIPT]);
  await page.goto('cdhub/staff/print/');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Dog cards' }).click();
  await expect(page.locator('.dcard[data-dog="dog-a"]')).toHaveCount(1);
  const took = Date.now() - t0;
  for (const k of ['coat_colour', 'coat_pattern', 'nose_pigment']) expect(reads, k + ' is not printed, so not read').not.toContain(k);
  expect(reads.length).toBe(15);
  expect(reads[0]).toBe('qr_tag');                 // the first list goes alone: a wrong code costs one try
  expect(most).toBeGreaterThan(4);
  // the first list, then the other 14 together: at most 3 rounds here (a test browser opens only about 6 connections to one
  // host; the live script answers over HTTP/2, so there all 14 go at once). Four at a time over 18 lists, as before, was
  // 5 rounds: measured here 5.4 s before, 3.4 s after.
  expect(took).toBeLessThan(DELAY * 4.5);
  const ms = await page.evaluate(() => window.BLDPrintReadMs);
  expect(Object.keys(ms).sort()).toEqual([...new Set(reads)].sort());
});
