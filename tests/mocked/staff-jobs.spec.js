// Job screen on the staff page. Pretend rooms, dogs, tags and jobs; fake code and fake save address only.
const { test, expect } = require('../support/test');
const { pinTestDay } = require('../support/test-day');
const { londonDay } = require('../support/london-day');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED/] });   // the no-signal test cuts sends off on purpose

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

async function setup(page, over, net) {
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
    if (b.action === 'add_many') return route.fulfill({ headers: CORS, json: { ok: true, result: { items: b.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-' + sent.length + '-' + i } })) } } });   // a list save: one answer per item
    const site = b.action === 'add_site' && b.fields.dog_ids;
    return route.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ status: 'saved', id: 'clg-' + sent.length }, site ? { saved: 2, left_out: { isolation: 1, no_room: 0, off_site: 0, repeat: 0 } } : {}) } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return sent;
}

test('a dog scan shows that dog\'s jobs, groups them, and one tap saves as scanned @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  await expect(page.locator('[data-job="clean"]')).toHaveCount(0);
  await page.locator('[data-group="Grooming"]').click();
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect(page.locator('[data-job="nails"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(page.getByRole('button', { name: 'Done: Nails' })).toHaveClass(/is-done/);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-nails', subject_id: 'dog-1', outcome: 'ok', how_recorded: 'scanned' } });
  await expect(page.locator('[data-job="nails"] .ds')).toHaveText(/^Next \d{1,2} [A-Z][a-z]{2} \d{4}$/);   // date: "2 Mar 2026"
});

/* Lists kept on the phone (the owner 1 Dec 2026, answer A): rooms, thermometers and tags show at once when the page is
   opened again, a fresh read still runs every time and replaces the kept copy (a removed tag or retired room drops
   off), and the staff code is never stored with them. */
test('room, thermometer and tag lists are kept on the phone: a reopened page shows at once, and a fresh read replaces the copy @regression @live', async ({ page }) => {
  await setup(page);
  let slow = false, tagReads = 0;
  await page.route(SCRIPT, async (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : null;
    if (!b || b.action !== 'read' || b.table !== 'qr_tag') return route.fallback();
    tagReads++;
    if (!slow) return route.fallback();
    await new Promise((r) => setTimeout(r, 4000));   // a poor signal: the fresh read takes 4 s
    return route.fulfill({ headers: CORS, json: { ok: true, result: { table: 'qr_tag', fields: ['tag', 'kind', 'ref_id', 'active'], rows: TABLES.qr_tag.filter((t) => t.tag !== 'ROOMTAG2'), count: 2 } } });
  });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  const keptCopy = () => page.evaluate(() => localStorage.getItem('bld.lists.v1.qr_tag') || '');
  await expect.poll(keptCopy).toContain('ROOMTAG2');
  expect(await keptCopy()).not.toContain('FAKE-CODE-1');
  slow = true;
  const before = tagReads;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible({ timeout: 2500 });   // from the phone copy, before the 4 s read
  await expect.poll(() => tagReads).toBeGreaterThan(before);   // the fresh read still went out
  await expect.poll(keptCopy, { timeout: 8000 }).not.toContain('ROOMTAG2');   // and replaced the copy
  expect(await keptCopy()).toContain('DOG2TAG2');
});

test('a job that asks for an amount opens its field first; a problem needs a note', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  expect(sent).toHaveLength(0);
  await page.locator('[data-job="weigh"]').getByLabel('Amount (kg)').fill('21.5');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields.amount).toBe('21.5');
  const card = page.locator('[data-job="ears"]');
  await page.locator('[data-group="Grooming"]').click();
  await expect(page.getByRole('button', { name: 'Problem: Ears' })).toHaveText('Problem/Note?');
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  await expect(card.getByLabel('Note')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Not done' })).toBeVisible();
  await card.getByRole('button', { name: 'Concern' }).click();
  await expect(card.locator('.done-line.bad')).toContainText('Say briefly');
  await card.getByRole('button', { name: 'Not done' }).click();
  await expect(card.locator('.done-line.bad')).toContainText('Say briefly');
  expect(sent).toHaveLength(1);
});

test('a room scan shows room jobs, with Move dogs a tap away', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await expect(page.locator('[data-job="clean"]')).toBeVisible();
  await page.getByRole('button', { name: 'Move dogs' }).click();
  await expect(page.getByText('Scan a dog card to open it')).toBeVisible();
});

test('while a room is being filled, a scan keeps moving dogs', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => localStorage.setItem('bld.move.room', JSON.stringify({ areaId: 'area-1', label: 'R1', at: Date.now(), added: [] })));
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-job]')).toHaveCount(0);
  await expect(page.locator('#screen')).toContainText('R1');
});

test('no job rows yet: a scan goes to Move dogs as before', async ({ page }) => {
  await setup(page, { check_type: [] });
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await expect(page.getByText('Scan a dog card to open it')).toBeVisible();
});

test('site code: only what is due, bowls one line, a dog job lists every dog ticked and sends them @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-job="toys"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Yes, done: Bowls' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].action).toBe('add_site');
  expect(sent[0].fields.dog_ids).toBeUndefined();
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  const walk = page.locator('[data-job="walk"]');
  await expect(walk.getByRole('checkbox')).toHaveCount(2);
  await expect(walk.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect(walk.getByText('Tick a dog.')).toBeVisible();
  expect(sent).toHaveLength(1);
  await walk.getByRole('button', { name: 'Select all' }).click();
  await expect(walk.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect(page.getByText('Left out: 1.')).toBeVisible();
  await expect(page.locator('[data-job="walk"] .done-line')).toContainText('2 of 2 dogs');
  expect(sent[1].fields.dog_ids).toBe('dog-1|dog-2');
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.locator('[data-job="toys"]')).toBeVisible();
});

test('Problem (was Report) is on every screen and carries the dog just scanned', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  await page.locator('#tabs').getByRole('button', { name: 'Problem' }).click();
  await expect(page.getByLabel('Dog')).toHaveValue('dog-1');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Say what happened.')).toBeVisible();
  await page.getByLabel('What happened?').fill('Pretend note');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('✓ Sent')).toBeVisible();
  expect(sent[0]).toMatchObject({ action: 'add', fields: { check_type_id: 'cty-report', subject_id: 'dog-1', outcome: 'recorded', note: 'Pretend note' } });
});

test('Problem: the kinds are the owner\'s rows with target optional, with no fixed key; several kinds give a picker', async ({ page }) => {
  const types = TYPES.filter((t) => t.type_key !== 'report').concat([J('incident', 'Pretend incident', 'optional', { note_label: 'What happened?' }), J('accident', 'Pretend accident', 'optional', { note_label: 'Who was hurt?' })]);
  const sent = await setup(page, { check_type: types });
  await page.goto('cdhub/staff/#m/report');
  const kind = page.getByLabel('Kind');
  await expect(kind.locator('option:not([disabled])')).toHaveText(['Pretend accident', 'Pretend incident']);
  await kind.selectOption({ label: 'Pretend incident' });
  await expect(page.getByRole('heading', { name: 'Pretend incident' })).toBeVisible();
  await kind.selectOption({ label: 'Pretend accident' });
  await page.getByLabel('Who was hurt?').fill('Pretend line');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('✓ Sent')).toBeVisible();
  expect(sent[0].fields).toMatchObject({ check_type_id: 'cty-accident', note: 'Pretend line', outcome: 'recorded' });
});

test('jobs: daily first, then less often (a group by its most frequent job), as needed last; A-Z within, whatever is late', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-group="Grooming"]')).toBeVisible();
  await expect(page.locator('.job .nm')).toHaveText(['Walk', 'Grooming', 'Weigh']);
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('.job .nm')).toHaveText(['Bowls', 'Walk']);
});

test('a room job about dogs lists the room\'s dogs ticked and saves only those left ticked', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const card = page.locator('[data-job="exercise"]');
  await expect(card.getByRole('checkbox')).toHaveCount(2);
  await card.getByRole('checkbox', { name: 'Pretend B' }).uncheck();
  await expect(card.locator('[data-ticks-done]')).toHaveText('Done: 1 dog');
  await card.getByRole('button', { name: 'Done: Exercise' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].action).toBe('add_site');
  expect(sent[0].fields.dog_ids).toBe('dog-1');
  expect(sent[0].fields.area_id).toBe('area-1');
  expect(sent[0].fields.how_recorded).toBe('scanned');
});

test('a room scan shows who is in the room now; a name opens that dog\'s jobs', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const here = page.locator('[data-k="here"]');
  await expect(here.locator('h3')).toHaveText('Here now');
  await expect(here.locator('.chip')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Move dogs' })).toBeVisible();
  const tagged = here.locator('button.chip').first();
  await expect(tagged).toBeVisible();
  await tagged.click();
  await expect(page).toHaveURL(/#s\/[A-Z2-9]+$/);
  await expect(page.locator('[data-k="here"]')).toHaveCount(0);   // a dog screen has no room list
});

test('a scanned room has a Temperature button that opens the temperature screen', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await page.getByRole('button', { name: 'Move dogs' }).click();
  await page.getByRole('button', { name: 'Temperature' }).click();
  await expect(page).toHaveURL(/#m\/temperature$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bld.move.room')).areaId)).toBe('area-1');
});

test('a thermometer scan opens the temperature round at that thermometer, and saves nothing', async ({ page }) => {
  const sent = await setup(page, { qr_tag: TABLES.qr_tag.concat([{ tag: 'THERMO23', kind: 'thermometer', ref_id: 'thm-1', active: 'true' }]) });
  await page.goto('cdhub/staff/#s/THERMO23');
  await expect(page).toHaveURL(/#m\/temperature$/);
  const t = await page.evaluate(() => JSON.parse(localStorage.getItem('bld.temp.thermometer')));
  expect(t.thermometerId).toBe('thm-1');
  expect(Math.abs(Date.now() - t.at)).toBeLessThan(60000);
  expect(sent).toHaveLength(0);
});

test('a litter code opens that litter\'s jobs and saves against the litter', async ({ page }) => {
  const sent = await setup(page, {
    check_type: TYPES.concat([J('socialise', 'Socialisation', 'litter', { every_days: '1' })]),
    litter: [{ id: 'lit-1', dam_subject_id: 'dog-1' }],
    qr_tag: TABLES.qr_tag.concat([{ tag: 'LITTAG22', kind: 'litter', ref_id: 'lit-1', active: 'true' }])
  });
  await page.goto('cdhub/staff/#s/LITTAG22');
  await expect(page.getByRole('heading', { name: 'Litter of Pretend A' })).toBeVisible();
  await expect(page.locator('[data-job]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Done: Socialisation' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add', fields: { check_type_id: 'cty-socialise', litter_id: 'lit-1', outcome: 'ok', how_recorded: 'scanned' } });
  expect(sent[0].fields.subject_id).toBeUndefined();
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-job="socialise"]')).toHaveCount(0);
});

test('a socialisation job still gets its goal chips: soc-plan.js is fetched for it, not with the page (16 Dec 2026)', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (/\/soc-plan\.js(\?|$)/.test(r.url())) asked.push(r.url()); });
  await setup(page, {
    check_type: TYPES.concat([J('socialisation', 'Socialisation', 'litter', { every_days: '1' })]),
    litter: [{ id: 'lit-1', dam_subject_id: 'dog-1' }],
    qr_tag: TABLES.qr_tag.concat([{ tag: 'LITTAG22', kind: 'litter', ref_id: 'lit-1', active: 'true' }])
  });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-job]').first()).toBeVisible();
  expect(asked, 'no socialisation job on this list: not fetched').toEqual([]);
  await page.goto('cdhub/staff/#s/LITTAG22');
  const what = page.getByRole('button', { name: 'What we did: Socialisation' });
  await expect(what).toBeVisible();
  expect(asked).toHaveLength(1);
  await what.click();
  const chips = page.locator('[data-job="socialisation"] [data-soc-goal]');
  await expect(chips).toHaveCount(8);
  await chips.first().click();
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
});

test('a plan activity saved today does not show the socialisation card as done @regression', async ({ page }) => {
  const now = new Date().toISOString();
  await setup(page, {
    check_type: TYPES.concat([J('socialisation', 'Socialisation', 'litter', { every_days: '1' })]),
    check_log: [{ id: 'clg-act', check_type_id: 'cty-socialisation', litter_id: 'lit-1', item: '[activity] Car ride', outcome: 'ok', happened_at: now, taken_at: now, taken_by: 'Staff' }],
    litter: [{ id: 'lit-1', dam_subject_id: 'dog-1' }],
    qr_tag: TABLES.qr_tag.concat([{ tag: 'LITTAG22', kind: 'litter', ref_id: 'lit-1', active: 'true' }])
  });
  await page.goto('cdhub/staff/#s/LITTAG22');
  const card = page.locator('[data-job="socialisation"]');
  await expect(card.getByRole('button', { name: 'Done: Socialisation' })).toBeVisible();
  await expect(card.locator(':scope > .done-line')).toHaveCount(0);   // the activity is extra detail; today's tick is still to do
});

test('puppy weights are due by the litter\'s age from the owner\'s by-age row', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const ago = (n) => new Date(Date.parse(today + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  await setup(page, {
    check_type: TYPES.concat([J('pup_weights', 'Puppy weights', 'litter')]),
    breeding_rule: [{ id: 'r-a', rule_key: 'job.by_age.pup_weights', value: '0-6:1|7-27:7|42|70', effective_from: '2026-01-01', to_date: '', source: 'test' }],
    litter: [{ id: 'lit-1', dam_subject_id: 'dog-1', dob: ago(3) }],
    qr_tag: TABLES.qr_tag.concat([{ tag: 'LITTAG22', kind: 'litter', ref_id: 'lit-1', active: 'true' }])
  });
  await page.goto('cdhub/staff/#s/LITTAG22');
  await expect(page.locator('[data-job="pup_weights"]')).toContainText('Due today');
});

test('a litter code with no litter jobs goes on to Move dogs as before', async ({ page }) => {
  await setup(page, { litter: [{ id: 'lit-1', dam_subject_id: 'dog-1' }], qr_tag: TABLES.qr_tag.concat([{ tag: 'LITTAG22', kind: 'litter', ref_id: 'lit-1', active: 'true' }]) });
  await page.goto('cdhub/staff/#s/LITTAG22');
  await expect(page.locator('[data-job]')).toHaveCount(0);
  await expect(page.getByText('Scan a room sign first')).toBeVisible();
});

test('a whole-site clean ticks each room\'s daily clean, but never an isolation room', async ({ page }) => {
  const types = TYPES.concat([J('site_clean', 'Whole site cleaned', 'none', { every_days: '1', site_scope: 'one_line', includes: 'clean', not_in_areas: 'area-iso' })]);
  const today = londonDay(0);
  const log = { id: 'clg-9', check_type_id: 'cty-site_clean', outcome: 'ok', how_recorded: 'site_tap', taken_at: today + 'T09:00:00Z' };
  const over = {
    check_type: types, check_log: [log], area: [{ id: 'area-1', code: 'R1' }, { id: 'area-iso', code: 'R2' }],
    qr_tag: TABLES.qr_tag.concat([{ tag: 'ISOTAG22', kind: 'area', ref_id: 'area-iso', active: 'true' }])
  };
  await setup(page, over);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await expect(page.locator('[data-job="clean"] .ds')).toContainText('Whole site cleaned');
  await expect(page.locator('[data-job="clean"] .ds')).toContainText('Next');
  await page.goto('cdhub/staff/#s/ISOTAG22');
  await expect(page.locator('[data-job="clean"] .ds')).toHaveText('Due');
});

test('a job with form questions opens its form, needs the required answers, and sends them with the record', async ({ page }) => {
  const F = (field_key, label, kind, extra) => Object.assign({ id: 'cfd-' + field_key, type_key: 'weigh', field_key, label, kind, required: 'false', sort: '', active: 'true', effective_from: '2026-01-01' }, extra || {});
  const sent = await setup(page, { check_field: [
    F('stool', 'Stool', 'choice', { choices: 'Normal|Loose', required: 'true', sort: '1' }),
    F('eating', 'Eating well', 'yesno', { sort: '2' }),
    F('old', 'Old question', 'text', { active: 'false' }),
    F('walk', 'Walk', 'text', { type_key: 'walk' })
  ] });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-job="weigh"]');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await expect(card.locator('[data-field]')).toHaveCount(2);
  await expect(card.locator('[data-field="old"]')).toHaveCount(0);
  await card.getByLabel('Amount (kg)').fill('21.5');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await expect(card.getByText('This is needed: Stool.')).toBeVisible();
  expect(sent).toHaveLength(0);
  await card.getByLabel('Stool').selectOption('Loose');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].action).toBe('add');
  expect(sent[0].values).toEqual({ stool: 'Loose' });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect(page.locator('[data-job="walk"] [data-field]')).toHaveCount(0);
  await page.locator('[data-job="walk"]').getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].values).toBeUndefined();
});

test('a room job set for one room only shows on that room\'s scan', async ({ page }) => {
  await setup(page, { check_type: TYPES.concat([J('iso_clean', 'Isolation clean', 'area', { every_days: '1', only_in_areas: 'area-iso' })]),
    qr_tag: TABLES.qr_tag.concat([{ tag: 'ISOTAG22', kind: 'area', ref_id: 'area-iso', active: 'true' }]),
    area: [{ id: 'area-1', code: 'R1' }, { id: 'area-iso', code: 'R2' }],
    subject: TABLES.subject.concat([{ id: 'sub-test-c', name: 'sub-test-c' }]),
    occupancy: TABLES.occupancy.concat([{ subject_id: 'sub-test-c', area_id: 'area-iso', moved_in: '2026-10-01' }]) });
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await expect(page.locator('[data-job="clean"]')).toBeVisible();
  await expect(page.locator('[data-job="iso_clean"]')).toHaveCount(0);
  await page.goto('cdhub/staff/#s/ISOTAG22');
  await expect(page.locator('[data-job="iso_clean"]')).toBeVisible();
});

test('a whole-site dog job: one dog not right is flagged on its own from the site list', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="walk"]');
  await card.getByRole('button', { name: 'Problem: Walk' }).click();
  await card.getByRole('checkbox', { name: 'Pretend B' }).check();
  await card.getByLabel('Note').fill('Pretend note');
  await card.getByRole('button', { name: 'Concern' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add_site', fields: { dog_ids: 'dog-2', outcome: 'concern', note: 'Pretend note' } });
});

test('a whole-site dog job can be done dog by dog: on a dog scan and on a room scan', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Walk' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add_site', fields: { check_type_id: 'cty-walk', dog_ids: 'dog-1' } });
  await expect(page.locator('[data-job="walk"] .ds')).toContainText('Next');
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const card = page.locator('[data-job="walk"]');
  await expect(card.getByRole('checkbox')).toHaveCount(2);
  await card.getByRole('checkbox', { name: 'Pretend A' }).check();
  await card.getByRole('button', { name: 'Select all' }).click();
  await card.getByRole('checkbox', { name: 'Pretend A' }).uncheck();
  await card.getByRole('button', { name: 'Done: Walk' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ action: 'add_site', fields: { dog_ids: 'dog-2' } });
});

test('a whole-site dog job: every dog starts unticked; Select all skips a dog already done today', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  await setup(page, { check_log: [{ id: 'clg-1', check_type_id: 'cty-walk', subject_id: 'dog-1', outcome: 'ok', how_recorded: 'site_tap', taken_at: today + 'T09:00:00Z' }] });
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const card = page.locator('[data-job="walk"]');
  await expect(card.getByRole('checkbox', { name: /Pretend A/ })).not.toBeChecked();
  await expect(card.getByRole('checkbox', { name: 'Pretend B' })).not.toBeChecked();
  await card.getByRole('button', { name: 'Select all' }).click();
  await expect(card.getByRole('checkbox', { name: 'Pretend B' })).toBeChecked();
  await expect(card.getByRole('checkbox', { name: /Pretend A/ })).not.toBeChecked();
  await expect(card.locator('.dog-done svg')).toHaveCount(1);
  await expect(card.locator('.dog-at')).toHaveText(/^\d{1,2}:\d\d [AP]M$/);
  await expect(card.locator('.done-line')).toContainText('1 of 2 dogs');
});

test('a tick only once received: Problem shows its result, a refusal shows a red line and the button stays', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  await ears.getByLabel('Note').fill('Pretend note');
  await ears.getByRole('button', { name: 'Concern' }).click();
  await expect(ears.locator('.done-line')).toContainText('Concern noted');
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'INVALID', message: 'Pretend refusal.' } });
  });
  const nails = page.locator('[data-job="nails"]');
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect(nails.locator('.done-line.bad')).toContainText('Not saved: Pretend refusal.');
  await expect(page.getByRole('button', { name: 'Done: Nails' })).not.toHaveClass(/is-done/);
  expect(sent).toHaveLength(1);
});

test('every tap shows Saving straight away, with the button off until the reply', async ({ page }) => {
  const sent = await setup(page);
  let release;
  const held = new Promise((r) => { release = r; });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.route(SCRIPT, async (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add_site') return route.fallback();
    await held;
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'clg-held' } } });
  });
  const bowls = page.locator('[data-job="bowls"]');
  await page.getByRole('button', { name: 'Yes, done: Bowls' }).click();
  await expect(bowls.locator('.done-line')).toContainText('Saving...');
  await expect(page.getByRole('button', { name: 'Yes, done: Bowls' })).toBeDisabled();
  release();
  await expect(bowls.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent).toHaveLength(0);
});

test('a second tap while a save is out says Waiting, 1 ahead, then Saving, then ticks', async ({ page }) => {
  await setup(page);
  let release;
  const held = new Promise((r) => { release = r; });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.route(SCRIPT, async (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add_site') return route.fallback();
    if (!b.fields.dog_ids) await held;
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'clg-' + b.request_id } } });
  });
  const bowls = page.locator('[data-job="bowls"]'), walk = page.locator('[data-job="walk"]');
  await page.getByRole('button', { name: 'Yes, done: Bowls' }).click();
  await expect(bowls.locator('.done-line')).toContainText('Saving...');
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await walk.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect(walk.locator('.done-line')).toContainText('Waiting, 1 ahead');
  release();
  await expect(bowls.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(walk.locator('.done-line')).toContainText('2 of 2 dogs');
});

test('a check the screen refuses before sending still shows on the card', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const walk = page.locator('[data-job="walk"]');
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await page.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await expect(walk.locator('.done-line.bad')).toContainText('Tick a dog.');
});

test('Note on a job not done yet saves it as done with the note, shown under the tick', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  await ears.getByRole('button', { name: 'Note', exact: true }).click();
  await expect(ears.locator('.done-line.bad')).toContainText('Write the note.');
  expect(sent).toHaveLength(0);
  await ears.getByLabel('Note').fill('Pretend explanation');
  await ears.getByRole('button', { name: 'Note', exact: true }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add', fields: { check_type_id: 'cty-ears', outcome: 'ok', note: 'Pretend explanation' } });
  await expect(ears.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(ears.locator('.done-note')).toHaveText('Pretend explanation');
  // already done today: a second note is its own row pointing at the done one, never a second done
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  await ears.getByLabel('Note').fill('Pretend second note');
  await ears.getByRole('button', { name: 'Note', exact: true }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ action: 'add', fields: { check_type_id: 'cty-ears', outcome: 'note', note: 'Pretend second note', note_for_id: 'clg-1', subject_id: 'dog-1' } });
  await expect(ears.locator('.done-note')).toHaveText('Pretend explanation\nPretend second note');
});

test('a note on a whole-site job already done today is one plain row, not a whole-site tap', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const sent = await setup(page, { check_log: [{ id: 'clg-7', check_type_id: 'cty-bowls', outcome: 'ok', how_recorded: 'site_tap', taken_at: today + 'T09:00:00Z' }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'More' }).click();
  const bowls = page.locator('[data-job="bowls"]');
  await page.getByRole('button', { name: 'Problem: Bowls' }).click();
  await bowls.getByLabel('Note').fill('Pretend note');
  await bowls.getByRole('button', { name: 'Note', exact: true }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add', fields: { outcome: 'note', note_for_id: 'clg-7' } });
  expect(sent[0].fields.dog_ids).toBeUndefined();
  await expect(bowls.locator('.done-note')).toHaveText('Pretend note');
});

test('a save refused as a repeat says so once, in plain words', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' } });
  });
  const weigh = page.locator('[data-job="weigh"]');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await weigh.getByLabel('Amount (kg)').fill('21.5');
  await page.getByRole('button', { name: 'Done: Weigh' }).click();
  await expect(weigh.locator('.done-line.good')).toContainText(/Done \d{1,2}:\d\d [AP]M/);   // the first save landed: a tick, not only a red line
  await expect(weigh.locator('.done-line .done-note')).toHaveText('Already saved a moment ago, so not saved twice. To add to it, use Note.');
  await expect(weigh.getByText('Already saved a moment ago')).toHaveCount(1);
  await expect(weigh.getByText('Saving...')).toHaveCount(0);
});

test('Part done needs a note, saves as part_done and shows on the card, not as done', async ({ page }) => {
  await pinTestDay(page);
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  await ears.getByRole('button', { name: 'Part done' }).click();
  await expect(ears.locator('.done-line.bad')).toContainText('Say briefly');
  expect(sent).toHaveLength(0);
  await ears.getByLabel('Note').fill('Pretend: one ear only');
  await ears.getByRole('button', { name: 'Part done' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add', fields: { outcome: 'part_done', note: 'Pretend: one ear only' } });
  await expect(ears.locator('.done-line.flag')).toContainText('Part done');
  await expect(ears.locator('.ds')).toHaveText(/days? late, never recorded$/);   // part done is not a done: still never recorded, late from its start (2 Dec 2026)
});

test('when past records cannot be read, one neutral line with Try again, never "Ask <name>" or a permission word', async ({ page }) => {
  await setup(page, { check_log: undefined });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-no-history]')).toHaveText('Couldn\u2019t check what\u2019s done yet. Try again.');
  await expect(page.locator('[data-retry-history]')).toBeVisible();
  await expect(page.locator('#screen')).not.toContainText(/Ask [A-Z][a-z]+\b|not allowed|cannot read/);
});

// 17 Nov 2026: jobs the owner had saved still said Due because the records read got no answer in time (slow saves).
// 22 Nov 2026: said as the same neutral line with Try again.
test.describe('records read with no answer', () => {
  test.use({ allowedConsole: [/404|net::ERR_FAILED/] });   // the pretend "no answer" is a failed load
test('when the past records do not load in time, it says so and Try again reads them again', async ({ page }) => {
  await setup(page);
  let fail = true;
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData() || '{}') : {};
    if (fail && String(b.action).indexOf('read') === 0 && b.table === 'check_log') return route.abort();
    return route.fallback();
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-no-history]')).toContainText('Couldn\u2019t check what\u2019s done yet');
  await expect(page.locator('[data-no-history]')).not.toContainText('cannot read');
  fail = false;
  await page.locator('[data-retry-history]').click();
  await expect(page.locator('[data-job="bowls"]')).toBeVisible();
  await expect(page.locator('[data-no-history]')).toHaveCount(0);
});
});

test('with past records readable there is no warning', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-job="bowls"]')).toBeVisible();
  await expect(page.locator('[data-no-history]')).toHaveCount(0);
});

test('Earlier (late entry) saves the real day and time, ticks the card with that day, and refuses a future day', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  const yesterday = londonDay(-1), tomorrow = londonDay(1);
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await expect(page.getByText('From paper')).toHaveCount(0);
  // a future day is refused on the phone, before anything is sent
  await ears.getByLabel('Day done').evaluate((el, v) => { el.removeAttribute('max'); el.value = v; }, tomorrow);
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(ears.locator('.done-line.bad')).toContainText('earlier day');
  expect(sent).toHaveLength(0);
  await ears.getByLabel('Day done').fill(yesterday);
  await ears.getByLabel('Time done (optional)').fill('07:30');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(1);
  const f = sent[0].fields;
  expect(f.how_recorded).toBe('paper');
  expect(f.time_given).toBeUndefined();   // a time was entered
  expect(london(new Date(f.happened_at))).toBe(yesterday);
  expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(new Date(f.happened_at))).toBe('07:30');
  await expect(ears.locator('.done-line.good')).toContainText('7:30 AM');
  await expect(ears.locator('.done-line.good')).toContainText(/\d{1,2} [A-Z][a-z]{2}/);
});

test('Earlier, owner time choices: part of day, exact, not known and now each save the right time @live', async ({ page }) => {
  const R = (k, v) => ({ id: 'r-' + k, rule_key: k, value: v, effective_from: '2026-01-01', to_date: '', source: 'test' });
  const sent = await setup(page, { breeding_rule: [R('job.paper_time_options', 'part|exact|none|now'),
    R('job.day_part.am.label', 'Pretend AM'), R('job.day_part.am.at', '09:00'), R('job.day_part.am.sort', '1'),
    R('job.day_part.pm.label', 'Pretend PM'), R('job.day_part.pm.at', '14:30'), R('job.day_part.pm.sort', '2')] });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  const hm = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(d);
  const yesterday = londonDay(-1);
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  const when = ears.getByLabel('When');
  await ears.getByLabel('Day done').fill(yesterday);
  // the first choice is preselected; "now" is only for today
  await expect(when).toHaveValue('part');
  await expect(when.locator('option')).toHaveText(['Part of day', 'Time', 'Not known']);
  await expect(ears.getByLabel('Part of day')).toBeVisible();
  await expect(ears.getByLabel('Time done')).toBeHidden();
  await ears.getByLabel('Part of day').selectOption('pm');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(1);
  let f = sent[0].fields;
  expect(f.time_given).toBe('part:pm');
  expect(london(new Date(f.happened_at))).toBe(yesterday);
  expect(hm(new Date(f.happened_at))).toBe('14:30');
  await expect(ears.locator('.done-line.good')).toContainText('Pretend PM');
  // exact: a time is needed
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(yesterday);
  await when.selectOption('exact');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(ears.locator('.done-line.bad')).toContainText('Type the time');
  await ears.getByLabel('Time done').fill('07:15');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(2);
  await expect(ears.locator('.done-line.good')).toBeVisible();
  f = sent[1].fields;
  expect(f.time_given).toBeUndefined();
  expect(hm(new Date(f.happened_at))).toBe('07:15');
  // not known: the owner's default time, marked "time not given"
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(yesterday);
  await when.selectOption('none');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(3);
  await expect(ears.locator('.done-line.good')).toBeVisible();
  expect(sent[2].fields.time_given).toBe('false');
  // today: now is offered
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(london(new Date()));
  await expect(when.locator('option')).toHaveText(['Part of day', 'Time', 'Not known', 'Now']);
  await when.selectOption('now');
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(4);
  f = sent[3].fields;
  expect(f.time_given).toBeUndefined();
  expect(Math.abs(Date.parse(f.happened_at) - Date.now())).toBeLessThan(5 * 60000);
});

test('Earlier, several days: a row per room per day, each judged and saved for its own day, each ticks @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  const day = (n) => londonDay(-n);
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('clean');
  await page.getByLabel('First day').fill(day(2));
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(3);   // two days ago, yesterday, today: never a future day
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect.poll(() => sent.length).toBe(1);   // one list save for the three rows
  expect(sent[0].action).toBe('add_many');
  expect(sent[0].items.map((b) => london(new Date(b.fields.happened_at)))).toEqual([day(2), day(1), day(0)]);
  sent[0].items.forEach((b) => expect(b).toMatchObject({ action: 'add', fields: { check_type_id: 'cty-clean', area_id: 'area-1', outcome: 'ok', how_recorded: 'bulk', time_given: 'false' } }));
  await expect(rows.locator('.done-line.good')).toHaveCount(3);
  // a whole-site job saves as a whole-site row
  await page.getByLabel('Job').selectOption('bowls');
  await page.getByLabel('Days', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Show' }).click();
  await rows.first().getByRole('button', { name: /^Done:/ }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ action: 'add_site', fields: { check_type_id: 'cty-bowls' } });
  // Done all for whole-site rows: each list item keeps add_site
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2].action).toBe('add_many');
  expect(sent[2].items.length).toBe(2);   // today's row was saved above
  sent[2].items.forEach((b) => expect(b).toMatchObject({ action: 'add_site', fields: { check_type_id: 'cty-bowls' } }));
  await expect(rows.locator('.done-line.good')).toHaveCount(3);
});

test('Earlier, several days: the row for today, with the owner default time still to come, saves now and never a future time @regression', async ({ page }) => {
  // live 19 Dec 2026: a round entered at 11:05 with the default 12:00 was refused, "happened_at: That time is in the future."
  await page.clock.setFixedTime(new Date('2026-12-19T11:05:00Z'));
  const sent = await setup(page, { breeding_rule: [{ id: 'r-t', rule_key: 'job.paper_default_time', value: '12:00', effective_from: '2026-01-01', to_date: '', source: 'test' }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('clean');
  await page.getByLabel('First day').fill('2026-12-18');
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.locator('.job-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].items.map((b) => b.fields.happened_at)).toEqual(['2026-12-18T12:00:00.000Z', '2026-12-19T11:05:00.000Z']);   // yesterday keeps 12:00; today is now
});

test('Earlier, several days: Done all counts only confirmed saves as Saved; a refused row stays red with its Done button @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add_many') return route.fallback();
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { items: b.items.map((it, i) => (i === 0 ? { request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-ok' } } : { request_id: it.request_id, ok: false, code: 'INVALID', message: 'Some details need fixing', fields: { happened_at: 'That time is in the future.' } })) } } });
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('clean');
  await page.getByLabel('First day').fill(londonDay(-2));
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect(page.getByText('Saved 1 of 3. Not saved: 2 (each says why).')).toBeVisible();
  await expect(rows.locator('.done-line.good')).toHaveCount(1);
  await expect(rows.locator('.done-line.bad')).toHaveCount(2);
  await expect(rows.nth(1).getByRole('button', { name: /^Done:/ })).toBeEnabled();
});

test('Earlier, several days: dogs as they were on each day, and a job group enters every job in it', async ({ page }) => {
  const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  const day = (n) => londonDay(-n);
  // Pretend B arrived yesterday: two days ago only Pretend A was here
  const sent = await setup(page, { occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: day(1) }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('group:Grooming');
  await page.getByLabel('First day').fill(day(2));
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(2 + 4 + 4);   // 2 jobs x 1 dog, then 2 jobs x 2 dogs on each of the last two days
  await expect(page.locator('.job-row[data-day="' + day(2) + '"]')).toHaveCount(2);
  await expect(page.locator('.job-row[data-day="' + day(2) + '"]').filter({ hasText: 'Pretend B' })).toHaveCount(0);
  await expect(page.locator('.job-row[data-day="' + day(1) + '"]').filter({ hasText: 'Nails: Pretend B' })).toHaveCount(1);
  await page.locator('.job-row[data-day="' + day(2) + '"]').filter({ hasText: 'Ears: Pretend A' }).getByRole('button', { name: /^Done:/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ check_type_id: 'cty-ears', subject_id: 'dog-1', how_recorded: 'bulk' });
  expect(london(new Date(sent[0].fields.happened_at))).toBe(day(2));
});

test('owner order row puts today\'s jobs in the owner\'s order, with another screen (temperatures) in its place', async ({ page }) => {
  await setup(page, { breeding_rule: [{ id: 'r-o', rule_key: 'job.order', value: 'walk|screen:temperature=Pretend temps|bowls', effective_from: '2026-01-01', to_date: '', source: 'test' }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-job="bowls"]')).toBeVisible();
  const order = await page.locator('[data-job], [data-screen]').evaluateAll((els) => els.map((e) => e.getAttribute('data-job') || 'screen:' + e.getAttribute('data-screen')));
  expect(order.slice(0, 3)).toEqual(['walk', 'screen:temperature', 'bowls']);
  await page.locator('[data-screen="temperature"]').click();
  await expect(page).toHaveURL(/#m\/temperature$/);
});

test('check types starting round. belong to The round and never show as jobs, nor in Earlier', async ({ page }) => {
  await setup(page, { check_type: TYPES.concat([J('round.presence', 'Pretend round row', 'none', { every_days: '1' })]) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.locator('[data-job="bowls"]')).toBeVisible();
  await expect(page.locator('[data-job="round.presence"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await expect(page.getByLabel('Job').locator('option[value="round.presence"]')).toHaveCount(0);
});

// 22 Nov 2026 (the owner: "when you enter with entered after ensure there is a photo option so we can add the diary"):
// an Earlier save offers the diary page; a chosen photo is stored once and linked to the record as evidence.
test('Earlier: after the save, "Diary page" offers a photo, kept with the record through the save script', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() - 86400000));
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(yesterday);
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => sent.length).toBe(1);
  const box = page.locator('[data-diary-photo] [data-evidence="check_log"]');
  await expect(box).toContainText('Diary page: Ears');
  await expect(box.getByRole('button', { name: 'Choose photo' })).toBeVisible();
  await expect(box.getByRole('button', { name: 'Skip' })).toBeVisible();
  // a 2x2 PNG stands in for the diary page
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mP8z8Dwn4EIwDiqEAD0uQP9G1cGfAAAAABJRU5ErkJggg==', 'base64');
  await box.locator('input[type=file]').setInputFiles({ name: 'diary.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[1]).toMatchObject({ action: 'file_add', fields: { kind: 'photo', mime: 'image/jpeg', name: 'diary-page.jpg' } });
  expect(sent[2]).toMatchObject({ action: 'link_add', fields: { from_table: 'check_log', from_id: 'clg-1', role: 'evidence', to_table: 'files', to_id: 'clg-2' } });
  await expect(box).toContainText('Photo kept with the record');
});

test('a job done today (not Earlier) offers no diary photo', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(page.locator('[data-diary-photo] [data-evidence]')).toHaveCount(0);
});

// the owner 22 Nov 2026: a multi-dog job showed its ticks but no button to save them, so the card stayed "Due".
test('a whole-site dog job: the Done N dogs button by the ticks saves the ticked dogs and the card says N of M dogs @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="walk"]');
  await card.getByRole('button', { name: 'Yes, done: Walk' }).click();
  const save = card.locator('[data-ticks-done]');
  await expect(save).toBeVisible();
  await expect(save).toHaveText('Done: 0 dogs');
  await expect(save).toBeDisabled();
  await card.getByRole('button', { name: 'Select all' }).click();
  await expect(save).toHaveText('Done: 2 dogs');
  await save.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'add_site', fields: { check_type_id: 'cty-walk', dog_ids: 'dog-1|dog-2' } });
  await expect(page.locator('[data-job="walk"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M · 2 of 2 dogs/);
});

test('a whole-site dog job: a refused tick save says "Not saved" with the reason on the card', async ({ page }) => {
  await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add_site') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'INVALID', message: 'None of those dogs can be covered by a whole-site tap.' } });
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="walk"]');
  await card.getByRole('button', { name: 'Yes, done: Walk' }).click();
  await card.getByRole('checkbox', { name: 'Pretend A' }).check();
  await expect(card.locator('[data-ticks-done]')).toHaveText('Done: 1 dog');
  await card.locator('[data-ticks-done]').click();
  await expect(card.locator('.done-line')).toHaveText('Not saved: None of those dogs can be covered by a whole-site tap.');
});

// the owner 22 Nov 2026: "Bedding washed" (As needed) saved, but its card showed no tick, so a second Yes was refused as a repeat.
test('an as-needed job shows its tick straight after a save', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'More' }).click();
  const card = page.locator('[data-job="toys"]');
  await expect(card.locator('.ds')).toHaveText('As needed');
  await card.getByRole('button', { name: 'Yes, done: Toys' }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(page.locator('[data-job="toys"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
});

test('an as-needed job done today stays on the site list with its tick when the screen opens again @regression', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  await setup(page, { check_log: [{ id: 'clg-1', check_type_id: 'cty-toys', outcome: 'ok', how_recorded: 'site_tap', taken_by: 'Pretend Owner', taken_at: today + 'T12:50:00Z' }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="toys"]');
  await expect(card).toBeVisible();
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M · Pretend Owner/);
});

test('an as-needed job refused as a repeat shows the tick, not only a red line @regression', async ({ page }) => {
  await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (String(b.action).indexOf('read') === 0 || route.request().method() !== 'POST') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' } });
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Yes, done: Toys' }).click();
  const card = page.locator('[data-job="toys"]');
  await expect(card.locator('.done-line.good')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(card.locator('.done-note')).toContainText('Already saved a moment ago');
});

// Save audit 29 Nov 2026: "Medicine given" is the staff path for a dose (check_log, type_key medicine); BLD-dispense is
// written only from the owner's dog card. No live row of this kind existed, so the save is checked on the deployed page.
test('Medicine given on a dog scan asks for the medicine and dose, then saves one check_log row for that dog @live', async ({ page }) => {
  const med = J('medicine', 'Medicine given', 'dog', { asks_item: 'true', item_label: 'Medicine', asks_amount: 'true', amount_unit: 'dose' });
  const sent = await setup(page, { check_type: TYPES.concat([med]) });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  expect(sent).toHaveLength(0);
  const card = page.locator('[data-job="medicine"]');
  await card.getByLabel('Medicine', { exact: true }).fill('Pretend drops');
  await card.getByLabel('Amount (dose)').fill('1');
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-medicine', subject_id: 'dog-1', item: 'Pretend drops', amount: '1' } });
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
});

/* Medicine given, item 18 (the owner 29 Nov 2026): optional Batch or lot no., Expiry date and Supplied by, as form rows
   (BLD-check_field, type_key medicine), not code. They go in hidden (active=false) and the owner switches each on with a
   later dated row, so no screen changes until then and an old record keeps the form of its own day. */
const MED18 = () => J('medicine', 'Medicine given', 'dog', { asks_item: 'true', item_label: 'Product', asks_amount: 'true', amount_unit: 'dose' });
const MED18F = (field_key, label, kind, sort, active, from) => ({ id: 'cfd-medicine-' + field_key + '-' + from, type_key: 'medicine', field_key, label, kind, required: 'false', sort, active, effective_from: from });
const MED18_HIDDEN = () => [MED18F('batch', 'Batch or lot no.', 'text', '1', 'false', '2026-01-01'), MED18F('expiry', 'Expiry date', 'date', '2', 'false', '2026-01-01'), MED18F('supplied_by', 'Supplied by', 'text', '3', 'false', '2026-01-01')];
test('Medicine given: batch, expiry and supplied-by stay hidden while their rows are off, and nothing extra is sent @regression @live', async ({ page }) => {
  const sent = await setup(page, { check_type: TYPES.concat([MED18()]), check_field: MED18_HIDDEN() });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-job="medicine"]');
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  await expect(card.getByLabel('Product', { exact: true })).toBeVisible();
  await expect(card.locator('[data-field]')).toHaveCount(0);
  await card.getByLabel('Product', { exact: true }).fill('Pretend drops');
  await card.getByLabel('Amount (dose)').fill('1');
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].values).toBeUndefined();
});
test('Medicine given: switched on by later dated rows, batch, expiry and supplied-by are optional and only what is typed is sent @regression @live', async ({ page }) => {
  const on = MED18_HIDDEN().map((r) => Object.assign({}, r, { id: r.id.replace('2026-01-01', '2026-02-01'), active: 'true', effective_from: '2026-02-01' }));
  const sent = await setup(page, { check_type: TYPES.concat([MED18()]), check_field: MED18_HIDDEN().concat(on) });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-job="medicine"]');
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  await expect(card.locator('[data-field]')).toHaveCount(3);
  await card.getByLabel('Product', { exact: true }).fill('Pretend drops');
  await card.getByLabel('Amount (dose)').fill('1');
  await card.getByLabel('Batch or lot no.').fill('LOT-1');
  await card.getByLabel('Expiry date').fill('2027-06-30');
  await page.getByRole('button', { name: 'Done: Medicine given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { subject_id: 'dog-1', item: 'Pretend drops', amount: '1' } });
  expect(sent[0].values).toEqual({ batch: 'LOT-1', expiry: '2027-06-30' });
});

/* One line for all dogs (the owner 29 Nov 2026): Health check: all dogs and Exercise and play: all dogs. Every dog on site
   starts ticked, one tap saves one whole-site row (the script keeps it as one session row), the tick shows Done with the
   dog count, and a second tap writes nothing. The pretend script answers as the live one does for a session row. */
async function oneLineTap(page, key, label) {
  {
    const job = J(key, label, 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
    const sent = await setup(page, { check_type: TYPES.concat([job]) });
    await page.route(SCRIPT, (route) => {
      const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : null;
      if (!b || b.action !== 'add_site' || !b.fields || b.fields.check_type_id !== job.id) return route.fallback();
      sent.push(b);
      return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', table: 'check_log', id: 'clg-session-1', session: true, saved: 1, covered: 2, covered_ids: b.fields.dog_ids, exceptions: '', left_out: { isolation: 0, no_room: 0, off_site: 0, repeat: 0 } } } });
    });
    await page.goto('cdhub/staff/#s/SITETAG2');
    const card = page.locator(`[data-job="${key}"]`);
    await expect(card.locator('input[type=checkbox]')).toHaveCount(2);
    await expect(card.locator('input[type=checkbox]:checked')).toHaveCount(2);   // every dog on site starts ticked
    await page.getByRole('button', { name: `Yes, done: ${label}` }).click();     // one tap, no dog to tick first
    await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
    await expect(card.locator('.done-line')).toContainText('2 of 2 dogs');
    const mine = () => sent.filter((b) => b.fields && b.fields.check_type_id === job.id);
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ table: 'check_log', action: 'add_site', fields: { dog_ids: 'dog-1|dog-2', how_recorded: 'site_tap' } });
    await expect(page.getByText('Tick a dog.')).toHaveCount(0);
    await page.getByRole('button', { name: `Yes, done: ${label}` }).click();     // done today: a second tap writes nothing
    await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
    expect(mine()).toHaveLength(1);
  }
}
test('Health check all dogs: one tap = one line for every dog on site; the tick shows Done @regression @live', async ({ page }) => {
  await oneLineTap(page, 'health_check_all', 'Health check: all dogs');
});
test('Exercise all dogs: one tap = one line for every dog on site; the tick shows Done @regression @live', async ({ page }) => {
  await oneLineTap(page, 'exercise_all', 'Exercise and play: all dogs');
});

test("Health check all dogs: Check one dog opens the hub's health check for the dog picked; All fine saves for that dog only @live", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const job = J('health_check_all', 'Health check: all dogs', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
  const sent = await setup(page, { check_type: TYPES.concat([job]) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health_check_all"]');
  expect(await page.evaluate(() => !!window.BLDHealthCheckUI)).toBe(false);   // loaded on first use only
  await card.getByRole('button', { name: 'Check one dog: health check' }).click();
  await card.locator('[data-hc-pick] button').click();
  await expect(card.locator('[data-hc-pick] .msg')).toHaveText('Pick a dog.');
  await card.getByRole('combobox', { name: 'Dog to check' }).selectOption('dog-2');
  await card.getByRole('button', { name: 'Open the check' }).click();
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: 'Pretend B: health check' })).toBeVisible();
  await expect(p.locator('[data-k="hck-room"]')).toHaveText('Room: R1');
  await expect(p.locator('[data-k="hck-who"]')).toHaveText('Done by Staff');
  const small = await page.evaluate(() => [...document.querySelectorAll('[data-job="health_check_all"] button, [data-job="health_check_all"] select, .hck button')]
    .filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-hck-fine]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M · all fine\.$/);
  const s = sent.filter((b) => b.table === 'check_log');
  expect(s.map((b) => [b.action, b.fields])).toEqual([['add_site', { check_type_id: 'cty-health_check_all', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'dog-2' }]]);
});

test('Check one dog on the staff page: a point not normal with a note and a photo saves the dog concern, then the photo and its link', async ({ page }) => {
  const job = J('health_check_all', 'Health check: all dogs', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
  const sent = await setup(page, { check_type: TYPES.concat([job]) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health_check_all"]');
  await card.getByRole('button', { name: 'Check one dog: health check' }).click();
  await card.getByRole('combobox', { name: 'Dog to check' }).selectOption('dog-1');
  await card.getByRole('button', { name: 'Open the check' }).click();
  const p = page.locator('.hck[data-k="health-check"]');
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="eyes"]').uncheck();
  await p.locator('[data-hck-note]').fill('Runny left eye.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').first().setInputFiles({ name: 'eye.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await expect(p.locator('[data-k="hck-files"]')).toContainText('eye.jpg');
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toContainText('concern: Eyes');
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  const check = sent.find((b) => b.table === 'check_log');
  expect(check.fields).toEqual({ check_type_id: 'cty-health_check_all', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'dog-1', exceptions: 'dog-1:concern:Not normal: Eyes. Runny left eye.' });
  expect(sent.find((b) => b.action === 'file_add').fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', name: 'eye.jpg' });
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-' + (sent.indexOf(check) + 1), role: 'evidence', to_table: 'files' });
});

test('one line for all dogs: untick a dog left out under Dogs, and only the ticked dogs are sent', async ({ page }) => {
  const job = J('health_check_all', 'Health check: all dogs', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
  const sent = await setup(page, { check_type: TYPES.concat([job]) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health_check_all"]');
  await card.getByRole('button', { name: /^Dogs: Health check: all dogs/ }).click();
  await card.getByRole('checkbox', { name: 'Pretend B' }).uncheck();
  await page.getByRole('button', { name: 'Yes, done: Health check: all dogs' }).click();
  await expect.poll(() => sent.filter((b) => b.fields && b.fields.check_type_id === 'cty-health_check_all').length).toBe(1);
  expect(sent.filter((b) => b.fields && b.fields.check_type_id === 'cty-health_check_all')[0].fields.dog_ids).toBe('dog-1');
});

test('no signal at Done: the job is kept on the phone and sent by itself once the signal is back, with the same request id and no second row @regression @live', async ({ page }) => {
  test.setTimeout(120000);   // allows the once-a-minute retry (see the poll below)
  const net = { down: true };
  const sent = await setup(page, null, net);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  await page.locator('[data-group="Grooming"]').click();
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect.poll(() => sent.length).toBeGreaterThan(0);                                   // it tried once
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length)).toBe(1);   // kept on the phone
  const tries = sent.length, rid = sent[0].request_id || sent[0].requestId;
  expect(rid, 'the save carries a request id').toBeTruthy();
  // the signal comes back: nobody presses anything, the kept Done goes by itself
  net.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length), { timeout: 75000 }).toBe(0);   // a send already under way when the signal returns is tried again within the minute
  const all = sent.slice(tries);
  all.forEach((b) => expect(b.request_id || b.requestId).toBe(rid));                          // every try carries the same id
  const after = all.filter((b) => !b.noSignal);                                               // the tries that reached the script
  expect(after).toHaveLength(1);                                                              // saved once, not twice
  expect(after[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-nails', subject_id: 'dog-1', outcome: 'ok' } });
  expect(after[0].request_id || after[0].requestId).toBe(rid);                                // same id: the script cannot save it twice
  await page.waitForTimeout(500);
  expect(sent.slice(tries).filter((b) => !b.noSignal)).toHaveLength(1);
});

// Owner 8 Dec 2026 (phone, live): on "Health check: all dogs" and "Exercise and play: all dogs" the bottom-row buttons
// ran together as text ("DogsCheck one dog…Problem/Note?"), "+ Earlier" sat higher, and the hover box did not fit "Dogs".
for (const width of [390, 1200]) {
  test(`job card bottom-row buttons at ${width}px: outlined, 8px or more apart, never overlapping, level on each row @regression @live`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const extra = [['health_check_all', 'Health check: all dogs'], ['exercise_all', 'Exercise and play: all dogs']]
      .map(([k, l]) => J(k, l, 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' }));
    await setup(page, { check_type: TYPES.concat(extra) });
    await page.goto('cdhub/staff/#s/SITETAG2');
    for (const key of ['health_check_all', 'exercise_all']) {
      const card = page.locator(`[data-job="${key}"]`);
      await expect(card.locator(':scope > .job-prob')).toHaveCount(key === 'health_check_all' ? 4 : 3);   // Dogs, (Check one dog…), Problem/Note?, Earlier
      const g = await card.evaluate((c) => [...c.querySelectorAll(':scope > .job-prob')].map((b) => {
        const r = b.getBoundingClientRect(), s = getComputedStyle(b);
        return { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height, border: parseFloat(s.borderTopWidth), pad: parseFloat(s.paddingLeft), text: b.textContent.trim() };
      }));
      for (const b of g) {
        expect(b.h, b.text).toBeGreaterThanOrEqual(44);
        expect(b.border, b.text + ' looks like a button').toBeGreaterThan(0);
        expect(b.pad, b.text + ' hover box fits round the words').toBeGreaterThanOrEqual(8);
      }
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        const a = g[i], b = g[j], sameRow = a.t < b.b && b.t < a.b;
        if (!sameRow) continue;
        expect(Math.abs(a.t - b.t), `${a.text} and ${b.text} level`).toBeLessThan(2);
        const gap = a.r <= b.l ? b.l - a.r : a.l - b.r;
        expect(gap, `${a.text} | ${b.text}`).toBeGreaterThanOrEqual(8);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

// Owner 8 Dec 2026 (house spacing, phase 1): the "Due by dog, room or litter" cards touched while the cards above had a
// gap, and "+ Earlier" under More was indented and narrower. Every run of cards keeps the house gap (tokens.css --house-gap).
for (const width of [390, 1280]) {
  test(`staff Today at ${width}px: every card list keeps the house gap, and Earlier under More is as wide as More @regression @live`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.goto('cdhub/staff/#s/SITETAG2');
    await expect(page.locator('[data-due-site] .card').first()).toBeVisible();
    const r = await page.evaluate(() => {
      const want = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--house-gap'));
      const gaps = [...document.querySelectorAll('.cards, [data-due-site]')].map((list) => {
        const cards = [...list.children].filter((c) => c.classList.contains('card') && c.offsetParent);
        return cards.slice(1).map((c, i) => Math.round(c.getBoundingClientRect().top - cards[i].getBoundingClientRect().bottom));
      });
      const more = [...document.querySelectorAll('.cards > .btn')].find((b) => b.textContent.trim() === 'More');
      const earlier = document.querySelector('.cards > .job-earlier-all');
      const box = (e) => e && e.getBoundingClientRect();
      return { want, gaps, more: box(more) && { l: box(more).left, w: box(more).width }, earlier: box(earlier) && { l: box(earlier).left, w: box(earlier).width } };
    });
    expect(r.want).toBe(12);
    expect(r.gaps.length).toBeGreaterThanOrEqual(2);
    expect(r.gaps.find((g) => g.length), 'the due cards are a list').toBeTruthy();
    r.gaps.forEach((list) => list.forEach((g) => expect(g).toBe(r.want)));
    if (r.more) expect(r.earlier).toEqual(r.more);
    // Earlier (several days), owner screenshot 8 Dec: Show spilled out of a narrow box and the job select cut its words
    await page.locator('.cards > .job-earlier-all').click();
    const row = page.locator('.job-paper').filter({ has: page.getByRole('button', { name: 'Show' }) });
    await expect(row).toBeVisible();
    const back = await page.locator('.cards > .back').evaluate((b) => b.getBoundingClientRect().left - b.parentElement.getBoundingClientRect().left);
    expect(back, '"All jobs" starts at the left edge').toBeLessThan(1);
    const p = await row.evaluate((el) => [...el.children].map((c) => {
      const b = c.getBoundingClientRect();
      return { tag: c.tagName, l: b.left, r: b.right, t: b.top, h: Math.round(b.height), w: b.width, fits: c.tagName !== 'BUTTON' || c.scrollWidth <= c.clientWidth };
    }));
    expect(new Set(p.map((x) => x.h)).size, JSON.stringify(p)).toBe(1);                 // every control one height
    expect(p.every((x) => x.fits), 'Show fits its text').toBe(true);
    expect(p[0].w, 'the job select has room for its words').toBeGreaterThanOrEqual(140);
    p.forEach((a, i) => p.slice(i + 1).forEach((b) => {
      if (a.t !== b.t) return;
      expect(Math.min(Math.abs(b.l - a.r), Math.abs(a.l - b.r))).toBeGreaterThanOrEqual(r.want);
    }));
  });
}

/* 8 Dec 2026: Earlier, several days closed by itself. A sign-in saved by another tab (the owner page renewing its Google
   sign-in) fired the shell's sign-in listener, which redrew the whole screen. Only a real sign-in or sign-out redraws now. */
test('Earlier, several days stays open when another tab renews its sign-in; a real sign-out still redraws @regression', async ({ page }) => {
  await setup(page);
  const auth = (n) => JSON.stringify({ access_token: 'fake-token-' + n, expires_at: Date.now() + 3600000, scope: '' });
  await page.addInitScript((v) => localStorage.setItem('ljr-dash-auth', v), auth(1));
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  const earlier = page.getByRole('heading', { name: 'Earlier' });
  await expect(earlier).toBeVisible();
  // what the browser does in this tab when another tab saves the sign-in (the storage event reaches only the other tabs)
  const fromOtherTab = (v) => page.evaluate((x) => {
    if (x === null) localStorage.removeItem('ljr-dash-auth'); else localStorage.setItem('ljr-dash-auth', x);
    window.dispatchEvent(new StorageEvent('storage', { key: 'ljr-dash-auth', newValue: x }));
  }, v);
  await fromOtherTab(auth(2));   // a quiet renewal: still signed in
  await page.waitForTimeout(300);
  await expect(earlier).toBeVisible();
  await fromOtherTab(null);      // signed out in the other tab: the screen is drawn again
  await expect(earlier).toHaveCount(0);
});

test('Earlier, several days: up to 31 days, rows in batches, Done all says how many and warns over 100 @live', async ({ page }) => {
  const dogs = [1, 2, 3, 4].map((i) => ({ id: 'dog-' + i, name: 'Pretend ' + i }));
  const sent = await setup(page, { subject: dogs, occupancy: dogs.map((x) => ({ subject_id: x.id, area_id: 'area-1', moved_in: '2026-01-01' })) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await expect(page.getByLabel('Days', { exact: true }).locator('option')).toHaveText(['1 day', '7 days', '14 days', '31 days']);
  await page.getByLabel('Job').selectOption('weigh');
  await page.getByLabel('First day').fill(londonDay(-30));
  await page.getByLabel('Days', { exact: true }).selectOption('31');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.locator('.job-row')).toHaveCount(124);   // 4 dogs x 31 days, today included
  await expect(page.getByRole('button', { name: 'Done all: 124' })).toBeVisible();
  await expect(page.locator('.job-grid .msg.warn')).toHaveText('Done all saves 124 records, 25 at a time. That is a lot: it can take several minutes. Keep this page open.');
  // a short list says the count without the warning, and pressing Show again replaces the long one
  await page.getByLabel('Days', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.locator('.job-row')).toHaveCount(4);
  await expect(page.locator('.job-grid .msg.warn')).toHaveCount(0);
  await expect(page.locator('.job-grid p.sub')).toHaveText('Done all saves 4 records, 25 at a time.');
  expect(sent.length).toBe(0);   // nothing saved until Done is pressed
});

/* 8 Dec 2026: Done all sent one save per row, and one live save takes 17-37 s, so 31 days for 4 dogs (124 rows) was 124
   requests, about an hour. It now sends them 25 to a list save: 5 requests. */
test('Earlier, several days: Done all sends the rows 25 to a request (124 rows: 5 requests, not 124) and every row ticks @regression', async ({ page }) => {
  const dogs = [1, 2, 3, 4].map((i) => ({ id: 'dog-' + i, name: 'Pretend ' + i }));
  const sent = await setup(page, { subject: dogs, occupancy: dogs.map((x) => ({ subject_id: x.id, area_id: 'area-1', moved_in: '2026-01-01' })) });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('ears');
  await page.getByLabel('First day').fill(londonDay(-30));
  await page.getByLabel('Days', { exact: true }).selectOption('31');
  await page.getByRole('button', { name: 'Show' }).click();
  await page.getByRole('button', { name: 'Done all: 124' }).click();
  await expect(page.locator('.job-grid .msg.warn')).toHaveText('Saved 124 of 124.', { timeout: 20000 });
  expect(sent.map((b) => b.action)).toEqual(['add_many', 'add_many', 'add_many', 'add_many', 'add_many']);
  expect(sent.map((b) => b.items.length)).toEqual([25, 25, 25, 25, 24]);
  expect(new Set(sent.flatMap((b) => b.items.map((x) => x.request_id))).size).toBe(124);   // each row its own request id
  await expect(page.locator('.job-row .done-line.good')).toHaveCount(124);
});

test('Earlier, several days: Done all for a per-dog whole-site job sends each row as add_site in the list, each with its own dog in dog_ids @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  const day = (n) => londonDay(-n);
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('walk');
  await page.getByLabel('First day').fill(day(1));
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.locator('.job-row')).toHaveCount(4);   // 2 dogs x yesterday and today
  await page.getByRole('button', { name: 'Done all: 4' }).click();
  await expect(page.locator('.job-row .done-line.good')).toHaveCount(4);
  expect(sent.map((b) => b.action)).toEqual(['add_many']);
  const items = sent[0].items;
  items.forEach((x) => expect(x).toMatchObject({ action: 'add_site', table: 'check_log', fields: { check_type_id: 'cty-walk', how_recorded: 'bulk' } }));
  expect(items.map((x) => x.fields.dog_ids)).toEqual(['dog-1', 'dog-2', 'dog-1', 'dog-2']);
  expect(items.map((x) => london(new Date(x.fields.happened_at)))).toEqual([day(1), day(1), day(0), day(0)]);
});

/* 8 Dec 2026: Earlier, several days lives in jobs/earlier.js, fetched on the first press only, so the Jobs page loads no more
   than before. If it cannot load (no signal), the page says so, offers Try again, and the list is still there. */
test('Earlier, several days: earlier.js is not fetched until pressed; a failed load says so and Try again opens it @regression', async ({ page }) => {
  await setup(page);
  const asked = [];
  let fail = true;
  await page.route('**/modules/jobs/earlier.js*', (route) => { asked.push(route.request().url()); return fail ? route.abort('internetdisconnected') : route.continue(); });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await expect(page.getByRole('button', { name: 'Earlier: several days' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(asked.length).toBe(0);   // the Jobs page alone never asks for it
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await expect(page.locator('[data-earlier-fail]')).toHaveText('Earlier could not load. Check signal and try again. Jobs saved today and anything waiting on this device are safe.');
  expect(asked.length).toBe(1);
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Earlier' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show' })).toBeVisible();
  expect(asked.length).toBe(2);
  await page.getByRole('button', { name: '← All jobs' }).click();
  await page.getByRole('button', { name: 'Earlier: several days' }).click();   // loaded once: no second fetch
  await expect(page.getByRole('heading', { name: 'Earlier' })).toBeVisible();
  expect(asked.length).toBe(2);
});

/* 8 Dec 2026: a one-line job for all dogs, Done first, then "+ Photo": the photos sat on the card ("2 photos") and were never
   sent, because a later Done on a job done today writes nothing. Now they join today's session row at once and the card says so. */
test('one line for all dogs, Done first, then + Photo: the photos join the session row saved today at once; the card says saved @regression @live', async ({ page }) => {
  const job = J('exercise_all', 'Exercise and play: all dogs', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none', evidence: 'optional' });
  const sent = await setup(page, { check_type: TYPES.concat([job]) });
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : null;
    if (b && (b.action === 'file_add' || b.action === 'link_add')) { sent.push(b); return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: b.action + '-' + sent.length } } }); }
    if (!b || b.action !== 'add_site' || !b.fields || b.fields.check_type_id !== job.id) return route.fallback();
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', table: 'check_log', id: 'clg-session-1', session: true, saved: 1, covered: 2, covered_ids: b.fields.dog_ids, exceptions: '', left_out: { isolation: 0, no_room: 0, off_site: 0, repeat: 0 } } } });
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="exercise_all"]');
  await page.getByRole('button', { name: 'Yes, done: Exercise and play: all dogs' }).click();
  await expect(card.locator('.done-line')).toContainText('2 of 2 dogs');
  await card.locator('[data-ev-file]').setInputFiles([1, 2].map((n) => ({ name: 'pretend-' + n + '.png', mimeType: 'image/png', buffer: PNG })));
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(2);
  sent.filter((b) => b.action === 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-session-1', role: 'evidence', to_table: 'files' }));
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(2);
  await expect(card.locator('[data-ev-sent]')).toHaveText('2 photos saved.');
  await expect(card.locator('.ev-th img')).toHaveCount(0);
  expect(sent.filter((b) => b.action === 'add_site')).toHaveLength(1);   // no second job row
});

/* 8 Dec 2026: the job photo code (jobs/photos.js) is loaded when first needed, so the Jobs page loads no more than before:
   a screen with no photo job asks for it only at the first Done (for the photo offer), and only once. */
test('job photos: photos.js is not fetched on a screen with no photo job until the first Done, then only once @regression', async ({ page }) => {
  await setup(page);
  const asked = [];
  page.on('request', (q) => { if (/\/modules\/jobs\/photos\.js/.test(q.url())) asked.push(q.url()); });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Pretend A' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(asked).toHaveLength(0);
  await page.locator('[data-group="Grooming"]').click();
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect(page.locator('[data-job="nails"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect.poll(() => asked.length).toBe(1);
  await page.waitForTimeout(300);
  expect(asked).toHaveLength(1);
});

// 9 Dec 2026 (live: three DUPLICATE answers in an evening round; the entries were already in the records). An Earlier
// entry answered DUPLICATE is saved already: a tick and plain words, never red "Not saved ... Try again later".
const DUP = { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.', duplicate_of: 'clg-old-1' };
test('an Earlier entry already in the records ticks with plain words, never red or "try again" @regression', async ({ page }) => {
  await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add' && b.action !== 'add_site') return route.fallback();
    return route.fulfill({ headers: CORS, json: DUP });
  });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() - 86400000));
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(yesterday);
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(ears.locator('.done-line.good')).toBeVisible();
  await expect(ears.locator('.done-note')).toHaveText('Already in the records, so not saved twice.');
  await expect(ears.locator('.done-line.bad')).toHaveCount(0);
  await expect(page.getByText(/try again later/i)).toHaveCount(0);
});

test('Earlier, several days: rows already in the records tick, never red @regression', async ({ page }) => {
  await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add_many') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: true, result: { items: b.items.map((it) => Object.assign({ request_id: it.request_id }, DUP)) } } });
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const day = (n) => londonDay(-n);
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('clean');
  await page.getByLabel('First day').fill(day(2));
  await page.getByLabel('Days', { exact: true }).selectOption('7');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect(rows.locator('.done-line.good')).toHaveCount(3);
  await expect(rows.locator('.done-note').first()).toHaveText('Already in the records, so not saved twice.');
  await expect(rows.locator('.done-line.bad')).toHaveCount(0);
});

test('a real refusal on an Earlier entry is still red and says why', async ({ page }) => {
  await setup(page);
  await page.route(SCRIPT, (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action !== 'add' && b.action !== 'add_site') return route.fallback();
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'INVALID', message: 'Pretend reason.' } });
  });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const ears = page.locator('[data-job="ears"]');
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() - 86400000));
  await page.getByRole('button', { name: 'Earlier: Ears' }).click();
  await ears.getByLabel('Day done').fill(yesterday);
  await ears.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(ears.locator('.done-line.bad')).toContainText('Not saved: Pretend reason.');
});

// OV13 audit, 14 Dec 2026: the Earlier room list judged a room job without the rooms, so an isolation job (iso_ key, no
// room list) was offered for every room. It is offered for the isolation room only.
test('Earlier, several days: an isolation job with no room list lists only the isolation room @regression', async ({ page }) => {
  const types = TABLES.check_type.concat([J('iso_checks', 'Pretend isolation check', 'area', { every_days: '1' })]);
  await setup(page, { area: [{ id: 'area-1', code: 'R1' }, { id: 'area-iso', code: 'H2', use: 'Isolation' }], check_type: types });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('iso_checks');
  await page.getByLabel('First day').fill(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()));
  await page.getByLabel('Days', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('H2');
  await page.getByLabel('Job').selectOption('clean');   // a room job with no isolation key: every room, as before
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(rows).toHaveCount(2);
});

/* 1.5.89: a Not needed and its Undo (a later row, outcome needed, note_for_id the marker) both drop out of today's
   lines, so the card is back to not done and a tap saves again. Not needed alone shows "Not needed", never Done. */
test('@regression a Not needed undone today leaves the job card not done, and Done saves again', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const nn = { id: 'clg-nn', check_type_id: 'cty-nails', subject_id: 'dog-1', outcome: 'not_needed', taken_at: today + 'T09:00:00Z' };
  const undo = { id: 'clg-undo', check_type_id: 'cty-nails', subject_id: 'dog-1', outcome: 'needed', note_for_id: 'clg-nn', taken_at: today + 'T09:05:00Z' };
  const sent = await setup(page, { check_log: [nn, undo] });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-group="Grooming"]').click();
  const card = page.locator('[data-job="nails"]');
  await expect(page.getByRole('button', { name: 'Done: Nails' })).not.toHaveClass(/is-done/);
  await expect(card.locator('.done-line')).toHaveCount(0);
  await page.getByRole('button', { name: 'Done: Nails' }).click();
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(1);
});

// Bugbot on PR 1444: on the staff page a health check waiting for approval handed its photo to a sender that linked at once
// with no row id, while the panel said the photo was kept. The photo now waits in this page's photo outbox for that row.
test('Check one dog on the staff page: a check waiting for approval keeps its photo waiting and joins the row once approved @regression', async ({ page }) => {
  const job = J('health_check_all', 'Health check: all dogs', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' });
  const logs = [];
  const sent = await setup(page, { check_type: TYPES.concat([job]), check_log: logs });
  await page.route(SCRIPT, (route) => {   // the check goes to the owner's approvals
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.table === 'check_log' && b.action === 'add_site') { sent.push(b); return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'queued', id: 'clg-q', pending_id: 'pnd-1' } } }); }
    return route.fallback();
  });
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health_check_all"]');
  await card.getByRole('button', { name: 'Check one dog: health check' }).click();
  await card.getByRole('combobox', { name: 'Dog to check' }).selectOption('dog-1');
  await card.getByRole('button', { name: 'Open the check' }).click();
  const p = page.locator('.hck[data-k="health-check"]');
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="eyes"]').uncheck();
  await p.locator('[data-hck-note]').fill('Runny left eye.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').first().setInputFiles({ name: 'eye.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Sent, waiting for approval. Photo waiting to send (kept on this device).');
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'link_add' || b.action === 'file_add')).toEqual([]);   // no link to a row not yet in the records
  logs.push({ id: 'clg-q', check_type_id: 'cty-health_check_all', outcome: 'ok', taken_at: new Date().toISOString() });   // the owner approves
  await page.evaluate(() => { const b = BLDPhotoOutbox.shared(); b.jobs().forEach((j) => { j.checkedAt = 0; }); return b.run(); });
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length, { timeout: 15000 }).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-q', role: 'evidence' });
});

// Not needed on the staff page (19 Dec 2026, overseer): a dog marked not needed today never shows a done tick, but its own
// "Not needed" marker; and in Earlier, several days, a day whose not needed was undone is open again.
test('a whole-site dog job: a dog marked not needed today shows its Not needed marker, never a done tick @regression', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  await setup(page, { check_log: [{ id: 'clg-nn', check_type_id: 'cty-walk', subject_id: 'dog-1', outcome: 'not_needed', how_recorded: 'site_tap', taken_at: today + 'T09:00:00Z' }] });
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const card = page.locator('[data-job="walk"]');
  await expect(card.locator('[data-nn]')).toHaveText('Not needed');
  await expect(card.locator('.dog-done svg')).toHaveCount(0);
});

test('Earlier, several days: a day whose not needed was undone is open again, and Done all saves it @regression', async ({ page }) => {
  const day = (n) => londonDay(-n);
  const sent = await setup(page, { check_log: [
    { id: 'clg-nn', check_type_id: 'cty-clean', area_id: 'area-1', outcome: 'not_needed', happened_at: day(1) + 'T09:00:00Z', taken_at: day(1) + 'T09:00:00Z' },
    { id: 'clg-un', check_type_id: 'cty-clean', area_id: 'area-1', outcome: 'needed', note_for_id: 'clg-nn', happened_at: day(1) + 'T09:00:00Z', taken_at: day(1) + 'T09:05:00Z' }] });
  await page.goto('cdhub/staff/#s/SITETAG2');
  await page.getByRole('button', { name: 'Earlier: several days' }).click();
  await page.getByLabel('Job').selectOption('clean');
  await page.getByLabel('First day').fill(day(1));
  await page.getByLabel('Days', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Show' }).click();
  const rows = page.locator('.job-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('.done-line')).toHaveCount(0);   // not shown as recorded
  await page.getByRole('button', { name: 'Done all' }).click();
  await expect.poll(() => sent.length).toBe(1);
});

test('a room job done twice a day: each Done is the next part, so the second press is a new row, not a repeat @regression', async ({ page }) => {
  const sent = await setup(page, { breeding_rule: [{ id: 'r1', rule_key: 'job.times_per_day.clean', value: '2', effective_from: '2026-01-01' }] });
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  const done = page.getByRole('button', { name: 'Done: Room clean' });
  await done.click();
  await expect.poll(() => sent.filter((b) => b.fields && b.fields.check_type_id === 'cty-clean').length).toBe(1);
  await expect(page.locator('[data-job="clean"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await done.click();
  await expect.poll(() => sent.filter((b) => b.fields && b.fields.check_type_id === 'cty-clean').length).toBe(2);
  expect(sent.filter((b) => b.fields && b.fields.check_type_id === 'cty-clean').map((b) => b.fields.time_given)).toEqual(['part:1', 'part:2']);
});

[['a birth date', '2026-07-01', 'part:evening'], ['no birth date', '', 'part:3']].forEach(([what, dob, third]) => test(`a young animal with ${what}: the third feed of the day is given the part its age asks for, or the next number @regression`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  const R = (rule_key, value) => ({ rule_key, value, effective_from: '2026-01-01' }), parts = ['morning', 'noon', 'evening'].flatMap((c, i) => [R(`job.day_part.${c}.at`, `${8 + i * 4}:00`), R(`job.day_part.${c}.sort`, String(i + 1))]);
  const sent = await setup(page, { subject: [{ id: 'dog-1', name: 'Pretend A', dob }], check_type: [J('feeding', 'Feeding', 'dog', { every_days: '1' })], breeding_rule: parts.concat([R('job.times_per_day.feeding', '2'), R('job.times_per_day.feeding.by_age', '0-180:3|181-:2')]),
    check_log: ['morning', 'noon'].map((c, i) => ({ id: 'c' + i, check_type_id: 'cty-feeding', subject_id: 'dog-1', outcome: 'ok', time_given: 'part:' + c, happened_at: `2026-11-12T0${i + 7}:00:00Z`, taken_at: `2026-11-12T0${i + 7}:00:00Z` })) });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Feeding' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ check_type_id: 'cty-feeding', subject_id: 'dog-1', time_given: third });
}));
