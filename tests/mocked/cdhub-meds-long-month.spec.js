const { test, expect } = require('../support/test');
const R = require('../../cdhub/meds-register.js');

const pad = (n) => String(n).padStart(3, '0');
const everyDose = async (page, n) => {
  const rows = Array.from({ length: n }, (_, i) => ({ id: 'dsp-' + pad(i), subject_id: 'a' + (i % 3), given_at: '2026-02-' + String(1 + i % 28).padStart(2, '0') + 'T09:00:00Z',
    product: 'Pretend Long Acting Spot-on Solution For Large Animals ' + pad(i), dose_volume: '1 pipette', route: 'Topical', reason: 'Pretend reason with several words', batch: 'LOT-PRETEND-12345',
    batch_use_by: '2027-06-30', vet_instruction: 'Every four weeks, with food', given_by: 'Pretend Person With A Long Name', note: 'Would not take it at first, so it was tried again an hour later' }));
  const lines = R.build(R.combine(rows, [], [], '2026-03-01'), { month: '2026-02', dog: (id) => ({ name: 'Pretend Animal With A Very Long Name ' + id, chip: '900000000000001' }) });
  expect(lines.map((l) => l.id).sort()).toEqual(rows.map((r) => r.id));
  await page.setViewportSize({ width: 1062, height: 733 });
  await page.setContent(R.toHtml({ month: '2026-02', kennel: 'Pretend Kennel', printed: '' }, lines).split('window.print();').join('window.__ready=1;'));
  await expect.poll(() => page.evaluate(() => window.__ready)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  const seen = await page.evaluate(() => {
    const sheet = document.querySelector('.meds-sheet'), box = sheet.getBoundingClientRect(), clips = getComputedStyle(sheet).overflowY !== 'visible';
    const whole = (r) => { const b = r.getBoundingClientRect(); return b.height > 0 && b.right <= box.right + 1 && (!clips || b.bottom <= box.bottom + 1); };
    return { rows: [...sheet.querySelectorAll('tbody tr')].filter(whole).map((r) => r.cells[4].textContent.slice(-3)), entries: /Entries:\s*(\d+)/.exec(sheet.querySelector('.meta').textContent)[1], wide: box.right <= 1062 + 1, zoom: Number(sheet.style.zoom || 1) };
  });
  expect(seen.rows.slice().sort()).toEqual(rows.map((r) => r.id.slice(-3)));
  expect(Number(seen.entries)).toBe(seen.rows.length);
  expect(seen.wide).toBe(true);
  expect(seen.zoom).toBeGreaterThanOrEqual(0.75);
};

test('medicines register: a month with 10 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 10); });
test('medicines register: a month with 31 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 31); });
test('medicines register: a month with 80 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 80); });
test('medicines register: a month with 120 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 120); });
