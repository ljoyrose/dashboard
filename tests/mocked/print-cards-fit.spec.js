const { test, expect } = require('../support/test');
const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const JOBS = (true ? ['Check the heat lamp and the bedding', 'Puppy pack ready for handover', 'Vet visit booked for the litter', 'Microchips read and recorded'] : []).concat(['Weigh each pup', 'Check eyes and ears', 'Socialisation session', 'Bedding changed', 'Worm the litter', 'Health check of the dam', 'Handling and grooming', 'Temperature of the whelping box']);
const tables = {
  area: [{ id: 'r01', code: true ? 'East Kennel Block Isolation Room 12' : 'Kennel Block Room 12', area_value: '24.5', area_unit_id: 'u-m2' }],
  area_access: [{ id: 'acc1', area_id: 'r01', access_type: 'free', from_date: '2026-01-01' }],
  area_capacity: [
    { id: 'c1', area_id: 'r01', access_type: 'free', size_band: 'small', max_dogs: true ? '9' : '4', from_date: '2026-01-01' },
    { id: 'c2', area_id: 'r01', access_type: 'free', size_band: 'medium', max_dogs: true ? '5' : '3', from_date: '2026-01-01' },
    { id: 'c3', area_id: 'r01', access_type: 'free', size_band: 'large', max_dogs: '2', from_date: '2026-01-01' },
    { id: 'c4', area_id: 'r01', access_type: 'free', size_band: 'medium + pups', max_dogs: '1', from_date: '2026-01-01' }],
  subject: [{ id: 'd01', name: 'Sample Dam Longername', sex: 'Female', size_band: 'medium' }, { id: 'd02', name: 'Sample Sire', sex: 'Male', size_band: 'medium' }],
  occupancy: [{ subject_id: 'd01', area_id: 'r01', moved_in: '2026-01-01' }],
  litter: [{ id: 'l01', dam_subject_id: 'd01', sire_subject_id: 'd02', born_on: '2026-12-01' }],
  check_type: JOBS.map((l, i) => ({ id: 'ct' + i, type_key: 'lit_job_' + i, label: l, target: 'litter', every_days: i % 2 ? '7' : '1', effective_from: '2026-01-01', active: 'true' })),
  qr_tag: [{ tag: 'ROOM0001', kind: 'area', ref_id: 'r01', active: 'true' }, { tag: 'LIT00001', kind: 'litter', ref_id: 'l01', active: 'true' }]
};
test('room and litter cards keep every line, the limits and a phone-size code on 2 and 4 per A4 @regression', async ({ page }) => {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'qr_tag', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [], role: 'OWNER' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-OWNER', SCRIPT]);
  await page.setViewportSize({ width: 760, height: 1100 });
  await page.goto('cdhub/staff/print/');
  for (const [kind, sel] of [['Room cards', '.rcard'], ['Litter cards', '.lcard']]) {
    for (const layout of ['2 per A4', '4 per A4']) {
      await page.emulateMedia({ media: 'screen' });
      await page.getByRole('button', { name: layout, exact: true }).click();
      await page.getByRole('button', { name: kind, exact: true }).click();
      await page.locator(sel).first().waitFor();
      await page.emulateMedia({ media: 'print' });
      const m = await page.locator(sel).first().evaluate((el) => {
        const r = el.getBoundingClientRect(), q = el.querySelector('.code svg').getBoundingClientRect();
        const out = [...el.querySelectorAll('.szrow, .szrow .n, li, .foot, .tag')].filter((x) => x.getClientRects().length && x.getBoundingClientRect().bottom > r.bottom + 1).map((x) => x.textContent);
        const rights = [...el.querySelectorAll('.szrow')].map((row) => Math.round(row.getBoundingClientRect().right - row.querySelector('.n').getBoundingClientRect().right));
        const small = [...el.querySelectorAll('.facts dt, .facts small')].map((x) => parseFloat(getComputedStyle(x).fontSize)).filter((f) => f < 10.6);
        return { out, rights, small, qr: q.width / (96 / 25.4), n: [...el.querySelectorAll('.szrow .n')].map((x) => x.textContent) };
      });
      expect(m.out, kind + ' ' + layout).toEqual([]);
      expect(m.qr, kind + ' ' + layout).toBeGreaterThanOrEqual(25);
      if (kind === 'Room cards') {
        expect(m.n).toEqual(['= 9', '= 5', '= 2']);
        expect(Math.max(...m.rights) - Math.min(...m.rights), layout).toBeLessThan(3);
        expect(m.small, layout).toEqual([]);
      }
    }
  }
});
