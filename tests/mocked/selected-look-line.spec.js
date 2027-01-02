// Selected look: with no choice, hover is the pale
// grey fill plus a 1px quiet grey line and selected is that fill plus the same 1px quiet grey line, never ink, never purple. Colour side line and Colour line apply only when a person picks them;
// the old saved "line" and "soft" mean the grey default. In every look a selected or open control draws a line, never only bold words. Also: a colour a page sets for its own rows (--v) is not hidden by the house --hc.
// Invented rows only; pretend Google, Drive and save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { openDevice } = require('../support/fold-open');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  d.file('bb-species', 'BLD-species.csv', 'id,code,common_name,young_word,group_of_young_word,active\r\nsp-dog,dog,Dog,puppy,litter,yes\r\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return use(d);
} });
test.use({ viewport: { width: 390, height: 844 } });

async function open(page, hash, sel) {
  if (sel !== undefined) await page.addInitScript((v) => localStorage.setItem('dash-look', JSON.stringify({ sel: v })), sel);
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

for (const [look, sel] of [['the grey default', undefined], ['Colour side line', 'side'], ['Colour line', 'cline']]) {
test(`@regression a selected control keeps a line in ${look}: day-jobs switch, Filter open, Items filter`, async ({ page }) => {
  await open(page, 'items', sel);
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

test(`@regression the More menu marks the page you are on with a line, in ${look}`, async ({ page }) => {
  await open(page, 'breed/dogs', sel);
  await expect(page.locator('#bbRoot .bb-tabs')).toBeVisible();
  await page.locator('nav.house-tabs [data-house-more]').click();
  const cur = page.locator('nav.house-tabs .house-more > [aria-current="page"]');
  if (!(await cur.count())) {   // the page is a main tab here: mark one More item as current to read its look
    await page.evaluate(() => { const a = document.querySelector('nav.house-tabs .house-more > :is(a, button)'); a.setAttribute('aria-current', 'page'); });
  }
  expect(await page.evaluate(lineOf, 'nav.house-tabs .house-more > [aria-current="page"]')).toBe('line');
});
}

test('@regression Breed Better: the open tab keeps its line, and a dog row hovers in its own colour, not the house ink', async ({ page }) => {
  await open(page, 'breed/dogs');
  const root = page.locator('#bbRoot');
  await expect(root.locator('.bb-tabs')).toBeVisible();
  const barW = (sel) => page.evaluate((q) => parseFloat(getComputedStyle(document.querySelector(q)).width), sel);   // the selected tab's line is its short bar, widened
  await expect.poll(async () => (await barW('#bbRoot .bb-tab[aria-current="page"] .bar')) > (await barW('#bbRoot .bb-tab:not([aria-current="page"]) .bar'))).toBe(true);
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

/** Runs in the page: what a .btn draws selected and on hover, beside the house ink and the purple tokens. */
async function looks(page) {
  await page.evaluate(() => {
    const d = document.createElement('div');   // the house rule itself: outside the hub's own #main button rule (it keeps the card fill there)
    d.setAttribute('data-slot', '7');   // inside the Ideas section, whose colour is purple
    d.innerHTML = '<button type="button" class="btn" id="tSel" aria-pressed="true">On</button> <button type="button" class="btn" id="tHov">Plain</button>';
    document.body.prepend(d);
  });
  await page.locator('#tHov').hover();
  return page.evaluate(() => {
    const col = (v) => { const p = document.createElement('span'); p.style.color = v; document.getElementById('main').appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
    const a = getComputedStyle(document.getElementById('tSel')), h = getComputedStyle(document.getElementById('tHov')), af = getComputedStyle(document.getElementById('tSel'), '::after');
    const seen = (st, w, c) => st !== 'none' && parseFloat(w) > 0 && !/rgba\(0, 0, 0, 0\)|transparent/.test(c);
    return {
      cls: document.documentElement.className, card: col('var(--card)'), grey: col('var(--hov-grey)'), press: col('var(--house-press)'), selBd: col('var(--sel-bd)'), hovL: col('var(--hov-line)'),
      bad: [col('var(--ink)'), col('var(--ljr-7)'), col('var(--ljr-7-text)'), '#76459E', '#A570D1'].map((x) => x[0] === '#' ? col(x) : x),
      selBg: a.backgroundColor, selLine: seen(a.outlineStyle, a.outlineWidth, a.outlineColor) ? a.outlineColor : '',
      side: seen(af.borderLeftStyle, af.borderLeftWidth, af.borderLeftColor) ? af.borderLeftColor : '',
      hovBg: h.backgroundColor, hovLine: seen(h.outlineStyle, h.outlineWidth, h.outlineColor) ? h.outlineColor : '',
    };
  });
}

for (const [what, sel] of [['nothing saved', undefined], ['Calm', 'calm'], ['the old "line"', 'line'], ['the old "soft"', 'soft']]) {
  test(`@regression grey by default (${what}): hover is the grey fill and a thin quiet grey line; selected the grey fill and a quiet grey line, never ink or purple`, async ({ page }) => {
    await open(page, 'items', sel);
    await expect(page.locator('#itmPage')).toBeVisible();
    const d = await looks(page);
    expect(d.cls).not.toMatch(/\bsel-(side|line)\b/);
    expect(d.hovBg).toBe(d.grey);
    expect(d.hovLine).toBe(d.hovL);
    expect(d.selBg).toBe(d.grey);
    expect(d.selLine).toBe(d.selBd);
    expect(await page.evaluate(() => { const p = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; }; return [p('var(--sel-bd)') === p('color-mix(in srgb, var(--house-muted) 75%, var(--house-card))'), p('var(--hov-line)') === p('color-mix(in srgb, var(--house-muted) 28%, var(--house-card))')]; }), 'selected 75% and pointing 28% of muted into card').toEqual([true, true]);
    expect(d.side).toBe('');
    for (const c of d.bad) { expect(d.selLine).not.toBe(c); expect(d.hovLine).not.toBe(c); }
  });
}

test('@regression Colour side line applies only when picked', async ({ page }) => {
  await open(page, 'items', 'side');
  await expect(page.locator('#itmPage')).toBeVisible();
  const d = await looks(page);
  expect(d.cls).toMatch(/\bsel-side\b/);
  expect(d.selBg).toBe(d.card);
  expect(d.side).not.toBe('');
  expect(d.hovLine).not.toBe('');
  expect(d.hovLine, 'the section colour, not the quiet grey').not.toBe(d.press);
});

test('@regression Colour line applies only when picked', async ({ page }) => {
  await open(page, 'items', 'cline');
  await expect(page.locator('#itmPage')).toBeVisible();
  const d = await looks(page);
  expect(d.cls).toMatch(/\bsel-line\b/);
  expect(d.cls).not.toMatch(/\bsel-side\b/);
  expect(d.selBg).toBe(d.card);
  expect(d.selLine).not.toBe('');
  expect(d.side).toBe('');
});

test('@regression the Look menu lists Calm first, then Colour side line, then Colour line', async ({ page }) => {
  await open(page, 'items');
  await expect(page.locator('#itmPage')).toBeVisible();
  await openDevice(page);
  await page.locator('#devicePanel').getByRole('button', { name: 'Look', exact: true }).click();
  const g = page.locator('#devicePanel [role="dialog"][aria-label="Look"]').getByRole('group', { name: 'Selected' });
  await expect(g.getByRole('button')).toHaveText(['Calm', 'Colour side line', 'Colour line']);
  await expect(g.getByRole('button', { name: 'Calm', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

for (const [cool, dark] of [[false, false], [false, true], [true, false], [true, true]]) {
  test(`@regression the selected line reads 3 to 1 or more on the card, the page and its own fill in the ${cool ? 'cool' : 'warm'} ${dark ? 'dark' : 'light'} look`, async ({ page }) => {
    await page.goto('cdhub/');
    const r = await page.evaluate(([c, d]) => {
      const h = document.documentElement;
      h.classList.toggle('look-cool', c);
      h.setAttribute('data-theme', d ? 'dark' : 'light');
      const rgb = (v, prop) => { const s = document.createElement('span'); s.style[prop] = v; document.body.appendChild(s); const cv = document.createElement('canvas').getContext('2d'); cv.fillStyle = '#000'; cv.fillStyle = getComputedStyle(s)[prop]; s.remove(); cv.fillRect(0, 0, 1, 1); return Array.from(cv.getImageData(0, 0, 1, 1).data).slice(0, 3); };
      const lum = (a) => { const v = a.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const line = rgb('var(--sel-bd)', 'color');
      return [cr(line, rgb('var(--card)', 'backgroundColor')), cr(line, rgb('var(--paper)', 'backgroundColor')), cr(line, rgb('var(--sel-fill)', 'backgroundColor'))];
    }, [cool, dark]);
    for (const [i, where] of ['card', 'page', 'own fill'].entries()) expect(r[i], where).toBeGreaterThanOrEqual(3);
  });
}
