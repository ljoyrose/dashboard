// Selected look, default "Colour side line": every selected or open control draws a line (the 3px side line, or a 1px line in
// the other looks), never only bold words. Also: a colour a page sets for its own rows (--v) is not hidden by the house --hc.
// Invented rows only; pretend Google, Drive and save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  d.file('bb-species', 'BLD-species.csv', 'id,code,common_name,young_word,group_of_young_word,active\r\nsp-dog,dog,Dog,puppy,litter,yes\r\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return use(d);
} });
test.use({ viewport: { width: 390, height: 844 } });

async function open(page, hash) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [], switches: [] }) }));
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/#/' + hash);
  await page.locator('#signinbtn').click();
}

/** Runs in the page: does the element draw a visible line (inset side shadow, ::after side line, or outline)? */
function lineOf(sel) {
  const el = document.querySelector(sel);
  if (!el) return 'missing';
  const seen = (c) => c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c);
  const cs = getComputedStyle(el), af = getComputedStyle(el, '::after');
  const shadow = cs.boxShadow && cs.boxShadow !== 'none' && /inset/.test(cs.boxShadow) && seen(cs.boxShadow) && /\b[1-9]\d*(\.\d+)?px 0px 0px/.test(cs.boxShadow);
  const side = parseFloat(af.borderLeftWidth) > 0 && af.borderLeftStyle !== 'none' && seen(af.borderLeftColor);
  const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && seen(cs.outlineColor);
  return shadow || side || outline ? 'line' : 'no line';
}

test('@regression a selected control keeps a line in the default look: day-jobs switch, Filter open, Items filter', async ({ page }) => {
  await open(page, 'items');
  await expect(page.locator('#itmPage')).toBeVisible();
  await page.evaluate(() => {   // the Items page's own filter button, as it draws one, beside a day-jobs switch and an open Filter
    const m = document.getElementById('itmPage'), d = document.createElement('div');
    d.innerHTML = '<button type="button" class="itm-f" id="tIf" aria-pressed="true">Due 1</button><span class="dj-seg" role="group"><button type="button" id="tDj" aria-pressed="true">On</button><button type="button" aria-pressed="false">Off</button></span>'
      + '<button type="button" class="btn fbtn" id="tFb" aria-expanded="true">Filter</button>';
    m.appendChild(d);
  });
  expect(await page.evaluate(lineOf, '#tIf')).toBe('line');
  expect(await page.evaluate(lineOf, '#tDj')).toBe('line');
  expect(await page.evaluate(lineOf, '#tFb')).toBe('line');
});

test('@regression the More menu marks the page you are on with a line', async ({ page }) => {
  await open(page, 'breed/dogs');
  await expect(page.locator('#bbRoot .bb-tabs')).toBeVisible();
  await page.locator('nav.house-tabs [data-house-more]').click();
  const cur = page.locator('nav.house-tabs .house-more > [aria-current="page"]');
  if (!(await cur.count())) {   // the page is a main tab here: mark one More item as current to read its look
    await page.evaluate(() => { const a = document.querySelector('nav.house-tabs .house-more > :is(a, button)'); a.setAttribute('aria-current', 'page'); });
  }
  expect(await page.evaluate(lineOf, 'nav.house-tabs .house-more > [aria-current="page"]')).toBe('line');
});

test('@regression Breed Better: the open tab keeps its line, and a dog row hovers in its own colour, not the house ink', async ({ page }) => {
  await open(page, 'breed/dogs');
  const root = page.locator('#bbRoot');
  await expect(root.locator('.bb-tabs')).toBeVisible();
  expect(await page.evaluate(lineOf, '#bbRoot .bb-tab[aria-current="page"]')).toBe('line');
  const dog = root.locator('.bb-dog[style*="--v"]').first();
  await expect(dog).toBeVisible();
  await dog.hover();
  const got = await dog.evaluate((el) => {
    const probe = document.createElement('span'); probe.style.color = 'var(--v)'; el.appendChild(probe);
    const want = getComputedStyle(probe).color; probe.remove();
    return { outline: getComputedStyle(el).outlineColor, want };
  });
  expect(got.outline).toBe(got.want);
});
