// IN-PAGE FILE VIEWER (20 Dec 2026): a kept photo, scan or PDF opens over the hub page (not in Drive, which a phone leaves the hub
// for). A picture shows as a picture; a PDF shows in the page where the browser can, else as "Open PDF" from this page's own copy;
// a file over the limit or unreadable offers the Drive address only as a fallback. Close and Escape put focus back. Invented bytes only.
const { test: base, expect } = require('../support/test');
const { buildWorld } = require('../support/world');

const test = base.extend({ world: async ({}, use) => use(buildWorld()) });
test.use({ viewport: { width: 390, height: 844 } });

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
async function ready(page) {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();   // the hub hides everything until it is signed in
  await page.waitForFunction(() => typeof BLDLazy !== 'undefined' && !document.documentElement.classList.contains('dash-locked'));
  await page.evaluate(() => BLDLazy.load(['file-view.js']));
}

test('a picture opens over the page, Close and Escape remove it and give focus back @regression', async ({ page }) => {
  await ready(page);
  await page.evaluate((b64) => {
    const b = document.createElement('button'); b.id = 'opener'; b.textContent = 'o'; document.body.appendChild(b); b.focus();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    BLDFileView.open({ title: 'Certificate', fetchBlob: () => Promise.resolve(new Blob([bytes], { type: 'image/png' })) });
  }, PNG);
  const box = page.locator('[data-fv]');
  await expect(box).toBeVisible();
  await expect(box.locator('img[data-fv-img]')).toBeVisible();
  await box.locator('[data-fv-close]').click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('#opener')).toBeFocused();
  await page.evaluate(() => BLDFileView.open({ title: 'x', fetchBlob: () => Promise.resolve(new Blob(['a'], { type: 'text/plain' })) }));
  await expect(page.locator('[data-fv]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-fv]')).toHaveCount(0);
});

test('a PDF is shown in the page where the browser can, else as Open PDF from the page copy; too big or unreadable offers Drive only as a fallback @regression', async ({ page }) => {
  await ready(page);
  const pdf = (inline) => page.evaluate((can) => {
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: can, configurable: true });
    BLDFileView.open({ title: 'Cert', fetchBlob: () => Promise.resolve(new Blob(['%PDF-1.4'], { type: 'application/pdf' })) });
  }, inline);
  await pdf(true);
  await expect(page.locator('[data-fv] iframe[data-fv-pdf]')).toBeVisible();
  await page.locator('[data-fv-close]').click();
  await pdf(false);
  const open = page.locator('[data-fv] a[data-fv-pdf-open]');
  await expect(open).toBeVisible();
  expect(await open.getAttribute('href')).toMatch(/^blob:/);   // the page's own copy, never a Drive address
  await page.locator('[data-fv-close]').click();
  await page.evaluate(() => BLDFileView.open({ title: 'Big', maxBytes: 3, fallbackUrl: 'https://drive.google.com/file/d/x/view', fetchBlob: () => Promise.resolve(new Blob(['abcdef'], { type: 'image/png' })) }));
  await expect(page.locator('[data-fv] [data-fv-msg]')).toContainText('too big');
  await expect(page.locator('[data-fv] a', { hasText: 'Open in Drive' })).toBeVisible();
  await page.locator('[data-fv-close]').click();
  await page.evaluate(() => BLDFileView.open({ title: 'Bad', fetchBlob: () => Promise.reject(new Error('no')) }));
  await expect(page.locator('[data-fv] [data-fv-msg]')).toContainText('could not be read');
  await expect(page.locator('[data-fv] a', { hasText: 'Open in Drive' })).toHaveCount(0);   // no address given: none offered
});

// A link to a kept Drive file anywhere in the hub page (dog documents, proof photos, items) opens over the page too (20 Dec 2026).
test('a Drive file link inside the hub page opens the viewer over the page @regression', async ({ page, context }) => {
  await page.route('**/files/DRIVEany123*', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG, 'base64') }));
  await ready(page);
  await page.evaluate(() => {
    const a = document.createElement('a'); a.id = 'anyDoc'; a.textContent = 'Vaccination certificate'; a.target = '_blank'; a.rel = 'noopener';
    a.href = 'https://drive.google.com/file/d/DRIVEany123/view'; document.getElementById('main').appendChild(a);
    a.click();   // in the same step, so a redraw of the page cannot remove the link first
  });
  const pages = context.pages().length;
  await expect(page.locator('[data-fv] img[data-fv-img]')).toBeVisible();
  await expect(page.locator('[data-fv] strong')).toHaveText('Vaccination certificate');
  expect(context.pages().length).toBe(pages);
  await page.locator('[data-fv-close]').click();
});

test('modified clicks, links outside the page, links without a new tab, and a second quick click leave the link alone or keep one viewer @regression', async ({ page }) => {
  await page.route('**/files/DRIVEmod123*', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG, 'base64') }));
  await ready(page);
  const out = await page.evaluate(() => {
    // after the hub's own handler, record whether it took the click, then stop the browser following the link
    const seen = []; document.addEventListener('click', (e) => { seen.push(e.defaultPrevented); e.preventDefault(); }, false);
    const href = 'https://drive.google.com/file/d/DRIVEmod123/view';
    const mk = (parent, target) => { const a = document.createElement('a'); a.href = href; a.textContent = 'File'; if (target) a.target = target; parent.appendChild(a); return a; };
    const main = document.getElementById('main');
    const ev = (o) => new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, o));
    const a = mk(main, '_blank'), plain = mk(main, ''), outside = mk(document.body, '_blank');
    a.dispatchEvent(ev({ ctrlKey: true })); a.dispatchEvent(ev({ metaKey: true })); a.dispatchEvent(ev({ shiftKey: true })); a.dispatchEvent(ev({ button: 1 }));
    plain.dispatchEvent(ev({})); outside.dispatchEvent(ev({}));
    const modifiedOrOutside = seen.slice(); const viewers = document.querySelectorAll('[data-fv]').length;
    seen.length = 0; a.dispatchEvent(ev({})); a.dispatchEvent(ev({}));
    return { modifiedOrOutside, viewers, quick: seen, viewersAfter: document.querySelectorAll('[data-fv]').length };
  });
  expect(out.modifiedOrOutside).toEqual([false, false, false, false, false, false]);   // none was taken by the hub
  expect(out.viewers).toBe(0);
  expect(out.quick).toEqual([true, true]);   // both clicks were taken by the hub, and the second replaces the first viewer
  await expect(page.locator('[data-fv]')).toHaveCount(1);
});
