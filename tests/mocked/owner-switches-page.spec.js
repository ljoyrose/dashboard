// Features on/off on the owner page (ApprovePage.html, section=switches), with a pretend google.script.run. The page is
// served by the save script, so here it is loaded as it is and the script's answers are invented. Invented keys only.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', '..', 'cdhub-write', 'apps-script', 'ApprovePage.html'), 'utf8');
const LIST = [
  { key: 'TABLE_ON_score_scheme', label: 'Breed 7: scoring scheme', on: false },
  { key: 'TABLE_ON_check_log', label: 'Checks: ticking a check', on: true },
  { key: 'TABLE_ON_area_reading', label: 'Areas: temperatures', on: true }
];

/** The owner page with a pretend script: each call answers after `delay` ms; `fail` makes ui_switchSet refuse. */
async function open(page, o = {}) {
  // set up before the page's own script runs (an init script does not reach a page set from text)
  const stub = (([list, opt]) => {
    window.__calls = [];
    window.__release = null;
    const answer = {
      ui_pending: () => ({ ok: true, items: [] }),
      ui_switchList: () => ({ ok: true, result: Object.assign({ switches: list }, opt.jobs ? { jobs: opt.jobs } : {}) }),
      ui_trustRenewSet: (on) => ({ ok: true, result: { key: 'HOURLY_FILE_CHECK', label: opt.jobs[0].label, on, changed: true } }),
      ui_tableFields: () => ({ ok: true, result: { tables: opt.fields || [] } }),
      ui_tableSetup: (key) => { window.__setUp = true; return opt.setupFail ? { ok: false, code: 'NOT_SAVED', message: 'Not set up: the change log could not be written.' }
        : opt.fields ? { ok: true, result: { key, ready: true, made: [], message: 'New fields added to Courses: how it repeats, number of doses.' } }
        : { ok: true, result: { key, ready: true, made: ['BLD-x.csv', 'BLD-y.csv'], message: 'Set up: 2 lists made.' } }; },
      ui_switchSet: (key, on) => (opt.notReady && on && !window.__setUp ? { ok: false, code: 'NOT_READY', message: 'This feature isn\'t ready: the list "Feeding: plans" (and 1 more) hasn\'t been set up yet, so it was left off. Select Set up first.' }
        : opt.fail ? { ok: false, code: 'NOT_SAVED', message: 'The change could not be written to the change log, so the feature was left as it was. Try again.' }
        : { ok: true, result: { key, label: list.find((s) => s.key === key).label, on, changed: true } })
    };
    function runner() {
      let ok = null, bad = null;
      const p = new Proxy({}, { get(_, name) {
        if (name === 'withSuccessHandler') return (h) => { ok = h; return p; };
        if (name === 'withFailureHandler') return (h) => { bad = h; return p; };
        return (...a) => {
          window.__calls.push([name, a]);
          const go = () => { try { ok && ok(answer[name] ? answer[name](...a) : { ok: true }); } catch (e) { bad && bad(e); } };
          if (name === 'ui_switchSet' && opt.hold) window.__release = go; else setTimeout(go, 0);
        };
      } });
      return p;
    }
    window.google = { script: { get run() { return runner(); }, url: { getLocation(cb) { cb({ parameter: { section: opt.section || '' }, hash: '' }); } } } };
  }).toString();
  await page.setContent(HTML.replace('<script>', '<script>(' + stub + ')(' + JSON.stringify([LIST, o]) + ');</script>\n<script>'));
}
const row = (page, key) => page.locator('#sw-list .sw[data-sw="' + key + '"]');

test('the switches section opens from its link and lists each feature by its plain name, key underneath @regression', async ({ page }) => {
  await open(page, { section: 'switches' });
  await expect(page.locator('#switches')).toHaveText('Features on/off (owner only)');
  await expect(page.locator('#switches + p.sub')).toContainText('Changes apply from the next save. Reload any open screen to see them.');
  await expect(page.locator('#sw-msg')).toHaveText('2 of 3 on.');
  await expect(page.locator('#sw-list .sw')).toHaveCount(3);
  const r = row(page, 'TABLE_ON_score_scheme');
  await expect(r.locator('b')).toHaveText('Breed 7: scoring scheme');
  await expect(r.locator('small')).toHaveText('TABLE_ON_score_scheme');
  await expect(r.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(row(page, 'TABLE_ON_check_log').getByRole('switch')).toHaveText('\u2713 On');   // on and off differ by more than colour
  // no bright solid buttons (the owner, 8 Dec 2026): the switches and Show features are paper or the pale tint, never a solid fill
  for (const sel of ['#sw-show', '#sw-list [role=switch]']) {
    for (const bg of await page.locator(sel).evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))) {
      const n = bg.match(/[\d.]+/g).map(Number), k = /^color\(srgb/.test(bg) ? 255 : 1;   // rgb(...) or color(srgb 0-1 ...)
      const [r1, g1, b1] = n.slice(0, 3).map((x) => x * k);
      expect(Math.min(r1, g1, b1), sel + ' ' + bg).toBeGreaterThan(200);
    }
  }
  // the owner's rule (8 Dec 2026): no device or industry words in app text
  expect(await page.evaluate(() => ['switches'].map((id) => { const h = document.getElementById(id); let t = h.textContent; for (let e = h.nextElementSibling; e; e = e.nextElementSibling) t += ' ' + e.textContent; return t; }).join(' ')))
    .not.toMatch(/\b(dogs?|puppy|puppies|kennel|litters?|phones?|mobile|tablet|laptop|hub)\b/i);
  await page.locator('#sw-find').fill('breed');
  await expect(page.locator('#sw-list .sw:visible')).toHaveCount(1);
});

test('turning a feature off asks first; it shows off only once the script has saved it', async ({ page }) => {
  await open(page, { section: 'switches', hold: true });
  const r = row(page, 'TABLE_ON_check_log'), b = r.getByRole('switch');
  page.once('dialog', (d) => { expect(d.message()).toContain('Nobody can save this until you turn it back on.'); d.dismiss(); });
  await b.click();
  await expect(b).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'ui_switchSet').length)).toBe(0);
  page.once('dialog', (d) => d.accept());
  await b.click();
  await expect(r.locator('.msg')).toHaveText('Saving...');
  await expect(b).toBeDisabled();
  await expect(b).toHaveAttribute('aria-checked', 'true');   // not yet: the script has not answered
  await page.evaluate(() => window.__release());
  await expect(b).toHaveAttribute('aria-checked', 'false');
  await expect(b).toHaveText('Off');
  await expect(r.locator('.msg')).toHaveText('Off. Applies from the next save.');
  await expect(page.locator('#sw-msg')).toHaveText('1 of 3 on.');
  expect(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'ui_switchSet').map((c) => c[1]))).toEqual([['TABLE_ON_check_log', false]]);
});

test('turning a feature on needs no question; a refusal leaves it as it was and says why', async ({ page }) => {
  await open(page, { section: 'switches', fail: true });
  let asked = false;
  page.on('dialog', (d) => { asked = true; d.dismiss(); });
  const r = row(page, 'TABLE_ON_score_scheme'), b = r.getByRole('switch');
  await b.click();
  await expect(r.locator('.msg')).toContainText('left as it was');
  await expect(b).toHaveAttribute('aria-checked', 'false');
  await expect(b).toBeEnabled();
  expect(asked).toBe(false);
});

test('without the switches link the section waits for Show features', async ({ page }) => {
  await open(page, {});
  await expect(page.locator('#sw-list')).toBeHidden();
  await page.locator('#sw-show').click();
  await expect(page.locator('#sw-list .sw')).toHaveCount(3);
});

test('a per-row action goes in the row\'s own slot, as a house button that waits for its answer', async ({ page }) => {
  await open(page, { section: 'switches' });
  await expect(page.locator('#sw-list .sw')).toHaveCount(3);
  await page.evaluate(() => { window.__pressed = 0; swAction('TABLE_ON_check_log', 'Set up', (b, msg, done) => { window.__pressed++; msg.textContent = 'Working...'; window.__done = done; }); });
  const b = row(page, 'TABLE_ON_check_log').locator('.sw-acts button');
  await expect(b).toHaveText('Set up');
  await expect(b).toHaveClass(/sw-btn/);
  await b.click();
  await expect(b).toBeDisabled();
  await page.evaluate(() => window.__done());
  await expect(b).toBeEnabled();
  expect(await page.evaluate(() => window.__pressed)).toBe(1);
  expect(await page.evaluate(() => swAction('TABLE_ON_nope', 'x', () => {}))).toBe(null);
});

test('a feature that is not ready gets a Set up button; Set up makes its lists, then the feature turns on @regression', async ({ page }) => {
  await open(page, { section: 'switches', notReady: true });
  const r = row(page, 'TABLE_ON_score_scheme'), b = r.getByRole('switch');
  await expect(r.locator('.sw-acts button')).toHaveCount(0);
  await b.click();
  await expect(r.locator('.msg')).toContainText('Select Set up first.');
  await expect(b).toHaveAttribute('aria-checked', 'false');
  const su = r.locator('.sw-acts button');
  await expect(su).toHaveText('Set up');
  await b.click();   // a second refusal adds no second button
  await expect(r.locator('.sw-acts button')).toHaveCount(1);
  await su.click();
  await expect(b).toHaveAttribute('aria-checked', 'true');
  await expect(r.locator('.msg')).toHaveText('On. Applies from the next save.');
  await expect(r.locator('.sw-acts button')).toHaveCount(0);   // done: no button left behind
  expect(await page.evaluate(() => window.__calls.map((c) => c[0] + ' ' + c[1][0] + (c[1].length > 1 ? ' ' + c[1][1] : '')).filter((c) => /^ui_(switchSet|tableSetup)/.test(c))))
    .toEqual(['ui_switchSet TABLE_ON_score_scheme true', 'ui_switchSet TABLE_ON_score_scheme true', 'ui_tableSetup TABLE_ON_score_scheme', 'ui_switchSet TABLE_ON_score_scheme true']);
});

test('a Set up that fails says why and its button stays, ready to try again', async ({ page }) => {
  await open(page, { section: 'switches', notReady: true, setupFail: true });
  const r = row(page, 'TABLE_ON_score_scheme');
  await r.getByRole('switch').click();
  const su = r.locator('.sw-acts button');
  await su.click();
  await expect(r.locator('.msg')).toHaveText('Not set up: the change log could not be written.');
  await expect(su).toBeEnabled();
  await expect(r.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
});

test('a list made before newer fields gets one Add new fields button; it adds them through Set up and then reads up to date @regression', async ({ page }) => {
  const fields = [{ key: 'TABLE_ON_area_reading', state: 'add', add: ['repeat', 'doses'] }, { key: 'TABLE_ON_check_log', state: 'odd' }];
  await open(page, { section: 'switches', fields });
  const r = row(page, 'TABLE_ON_area_reading'), b = r.getByRole('button', { name: 'Add new fields' });
  await expect(b).toHaveCount(1);
  await expect(row(page, 'TABLE_ON_score_scheme').getByRole('button', { name: 'Add new fields' })).toHaveCount(0);
  await expect(row(page, 'TABLE_ON_check_log').getByRole('button', { name: 'Add new fields' })).toHaveCount(0);
  await expect(row(page, 'TABLE_ON_check_log').locator('.msg')).toHaveText('This list has columns this page does not expect, so new fields cannot be added here.');
  const bg = await b.evaluate((e) => getComputedStyle(e).backgroundColor), n = bg.match(/[\d.]+/g).map(Number), k = /^color\(srgb/.test(bg) ? 255 : 1;
  expect(Math.min(...n.slice(0, 3).map((x) => x * k)), 'no solid fill: ' + bg).toBeGreaterThan(200);
  await b.click();
  await expect(r.locator('.msg')).toHaveText('New fields added to Courses: how it repeats, number of doses. Up to date.');
  await expect(b).toHaveCount(0);
  const calls = await page.evaluate(() => window.__calls.map((c) => c[0] + ':' + (c[1][0] || '')));
  expect(calls.filter((c) => c.startsWith('ui_tableFields')).length).toBe(1);
  expect(calls).toContain('ui_tableSetup:TABLE_ON_area_reading');
  await expect(row(page, 'TABLE_ON_area_reading').getByRole('switch')).toHaveAttribute('aria-checked', 'true');   // the switch itself is not touched
  expect(await r.textContent()).not.toMatch(/\b(dogs?|puppy|puppies|kennel|litters?|phones?|mobile|tablet|laptop|hub)\b/i);
});

test('Add new fields that fails says why and can be tried again', async ({ page }) => {
  await open(page, { section: 'switches', fields: [{ key: 'TABLE_ON_area_reading', state: 'add', add: ['doses'] }], setupFail: true });
  const r = row(page, 'TABLE_ON_area_reading'), b = r.getByRole('button', { name: 'Add new fields' });
  await b.click();
  await expect(r.locator('.msg')).toHaveText('Not set up: the change log could not be written.');
  await expect(b).toBeEnabled();
});

// 1.5.59 (9 Dec 2026, overseer): the hourly file check is one row under the features, with its plain hint in place of a
// key, not counted among the features, and Off needs no "nobody can save" question.
test('the hourly file check shows as its own row with a plain hint and turns on and off @regression', async ({ page }) => {
  const JOB = { key: 'HOURLY_FILE_CHECK', label: 'Quick first save after a quiet spell (hourly check)', hint: 'Checks every hour where each list is kept, so the first save after a quiet spell doesn\'t wait. Uses about 6 minutes of script time a day.', on: false };
  await open(page, { section: 'switches', jobs: [JOB] });
  await expect(page.locator('#sw-msg')).toHaveText('2 of 3 on.');   // the features only
  const r = page.locator('#sw-jobs .sw[data-sw="HOURLY_FILE_CHECK"]'), b = r.getByRole('switch');
  await expect(r.locator('b')).toHaveText(JOB.label);
  await expect(r.locator('small')).toHaveText(JOB.hint);
  await expect(b).toHaveAttribute('aria-checked', 'false');
  await b.click();
  await expect(b).toHaveAttribute('aria-checked', 'true');
  await expect(r.locator('.msg')).toHaveText('On.');
  let asked = false; page.on('dialog', (d) => { asked = true; d.accept(); });
  await b.click();
  await expect(b).toHaveAttribute('aria-checked', 'false');
  expect(asked).toBe(false);
  expect(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'ui_trustRenewSet').map((c) => c[1][0]))).toEqual([true, false]);
  expect(await page.evaluate(() => window.__calls.some((c) => c[0] === 'ui_switchSet'))).toBe(false);
  await expect(page.locator('#sw-msg')).toHaveText('2 of 3 on.');
  expect(await r.textContent()).not.toMatch(/\b(tap|phones?|mobile|tablet|laptop|hub|trigger|admin\w+)\b/i);
});
