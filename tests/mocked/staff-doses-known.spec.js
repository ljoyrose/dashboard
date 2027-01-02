const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED|ERR_FAILED/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const GIVEN = { id: 'dsp-1', subject_id: 'dog-1', given_on: '2026-12-01', product: 'Pretend tablet', course_id: 'mcr-1', planned_at: '2026-12-01T08:00', outcome: 'given' };
const tables = () => ({
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }], occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: [{ id: 'cty-toys', type_key: 'toys', label: 'Toys', target: 'none', active: 'true', effective_from: '2026-01-01' }],
  check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }],
  med_course: [{ id: 'mcr-1', subject_id: 'dog-1', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'Oral', times: '08:00|18:00', start_on: '2026-12-01', days: '3' }],
  dispense: [GIVEN]
});
const WAYS = {
  'refused': (route) => route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } }),
  'no answer': (route) => route.abort('internetdisconnected'),
  'a fault in the answer': (route) => route.fulfill({ headers: CORS, json: { ok: false, code: 'UNEXPECTED', message: 'fault' } })
};

async function setup(page) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  const st = { t: tables(), bad: {}, sent: [], down: false };
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: ['check_log', 'dispense', 'occupancy', 'med_course'].map((key) => ({ key, on: true, mode: 'direct' })), version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && st.bad[b.table]) return st.bad[b.table](route);
      if (b.table && !st.t[b.table]) return WAYS.refused(route);
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: st.t[b.table] || [], tables: st.t } } });
    }
    if (st.down) return route.abort('internetdisconnected');
    st.sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'dsp-n' + st.sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return st;
}
const slot = (page, at) => page.locator(`[data-med-slot="mcr-1|2026-12-01T${at}"]`);
const all = (page) => page.locator('[data-med-slot]');

for (const [name, way] of Object.entries(WAYS)) {
  test(`staff page, given doses not read, ${name}: Not loaded with Try again, and no Given button @regression`, async ({ page }) => {
    const st = await setup(page);
    st.bad.dispense = way;
    await page.goto('cdhub/staff/#s/DOG2TAG2');
    await expect(page.getByRole('heading', { name: 'Medicines due' })).toBeVisible();
    await expect(page.locator('[data-k="med-lost"]')).toHaveText('Not loaded');
    await expect(all(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Given/ })).toHaveCount(0);
    delete st.bad.dispense;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(slot(page, '18:00')).toHaveCount(1);
    await expect(all(page)).toHaveCount(1);
  });
}

test('staff page, courses get no answer: Not loaded, never as if no medicine were due @regression', async ({ page }) => {
  const st = await setup(page);
  st.bad.med_course = WAYS['no answer'];
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-k="med-lost"]')).toHaveText('Not loaded');
  delete st.bad.med_course;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(all(page)).toHaveCount(1);
});

test('staff page, a dose given by someone else shows as given when the dog is opened again @regression', async ({ page }) => {
  const st = await setup(page);
  st.t.dispense = [];
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(all(page)).toHaveCount(2);
  st.t.dispense = [GIVEN];
  await page.evaluate(() => { location.hash = '#home'; });
  await expect(all(page)).toHaveCount(0);
  await page.evaluate(() => { location.hash = '#s/DOG2TAG2'; });
  await expect(slot(page, '18:00')).toHaveCount(1);
  await expect(all(page)).toHaveCount(1);
});

test('staff page, a dose waiting to send on this phone counts as given when the dog is opened again @regression', async ({ page }) => {
  const st = await setup(page);
  st.t.dispense = [];
  st.down = true;
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await slot(page, '08:00').getByRole('button', { name: /^Given:/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length)).toBe(1);
  await page.reload();
  await expect(slot(page, '18:00')).toHaveCount(1);
  await expect(all(page)).toHaveCount(1);
});
