// Collected on the Round: one dog from its row, or several pups of one litter from the room card. Invented animals only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { unfold } = require('../support/fold-open');

async function seed(page, who) {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate((who) => {
    var area = (CD.areas || []).filter(function (a) { return BLDOccupancy.takesDogs(a, todayLondon(), CD.req || []); })[0];
    if (!area) throw new Error('no cabin');
    window.__area = area.id;
    T['BLD-litter.csv'] = T['BLD-litter.csv'] || [];
    T['BLD-litter.csv'].push({ id: 'lit-t1', dam_subject_id: 'sub-ad', sire_subject_id: '', dob: '2026-09-01', born_on: '2026-09-01' });
    T['BLD-subject.csv'].push(
      { id: 'sub-ad', name: 'Adult A', sex: 'Female', dob: '2020-01-01', kind: 'Breeding Female', neuter_status: 'entire', species: 'dog' },
      { id: 'sub-ya', name: 'Young A', sex: 'Female', dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-t1', species: 'dog' },
      { id: 'sub-yb', name: 'Young B', sex: 'Male', dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-t1', species: 'dog' });
    ['sub-ad', 'sub-ya', 'sub-yb'].forEach(function (id) {
      T['BLD-occupancy.csv'].push({ subject_id: id, area_id: area.id, classification: id === 'sub-ad' ? 'Breeding Bitch' : 'Litter', off_site_kind: '', moved_in: '2026-01-01' });
      T['BLD-subject_status.csv'].push({ subject_id: id, state: 'Active', from_date: '2026-01-01' });
    });
    T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
    T['BLD-species.csv'] = [{ id: 'sp-dog', code: 'dog', common_name: 'Dog', young_word: 'puppy', group_of_young_word: 'litter', active: 'yes' }];
    build(); CD._pups = null; CD._cnt = null;
    window.__gOk = hubGoogleOk; window.__tok = TOKEN;
    if (who === 'staff') { window.hubGoogleOk = function () { return false; }; TOKEN = null; sessionStorage.setItem('cdhub.staff.session', 'pretend-code'); STAFF_MEM = ''; }
    window.__sent = []; window.__many = [];
    window.sinkPost = async function (table, fields) {
      window.__sent.push({ table: table, fields: fields });
      return { ok: true, result: { status: 'saved', id: table + '-new-' + window.__sent.length } };
    };
    window.__fail = {};
    window.sinkSendMany = async function (bodies) {
      window.__many.push(bodies.map(function (b) { return { table: b.table, request_id: b.request_id, fields: b.fields }; }));
      return bodies.map(function (b, i) { return window.__fail[b.fields.subject_id] ? { ok: false, code: 'NETWORK' } : { ok: true, result: { status: 'saved', id: b.table + '-m-' + i } }; });
    };
    go('round');
  }, who || 'owner');
  await unfold(page.locator('#main [data-dog-open="sub-ad"]'));
}

const row = (page, id) => page.locator('#main .drow').filter({ has: page.locator(`[data-dog-open="${id}"]`) }).first();

test('Collected on the Round: a staff code sees neither Collected… nor Collected (several)…, with saving on or off @regression', async ({ page }) => {
  await seed(page, 'staff');
  expect(await page.evaluate(() => actingRole())).toBe('staff');
  await expect(row(page, 'sub-ad').locator('button[data-nothere]')).toBeVisible();
  await expect(page.locator('#main [data-collect]')).toHaveCount(0);
  await expect(page.locator('#main [data-collect-many]')).toHaveCount(0);
  await row(page, 'sub-ad').locator('button[data-dmenu]').click();
  await expect(row(page, 'sub-ad').locator('.dmenu button')).toHaveText(['Move\u2026']);
  await page.evaluate(() => { setOffHere(true); go('round', false); });
  await expect(row(page, 'sub-ad').locator('button[data-nothere]')).toBeVisible();
  await expect(page.locator('#main [data-collect]')).toHaveCount(0);
  await expect(page.locator('#main [data-collect-many]')).toHaveCount(0);
});

test('Collected on the Round: signed in as Owner, in the dog\'s ⋯ menu with saving on or off, opens in the row with Day collected today and no later day @regression', async ({ page }) => {
  await seed(page);
  expect(await page.evaluate(() => actingRole())).toBe('owner');
  await page.evaluate(() => { setOffHere(true); go('round', false); });
  const more = row(page, 'sub-ad').locator('.herebtns button[data-dmenu="sub-ad"]');
  await expect(more).toHaveText('\u22ef');
  await expect(more).toHaveAttribute('aria-label', 'More for Adult A');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, 'sub-ad').locator('button[data-collect]')).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 'sub-ad').locator('button[data-collect]')).toBeVisible();
  await expect(page.locator('#main [data-collect-many]')).toHaveCount(1);
  await page.evaluate(() => { setOffHere(false); go('round', false); });
  const r = row(page, 'sub-ad'), b = r.locator('button[data-collect]');
  await r.locator('button[data-dmenu]').click();
  await expect(r.locator('.dmenu button')).toHaveText(['Collected\u2026', 'Move\u2026']);
  await expect(r.locator('.dmenu button[data-move-dog="sub-ad"]')).toHaveAttribute('data-from', await page.evaluate(() => window.__area));
  await expect(b).toHaveText('Collected\u2026');
  await b.click();
  const today = await page.evaluate(() => todayLondon());
  const dt = r.locator('[data-collected-date]');
  await expect(dt).toHaveValue(today);
  await expect(dt).toHaveAttribute('max', today);
  await expect(r.locator('[data-collected-q]')).toHaveText(/^Record Adult A as collected on .+\?$/);
  await expect(r.locator('[data-collected-yes]')).toHaveText('Confirm');
  await r.locator('[data-collected-no]').click();
  await expect(r.locator('[data-collected-one]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
});

test('Collected on the Round: Confirm sends occupancy_out then subject_status and the dog leaves the Round at once @regression', async ({ page }) => {
  await seed(page);
  const today = await page.evaluate(() => todayLondon());
  const r = row(page, 'sub-ad');
  await r.locator('button[data-dmenu]').click();
  await r.locator('button[data-collect]').click();
  await r.locator('[data-collected-yes]').click();
  await expect.poll(() => page.evaluate(() => window.__sent.map((s) => s.table))).toEqual(['occupancy_out', 'subject_status']);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent[0].fields).toMatchObject({ subject_id: 'sub-ad', off_site_kind: 'sold', classification: 'Collected', moved_in: today });
  expect(sent[1].fields).toMatchObject({ subject_id: 'sub-ad', state: 'Collected', from_date: today });
  await expect(page.locator('#main [data-dog-open="sub-ad"]')).toHaveCount(0);
  await expect(page.locator('#main')).toContainText('Saved: collected on');
  expect(await page.evaluate(() => inCabin(window.__area, todayLondon()).indexOf('sub-ad'))).toBe(-1);
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('article.dc[data-dog="sub-ad"]')).toHaveCount(0);
});

test('Collected (several) on the Round: one list save with fixed ids per pup, the dam left out, a failed pup stays ticked @regression', async ({ page }) => {
  await seed(page);
  const today = await page.evaluate(() => todayLondon());
  await page.evaluate(() => { window.__fail['sub-yb'] = 1; });
  await page.locator(`#main [data-collect-many="${await page.evaluate(() => window.__area)}"]`).click();
  const box = page.locator('#main [data-collected-many]');
  await expect(box.locator('[data-collected-pup]')).toHaveCount(2);
  await expect(box.locator('[data-collected-pup="sub-ad"]')).toHaveCount(0);
  await expect(box.locator('[data-collected-yes]')).toBeDisabled();
  await expect(box.locator('[data-collected-q]')).toHaveText('Select the puppies collected.');
  await box.locator('[data-collected-pup="sub-ya"]').check();
  await box.locator('[data-collected-pup="sub-yb"]').check();
  await expect(box.locator('[data-collected-q]')).toHaveText(/^Record 2 puppies as collected on .+\?$/);
  await box.locator('[data-collected-yes]').click();
  await expect.poll(() => page.evaluate(() => window.__many.length)).toBe(1);
  const many = await page.evaluate(() => window.__many[0]);
  expect(many.map((b) => b.table + ':' + b.fields.subject_id)).toEqual(['occupancy_out:sub-ya', 'subject_status:sub-ya', 'occupancy_out:sub-yb', 'subject_status:sub-yb']);
  expect(many.map((b) => b.request_id)).toEqual(['out', 'status', 'out', 'status'].map((k, i) => 'collected-' + k + '-' + (i < 2 ? 'sub-ya' : 'sub-yb') + '-' + today));
  const again = page.locator('#main [data-collected-many]');
  await expect(again).toContainText('Not saved: Young B.');
  await expect(again.locator('[data-collected-pup="sub-yb"]')).toBeChecked();
  await expect(page.locator('#main [data-dog-open="sub-ya"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
});

test('Presence on the Round drops a dog whose status that day is Collected, Sold or Deceased @regression', async ({ page }) => {
  await seed(page);
  const out = await page.evaluate(() => {
    var a = window.__area, t = todayLondon(), was = inCabin(a, t).slice();
    T['BLD-subject_status.csv'].push({ subject_id: 'sub-ad', state: 'Collected', from_date: t }, { subject_id: 'sub-ya', state: 'Sold', from_date: t }, { subject_id: 'sub-yb', state: 'Deceased', from_date: '2099-01-01' });
    build();
    return { was: was, now: inCabin(a, t) };
  });
  expect(out.was).toEqual(expect.arrayContaining(['sub-ad', 'sub-ya', 'sub-yb']));
  expect(out.now).not.toContain('sub-ad');
  expect(out.now).not.toContain('sub-ya');
  expect(out.now).toContain('sub-yb');
});

test('Collected on the Round drops that dog\'s not-yet-sent Not present mark for that day @regression', async ({ page }) => {
  await seed(page);
  const left = await page.evaluate(() => {
    var t = todayLondon(), at = t + 'T09:00:00Z', mk = function (id, sid, item, when) { return { id: id, body: { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-round_presence-1', subject_id: sid, item: item, happened_at: when } } }; };
    var box = hubList(HUB_BOX); box.push(mk('rq-a', 'sub-ad', 'not here', at), mk('rq-b', 'sub-ya', 'not here', at), mk('rq-c', 'sub-ad', 'not here', '2020-01-01T09:00:00Z'));
    localStorage.setItem(HUB_BOX, JSON.stringify(box));
    return BLDLazy.load(['collected.js']).then(function () {
      if (BLDCollected.page().dropNotHere !== notHereDrop) throw new Error('not wired');
      notHereDrop('sub-ad', t);
      return hubList(HUB_BOX).map(function (x) { return x.id; });
    });
  });
  expect(left).not.toContain('rq-a');
  expect(left).toEqual(expect.arrayContaining(['rq-b', 'rq-c']));
});

test('@regression Collected answered "queued" never says Saved and adds nothing to the page: it says Waiting for approval and the young stay listed', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => {
    window.sinkSendMany = async function (bodies) { window.__many.push(bodies); return bodies.map(function (b, i) { return { ok: true, result: { status: 'queued', id: 'q-' + i } }; }); };
  });
  const area = await page.evaluate(() => window.__area);
  const occ0 = await page.evaluate(() => T['BLD-occupancy.csv'].length);
  await page.locator(`#main [data-collect-many="${area}"]`).click();
  const box = page.locator('#main [data-collected-many]');
  await box.locator('[data-collected-pup="sub-ya"]').check();
  await box.locator('[data-collected-yes]').click();
  await expect(box.locator('[data-collected-msg]')).toHaveText('Waiting for approval.');
  await expect(box).not.toContainText('Saved');
  expect(await page.evaluate(() => T['BLD-occupancy.csv'].length)).toBe(occ0);
  await expect(page.locator('#main [data-dog-open="sub-ya"]').first()).toBeVisible();
  await expect(box.locator('[data-collected-yes]')).toBeDisabled();
});
