// The hover check must finish when the page rebuilds the hovered control (17 Dec 2026: house-lines ran to its 8-minute limit on
// CD Hub when the fold code re-made "Fold Next" just after it was hovered, so the marked element was gone and every later wait
// waited for it). The check reads a fresh control of the same kind instead, inside a per-control time budget.
const { test, expect } = require('@playwright/test');
const { hoverRead } = require('../support/hover-read');

const read = (e) => e.tagName + ' ' + e.textContent + (e.hasAttribute('data-first') ? ' (first)' : ' (fresh)');
const PAGE = `<!doctype html><html><head><style>.fold{transition:background-color .3s}.fold:hover{background:#ddd}</style></head><body style="margin:40px"><div id="box"><button class="fold" data-hl="0" data-first style="height:44px">Fold Next</button></div>
<script>
  // Like the fold code: the button is re-made (same kind, no data-hl) while its hover transition is still running.
  document.addEventListener('mouseover', (e) => { if (e.target.matches('.fold[data-first]')) setTimeout(() => { document.getElementById('box').innerHTML = '<button class="fold" style="height:44px">Fold Next</button>'; }, 50); });
</script></body></html>`;

test('hover check: a control re-made just after its hover is read again, inside the time budget, never waited on for ever @regression', async ({ page }) => {
  test.setTimeout(20_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(PAGE);
  const t = Date.now();
  const r = await hoverRead(page, '[data-hl="0"]', read, { kind: 'BUTTON.fold', controls: 'button' });
  expect(Date.now() - t).toBeLessThan(10_000);
  expect(r && r.now).toBe('BUTTON Fold Next (fresh)');
});

test('hover check: a control it cannot hover comes back with the reason, for the report', async ({ page }) => {
  await page.setContent('<!doctype html><button data-hl="0" style="position:fixed;top:0;left:0;height:44px">Under</button><div style="position:fixed;inset:0;background:#fff"></div>');
  const r = await hoverRead(page, '[data-hl="0"]', read, { kind: 'BUTTON.', controls: 'button' });
  expect(r).toEqual({ skip: 'hover' });
});

test('hover check: a control re-made by the hover itself is swapped for a fresh one of its kind, not skipped', async ({ page }) => {
  await page.setContent(`<!doctype html><div id="b2"><button class="fold" data-hl="0" data-first style="height:44px">Fold Next</button></div>
    <script>document.addEventListener('mouseover', (e) => { if (e.target.matches('.fold[data-first]')) document.getElementById('b2').innerHTML = '<button class="fold" style="height:44px">Fold Next</button>'; });</script>`);
  const r = await hoverRead(page, '[data-hl="0"]', read, { kind: 'BUTTON.fold', controls: 'button' });
  expect(r.now).toBe('BUTTON Fold Next (fresh)');
});

// 19 Dec 2026: CD Hub's fold code re-made a.house-open in the moment between finding it and reading it, so the "after hover"
// read came from a removed element: every size and line blank, which looked like a real hover fault. A read from an element
// that is no longer on the page now counts as re-made: a fresh one of its kind is read instead.
test('hover check: a read from a control removed mid-read is not used; a fresh one of its kind is read @regression', async ({ page }) => {
  await page.setContent(`<!doctype html><div id="b3"><button class="fold" data-hl="0" data-first style="height:44px">Fold Next</button></div>
    <script>window.__n = 0;</script>`);
  // The second read (after hover) takes the first button off the page, as the fold code did, then reads it.
  const gone = (e) => { if (e.hasAttribute('data-first') && window.__n++ === 1) { document.getElementById('b3').innerHTML = '<button class="fold" style="height:44px">Fold Next</button>'; } return e.isConnected + ' ' + e.textContent + (e.hasAttribute('data-first') ? ' (first)' : ' (fresh)'); };
  const r = await hoverRead(page, '[data-hl="0"]', gone, { kind: 'BUTTON.fold', controls: 'button' });
  expect(r.now).toBe('true Fold Next (fresh)');
});
