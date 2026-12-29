const { test, expect } = require('../support/test');
const R = require('../../cdhub/meds-register.js');

for (const n of [31, 80]) test('medicines register: a month with ' + n + ' doses prints every one, none cut off at the foot of the sheet @regression', async ({ page }) => {
  const rows = Array.from({ length: n }, (_, i) => ({ id: 'd' + i, subject_id: 'a', given_at: '2026-02-' + String(1 + i % 28).padStart(2, '0') + 'T09:00:00Z', product: 'Pretend Tablet ' + i, dose_volume: '1', given_by: 'Pretend Person' }));
  const lines = R.build(rows, { month: '2026-02', dog: () => ({ name: 'Dog A', chip: '9' }) });
  await page.setContent(R.toHtml({ month: '2026-02', kennel: 'Pretend Kennel', printed: '1 Mar 2026' }, lines).split('window.print();').join(''));
  await expect(page.locator('.meds-sheet')).toHaveAttribute('style', /zoom/);
  await page.emulateMedia({ media: 'print' });
  const seen = await page.evaluate(() => {
    const s = document.querySelector('.meds-sheet'), end = s.getBoundingClientRect().bottom + 1, clips = getComputedStyle(s).overflowY !== 'visible';
    return [...s.querySelectorAll('tbody tr')].filter((r) => !clips || r.getBoundingClientRect().bottom <= end).length;
  });
  expect(seen).toBe(n);
});
