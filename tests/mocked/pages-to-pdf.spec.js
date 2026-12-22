// Several photos chosen at once become one PDF (one page each) that fits the file size cap; a PDF over the cap says so plainly.
// Pretend save only: no hub, no Drive.
const { test, expect } = require('../support/test');
const path = require('path');
const LIB = path.join(__dirname, '..', '..', 'cdhub', 'staff', 'lib', 'evidence-photo.js');

async function blank(page) { await page.goto('about:blank'); await page.addScriptTag({ path: LIB }); }
const noisy = `(() => { const mk = (c) => { const k = document.createElement('canvas'); k.width = 1200; k.height = 1600; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1200, 1600);
  for (let i = 0; i < 3000; i++) { x.fillStyle = 'rgb(' + (i * 7 % 255) + ',' + (i * 13 % 255) + ',' + (i * 29 % 255) + ')'; x.fillRect((i * 37) % 1160, (i * 53) % 1560, 40, 40); } return { src: k, w: 1200, h: 1600 }; };
  return [mk('#fff'), mk('#eee'), mk('#ddd')]; })()`;

test('three photos become one three-page PDF inside the size cap, and a cap too small says too big @regression', async ({ page }) => {
  await blank(page);
  const r = await page.evaluate((src) => {
    const imgs = eval(src);
    const ok = BLDEvidencePhoto.pagesToPdf(imgs, 1300000), tight = BLDEvidencePhoto.pagesToPdf(imgs, 20000);
    const text = atob(ok.b64);
    return { bytes: ok.bytes, pages: ok.pages, head: text.slice(0, 8), tail: text.slice(-6).trim(), count: (text.match(/\/Type \/Page /g) || []).length, tooBig: !!tight.tooBig };
  }, noisy);
  expect(r.head).toBe('%PDF-1.4');
  expect(r.tail).toBe('%%EOF');
  expect(r.pages).toBe(3);
  expect(r.count).toBe(3);
  expect(r.bytes).toBeLessThanOrEqual(1300000);
  expect(r.tooBig).toBe(true);
});

test('choosing several photos keeps one PDF file; a PDF over the cap is refused with its size and the way round @regression', async ({ page }) => {
  await blank(page);
  await page.evaluate(() => {
    window.sent = [];
    const host = document.createElement('div'); document.body.appendChild(host);
    BLDEvidencePhoto.offer(host, { title: 'Add file', types: ['image/jpeg', 'image/png', 'application/pdf'], fromTable: 't', fromIds: ['r1'], day: '2026-12-22',
      send: { fileAdd: (f) => { window.sent.push({ mime: f.mime, name: f.name, head: atob(f.data_base64).slice(0, 5) }); return Promise.resolve({ ok: true, id: 'f1' }); }, linkAdd: () => Promise.resolve({ ok: true, id: 'l1' }) } });
  });
  const png = (c) => ({ name: 'p' + c + '.png', mimeType: 'image/png', buffer: Buffer.from(c === 1 ? 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' : 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await page.locator('input[type=file]').setInputFiles([png(1), png(2)]);
  await expect(page.locator('.ev-photo .msg')).toContainText('kept', { timeout: 15000 });
  const sent = await page.evaluate(() => window.sent);
  expect(sent).toHaveLength(1);
  expect(sent[0].mime).toBe('application/pdf');
  expect(sent[0].name).toMatch(/\.pdf$/);
  expect(sent[0].head).toBe('%PDF-');
  // a PDF over the cap: refused, the words give its size, the limit and the way round
  await page.evaluate(() => { document.body.innerHTML = ''; const host = document.createElement('div'); document.body.appendChild(host);
    BLDEvidencePhoto.offer(host, { title: 'Add file', types: ['image/jpeg', 'application/pdf'], maxBytes: 1000000, fromTable: 't', fromIds: [], day: '2026-12-22', send: { fileAdd: () => Promise.resolve({ ok: true, id: 'x' }), linkAdd: () => Promise.resolve({ ok: true }) } }); });
  await page.locator('input[type=file]').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(2500000, 1) });
  await expect(page.locator('.ev-photo .msg')).toContainText('too large (2.5 MB, up to 1 MB)');
  await expect(page.locator('.ev-photo .msg')).toContainText('joined into one PDF');
});
