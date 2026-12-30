const zlib = require('zlib');
const { test, expect } = require('../support/test');
const { pdfPages } = require('../support/print-a4');
const R = require('../../cdhub/meds-register.js');

const pad = (n) => String(n).padStart(3, '0');
const doses = (n, month) => Array.from({ length: n }, (_, i) => ({ id: 'dsp-' + month + '-' + pad(i), subject_id: 'a' + (i % 3), given_at: '2026-' + month + '-' + String(1 + i % 28).padStart(2, '0') + 'T09:00:00Z',
  product: 'Pretend Long Acting Spot-on Solution For Large Animals ' + pad(i), dose_volume: '1 pipette', route: 'Topical', reason: 'Pretend reason with several words', batch: 'LOT-PRETEND-12345',
  batch_use_by: '2027-06-30', vet_instruction: 'Every four weeks, with food', given_by: 'Pretend Person With A Long Name', note: 'Would not take it at first, so it was tried again an hour later' }));
const linesOf = (rows, month) => R.build(R.combine(rows, [], [], '2026-04-01'), { month, dog: (id) => ({ name: 'Pretend Animal With A Very Long Name ' + id, chip: '900000000000001' }) });
const HEAD = { month: '2026-02', year: '2026', kennel: 'Pretend Kennel', printed: '' };

const inks = (pdf) => {
  const seen = new Set(), raw = pdf.toString('latin1');
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const from = m.index + m[0].length, to = raw.indexOf('endstream', from);
    let text = '';
    try { text = zlib.inflateSync(pdf.subarray(from, to)).toString('latin1'); } catch (e) { continue; }
    for (const c of text.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)) {
      const [r, g, b] = [c[1], c[2], c[3]].map((x) => Math.round(Number(x) * 255));
      if (b === 200 && r % 10 === 0 && g % 10 === 0) seen.add((r / 10) * 20 + g / 10);
    }
  }
  return seen;
};
const paper = async (page, html) => {
  await page.setContent(html.split('window.print();').join('window.__ready=1;'));
  await expect.poll(() => page.evaluate(() => window.__ready)).toBe(1);
  const look = await page.evaluate(() => {
    const trs = [...document.querySelectorAll('.meds-sheet tbody tr')];
    document.documentElement.style.setProperty('print-color-adjust', 'exact');
    trs.forEach((tr, i) => { tr.cells[4].style.color = 'rgb(' + Math.floor(i / 20) * 10 + ',' + (i % 20) * 10 + ',200)'; });
    return { rows: trs.length, entries: [...document.querySelectorAll('.meds-sheet .meta')].map((m) => Number(/Entries:\s*(\d+)/.exec(m.textContent)[1])), zoom: [...document.querySelectorAll('.meds-sheet')].map((s) => Number(s.style.zoom || 1)), names: trs.map((tr) => tr.cells[4].textContent), titles: [...document.querySelectorAll('.meds-sheet h1')].map((h) => h.textContent), heads: document.querySelectorAll('.meds-sheet thead').length };
  });
  const pdf = await page.pdf({ preferCSSPageSize: true });
  return Object.assign(look, { onPaper: inks(pdf).size, pages: pdfPages(pdf) });
};
const named = (p, months) => {
  expect(p.titles).toHaveLength(p.pages.count);
  expect(p.heads).toBe(p.pages.count);
  expect([...new Set(p.titles)]).toEqual(months.flatMap((m) => (p.titles.includes(m + ' (continued)') ? [m, m + ' (continued)'] : [m])));
  for (const m of months) expect(p.titles.filter((x) => x === m)).toHaveLength(1);
};
const everyDose = async (page, n) => {
  const rows = doses(n, '02'), lines = linesOf(rows, '2026-02');
  expect(lines.map((l) => l.id).sort()).toEqual(rows.map((r) => r.id));
  const p = await paper(page, R.toHtml(HEAD, lines));
  expect(p.names.slice().sort()).toEqual(rows.map((r) => r.product));
  expect(p.onPaper).toBe(n);
  expect(p.entries).toEqual([n]);
  expect(p.zoom[0]).toBeGreaterThanOrEqual(0.85);
  named(p, ['Medicines register \u00b7 February 2026']);
  expect(p.pages.boxes.every(([w, h]) => Math.abs(w - 842) <= 2 && Math.abs(h - 595) <= 2)).toBe(true);
  return p;
};

test('medicines register: a month with 10 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { expect((await everyDose(page, 10)).pages.count).toBe(1); });
test('medicines register: a month with 31 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 31); });
test('medicines register: a month with 80 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 80); });
test('medicines register: a month with 120 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 120); });
test('medicines register: a month with 200 doses prints every one once on A4, and the heading gives the same number @regression', async ({ page }) => { await everyDose(page, 200); });
test('medicines register: every page of a long month names the register and the month, and a month that fits is one page with no such word @regression', async ({ page }) => {
  expect((await everyDose(page, 80)).titles.filter((x) => / \(continued\)$/.test(x)).length).toBeGreaterThan(2);
  expect((await everyDose(page, 10)).titles).toEqual(['Medicines register \u00b7 February 2026']);
  expect(R.toHtml(HEAD, linesOf(doses(3, '02'), '2026-02'))).toContain('"Page " counter(page) " of " counter(pages)');
});
test('medicines register: at every size near a full page, no line spills onto a page without its heading @regression', async ({ page }) => {
  const odd = [];
  for (const words of [1, 9]) for (let n = 14; n <= 38; n += 1) {
    const rows = doses(n, '02').map((r, i) => (words === 1 ? Object.assign(r, { product: 'Pretend ' + pad(i), reason: '', vet_instruction: '', given_by: 'Pretend', batch: '' }) : i % 3 ? r : Object.assign(r, { reason: 'Pretend reason that runs on for several more lines than the others do on this sheet' })));
    const p = await paper(page, R.toHtml(HEAD, linesOf(rows, '2026-02')));
    if (p.onPaper !== n || p.pages.count !== p.titles.length || p.zoom[0] < 0.85) odd.push([words, n, p.onPaper, p.pages.count, p.titles.length, p.zoom[0]].join(' '));
  }
  expect(odd).toEqual([]);
});
test('medicines register: a year with a busy month prints every dose of every month @regression', async ({ page }) => {
  const quiet = linesOf(doses(11, '01'), '2026-01'), busy = linesOf(doses(80, '02'), '2026-02');
  const p = await paper(page, R.toYearHtml(HEAD, [{ month: '2026-01', lines: quiet }, { month: '2026-02', lines: busy }]));
  expect(p.onPaper).toBe(91);
  expect(p.entries).toEqual([11, 80]);
  expect(Math.min(...p.zoom)).toBeGreaterThanOrEqual(0.85);
  named(p, ['Medicines register \u00b7 January 2026', 'Medicines register \u00b7 February 2026']);
});
