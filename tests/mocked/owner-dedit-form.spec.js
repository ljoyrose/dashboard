// Amend > Edit details on a narrow screen: one field per line, full-width inputs, no label running into the next;
// on a wide screen two columns, nothing cut off; Save amendment and Cancel on their own row (owner report 12 Dec 2026).
// Invented data only (the fixture's Dog A).
const { test, expect, HUBS } = require('../fixtures/job34/load');

async function openEdit(page) {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate(() => go('dogs'));
  const card = page.locator('article.dc').first();
  await card.locator('[data-dog-edit]').click();
  const form = card.locator('[data-dedit-form]');
  await expect(form).toBeVisible();
  return form;
}
function measure(form) {
  return form.evaluate((f) => {
    const r = (el) => el.getBoundingClientRect();
    const labels = Array.from(f.querySelectorAll('label'));
    const boxes = labels.map((l) => {
      const c = l.querySelector('input,select'), t = Array.from(l.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim());
      const range = document.createRange(); if (t) range.selectNodeContents(t);
      const tb = t ? range.getBoundingClientRect() : null;
      return { name: (t ? t.textContent.trim() : '?'), l: r(l), c: r(c), cutText: c.scrollWidth > c.clientWidth + 1 || (c.tagName === 'INPUT' && c.type !== 'date' && false), text: tb ? { left: tb.left, right: tb.right, top: tb.top, bottom: tb.bottom } : null };
    });
    const overlaps = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].l, b = boxes[j].l;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(boxes[i].name + ' / ' + boxes[j].name);
    }
    const textCut = boxes.filter((b) => b.text && (b.text.right > b.l.right + 0.5 || b.text.left < b.l.left - 0.5)).map((b) => b.name);
    const btns = Array.from(f.querySelectorAll('button')).map(r), fieldsBottom = Math.max(...boxes.map((b) => b.c.bottom));
    return {
      widths: boxes.map((b) => [b.name, Math.round(b.c.width), Math.round(b.c.height)]),
      overlaps, textCut,
      cols: [...new Set(boxes.map((b) => Math.round(b.l.left)))].length,
      buttonsBelow: btns.every((b) => b.top >= fieldsBottom),
      formRight: r(f).right, maxRight: Math.max(...boxes.map((b) => b.c.right))
    };
  });
}

test('Edit details at 375px: one field per line, every input at least 200px wide and 44px tall, no labels overlapping @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const form = await openEdit(page);
  const m = await measure(form);
  await test.step('live: at 375px every Edit details field is on its own line, full width, nothing overlapping', async () => {
    expect(m.overlaps, 'labels overlapping').toEqual([]);
    expect(m.cols, 'one column').toBe(1);
    for (const [name, w, h] of m.widths) {
      expect(w, name + ' width').toBeGreaterThanOrEqual(200);
      expect(h, name + ' height').toBeGreaterThanOrEqual(44);
    }
    expect(m.textCut, 'label text cut off').toEqual([]);
    expect(m.buttonsBelow, 'Save amendment and Cancel below the fields').toBe(true);
    expect(m.maxRight).toBeLessThanOrEqual(m.formRight + 0.5);
  });
});

test('Edit details at 1280px: two columns, nothing cut off or overlapping, buttons on their own row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const form = await openEdit(page);
  const m = await measure(form);
  expect(m.overlaps).toEqual([]);
  expect(m.cols).toBe(2);
  expect(m.textCut).toEqual([]);
  expect(m.buttonsBelow).toBe(true);
  for (const [name, w] of m.widths) expect(w, name + ' width').toBeGreaterThanOrEqual(120);
});
