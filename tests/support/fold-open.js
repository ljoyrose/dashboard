async function unfold(loc) {
  await loc.first().evaluate((el) => {
    const boxes = [];
    for (let b = el.closest('[data-house-folded]'); b; b = b.parentElement && b.parentElement.closest('[data-house-folded]')) boxes.unshift(b);
    for (const b of boxes) {
      const btn = Array.from(b.querySelectorAll('.house-fold')).find((x) => x.closest('[data-fold-box]') === b);
      if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
    }
  });
}

async function openDevice(page) {
  const p = page.locator('#devicePanel');
  if (await p.isHidden()) await page.getByRole('button', { name: 'This device' }).click();
  await p.waitFor({ state: 'visible' });
}

module.exports = { unfold, openDevice };
