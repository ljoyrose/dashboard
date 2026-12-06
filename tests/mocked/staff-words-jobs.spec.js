// Staff species words on the job screens: with no words they read exactly as today; with stored words they use them.
// Pretend rooms, animals, tags and jobs; fake code and fake save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TYPES = [
  J('nails', 'Nails', 'dog', { every_days: '28', group: 'Grooming' }),
  J('ears', 'Ears', 'dog', { every_days: '28', group: 'Grooming' }),
  J('weigh', 'Weigh', 'dog', { asks_amount: 'true', amount_unit: 'kg' }),
  J('clean', 'Room clean', 'area', { every_days: '1' }),
  J('bowls', 'Bowls', 'none', { every_days: '1', site_scope: 'one_line' }),
  J('walk', 'Walk', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' }),
  J('toys', 'Toys', 'none'),
  J('exercise', 'Exercise', 'area', { every_days: '1', site_scope: 'per_dog' }),
  J('report', 'Report', 'optional', { note_label: 'What happened?' })
];
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: TYPES, check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [],
  qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }, { tag: 'ROOMTAG2', kind: 'area', ref_id: 'area-1', active: 'true' }, { tag: 'SITETAG2', kind: 'site', ref_id: 'site', active: 'true' }]
};

async function setup(page, over, net, words) {
  const data = Object.assign({}, TABLES, over || {}), sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }, { key: 'occupancy', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !data[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: data[b.table] || [], tables: data } } });
    }
    sent.push(b);
    if (net && net.down) { b.noSignal = true; return route.abort('internetdisconnected'); }   // no signal: the save never reaches the script
    const site = b.action === 'add_site' && b.fields.dog_ids;
    return route.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ status: 'saved', id: 'clg-' + sent.length }, site ? { saved: 2, left_out: { isolation: 1, no_room: 0, off_site: 0, repeat: 0 } } : {}) } });
  });
  await page.addInitScript(([c, u, w]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    if (w) localStorage.setItem('bld.words', w); else localStorage.removeItem('bld.words');
  }, ['FAKE-CODE-1', SCRIPT, words ? JSON.stringify(words) : '']);
  return sent;
}

async function screens(page, words) {
  await setup(page, null, null, words);
  const out = {};
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await expect(page.locator('#screen')).toContainText(/Move \w+/);
  out.room = await page.locator('#screen').innerText();
  await page.goto('cdhub/staff/#m/jobs');
  await expect(page.locator('#screen')).toContainText(/Due by \w+, room or \w+/);
  out.site = await page.locator('#screen').innerText();
  return out;
}

test('job screens: with no words they read exactly as today @regression @live', async ({ page }) => {
  const s = await screens(page, null);
  for (const t of ['Done: 2 dogs', 'Done: 0 dogs', 'Move dogs']) expect(s.room).toContain(t);
  for (const t of ['Due by dog, room or litter', '2 dogs due, 2 late']) expect(s.site).toContain(t);
});

test('job screens: with stored words only the animal words change @regression', async ({ page, browser, baseURL }) => {
  const plain = await screens(page, null);
  const ctx = await browser.newContext({ baseURL });
  const worded = await screens(await ctx.newPage(), { n: 'Wordx', p: 'wordys', g: 'grp' });
  await ctx.close();
  const swap = (t) => t.replace(/\bdogs\b/g, 'wordys').replace(/\bdog\b/g, 'wordx').replace(/\blitter\b/g, 'grp');
  expect(worded.room).toBe(swap(plain.room));
  expect(worded.site).toBe(swap(plain.site));
  expect(worded.room + worded.site).not.toMatch(/\b(dogs?|litters?)\b/i);
});

async function part2(page, words) {
  const job = J('health_check_all', 'Health check: all', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
  await setup(page, { check_type: TYPES.concat([job]) }, null, words);
  const out = {};
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health_check_all"]');
  const btn = card.locator('button.job-prob').filter({ hasText: /^Check one / });
  out.btn = await btn.innerText(); out.btnLabel = await btn.getAttribute('aria-label');
  await btn.click();
  await card.locator('[data-hc-pick] button').click();
  out.pickMsg = await card.locator('[data-hc-pick] .msg').innerText();
  const sel = card.locator('[data-hc-dog]');
  out.selLabel = await sel.getAttribute('aria-label'); out.selBlank = await sel.locator('option').first().innerText();
  await page.goto('cdhub/staff/#m/report');
  const rep = page.locator('select.inp').filter({ has: page.locator('option', { hasText: /\(optional\)$/ }) }).first();
  out.repLabel = await rep.getAttribute('aria-label'); out.repBlank = await rep.locator('option').first().innerText();
  return out;
}

test('health check and report: with no words they read exactly as today @regression @live', async ({ page }) => {
  expect(await part2(page, null)).toEqual({ btn: 'Check one dog…', btnLabel: 'Check one dog: health check', pickMsg: 'Pick a dog.', selLabel: 'Dog to check', selBlank: 'Pick a dog', repLabel: 'Dog', repBlank: 'Dog (optional)' });
});

test('health check and report: with stored words they use them @regression', async ({ page }) => {
  expect(await part2(page, { n: 'Wordx', p: 'wordys' })).toEqual({ btn: 'Check one wordx…', btnLabel: 'Check one wordx: health check', pickMsg: 'Pick a wordx.', selLabel: 'Wordx to check', selBlank: 'Pick a wordx', repLabel: 'Wordx', repBlank: 'Wordx (optional)' });
});

test('job screens: a save object without words still draws the current text, never a blank screen @regression', async ({ page }) => {
  await setup(page, null, null, null);
  await page.goto('cdhub/staff/#m/jobs');
  await expect(page.locator('#screen')).toContainText('Due by dog, room or litter');
  await page.evaluate(() => { delete StaffPage.ctx.save.w; location.hash = '#s/ROOMTAG2'; });
  await expect(page.getByRole('button', { name: 'Move dogs' })).toBeVisible();
  await expect(page.locator('#screen')).toContainText('Done: 2 dogs');
  await page.evaluate(() => { location.hash = '#m/report'; });
  const rep = page.locator('select.inp').filter({ has: page.locator('option', { hasText: /\(optional\)$/ }) }).first();
  await expect(rep.locator('option').first()).toHaveText('Dog (optional)');
  await expect(rep).toHaveAttribute('aria-label', 'Dog');
});
