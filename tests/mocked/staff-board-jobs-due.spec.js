// Board > Jobs site screen (1 Dec 2026): jobs done every few days on dogs, rooms and litters (grooming, weight, deep clean)
// showed only after a scan, so every dog needed its own scan. The site screen now lists each such job with how many are
// due; Done saves one plain check_log add per ticked dog, room or litter. Pretend dogs, rooms and jobs; fake code and address.
const { test, expect } = require('../support/test');
const { londonDay: londonDayFromToday } = require('../support/london-day');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED/] });   // the no-signal test cuts sends off on purpose

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TYPES = [
  J('full_groom', 'Full groom', 'dog', { every_days: '28' }),
  J('weight_condition', 'Weight and condition', 'dog', { every_days: '7', asks_amount: 'true', amount_unit: 'kg' }),
  J('microchip_check', 'Microchip check', 'dog', { every_days: '365', only_groups: 'grp-breeding', effective_from: '2025-01-01' }),
  J('feed', 'Feed', 'dog', { every_days: '1' }),
  J('deep_clean', 'Deep clean', 'area', { every_days: '7' }),
  J('bowls', 'Bowls', 'none', { every_days: '1' })
];
const londonDay = (msAgo) => londonDayFromToday(-Math.round(msAgo / 86400000));   // whole London calendar days back (tests/support/london-day.js)
const at = (daysAgo) => londonDay(daysAgo * 86400000) + 'T12:00:00Z';
const LOGS = [
  { id: 'clg-old-1', check_type_id: 'cty-full_groom', subject_id: 'dog-a', outcome: 'ok', taken_at: at(2), happened_at: at(2) },     // done 2 days ago
  { id: 'clg-old-2', check_type_id: 'cty-full_groom', subject_id: 'dog-b', outcome: 'ok', taken_at: at(60), happened_at: at(60) },   // late
  { id: 'clg-old-3', check_type_id: 'cty-microchip_check', subject_id: 'dog-b', outcome: 'ok', taken_at: at(400), happened_at: at(400) }
];
const BASE_TABLES = {
  area: [{ id: 'area-1', code: 'Room 1' }],
  subject: [{ id: 'dog-a', name: 'Dog A' }, { id: 'dog-b', name: 'Dog B' }, { id: 'dog-c', name: 'Dog C' }, { id: 'dog-d', name: 'Dog D' }],
  occupancy: ['dog-a', 'dog-b', 'dog-c', 'dog-d'].map((id) => ({ subject_id: id, area_id: 'area-1', moved_in: '2025-01-01' })),
  subject_status: [{ subject_id: 'dog-d', state: 'sold', from_date: '2026-06-01' }],
  check_type: TYPES, check_log: LOGS, litter: [],
  links: [{ id: 'lnk-1', from_table: 'subject', from_id: 'dog-a', role: 'member_of', to_table: 'group', to_id: 'grp-breeding', from_date: '2026-01-01' }],
  qr_tag: [{ tag: 'DOGATAG2', kind: 'subject', ref_id: 'dog-a', active: 'true' }, { tag: 'DOGBTAG2', kind: 'subject', ref_id: 'dog-b', active: 'true' }]
};

async function setup(page, more, net) {
  const sent = [], TABLES = Object.assign({}, BASE_TABLES, more || {});
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !TABLES[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    }
    sent.push(b);
    if (net && net.down) { b.noSignal = true; return route.abort('internetdisconnected'); }   // no signal: the save never reaches the script
    if (b.action === 'add_many') {
      return route.fulfill({ headers: CORS, json: { ok: true, result: { items: b.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-new-' + i, at: new Date().toISOString() } })) } } });
    }
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'clg-new', at: new Date().toISOString() } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return sent;
}
/* every check_log row the page sent, whether one add or a list save of adds */
function rows(sent) {
  const out = [];
  sent.forEach((b) => {
    if (b.action === 'add_many') b.items.forEach((it) => out.push({ action: it.action || 'add', table: it.table, fields: it.fields }));
    else out.push({ action: b.action, table: b.table, fields: b.fields });
  });
  return out;
}

test('Board jobs site screen lists a dog job done every few days with its due dogs ticked, and Done sends one add per dog @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#m/jobs');
  const box = page.locator('[data-due-site]');
  await expect(box.locator('[data-due-job]')).toHaveCount(4);   // full groom, weight, microchip check, deep clean: not daily feed, not the site bowls
  await expect(box.locator('[data-due-job="feed"]')).toHaveCount(0);
  const card = box.locator('[data-due-job="full_groom"]');
  await expect(card.getByRole('button', { name: 'Full groom: 2 dogs due, 2 late' })).toBeVisible();
  await expect(box.locator('[data-due-job="deep_clean"] [data-due-count]')).toHaveText('1 room due, 1 late');   // never cleaned: late from the job's start
  await card.getByRole('button', { name: 'Full groom: 2 dogs due, 2 late' }).click();
  await expect(card.getByRole('checkbox')).toHaveCount(3);   // Dog D is sold: not on site
  await expect(card.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await expect(card.getByRole('checkbox', { name: 'Dog A' })).not.toBeChecked();   // groomed 2 days ago
  await expect(card.locator('[data-due-item="dog-b"] [data-due-state]')).toHaveText(/\d days late$/);
  await expect(card.locator('[data-due-item="dog-c"] [data-due-state]')).toHaveText('Never recorded, due since 29 Jan 2026');   // never groomed: late from the job's start; over 60 days shows the day it became due (2 Dec 2026)
  await card.getByRole('button', { name: 'Done: 2 dogs' }).click();
  await expect(card.locator('[data-due-msg]')).toHaveText('Saved 2 of 2.');
  const r = rows(sent);
  expect(r).toEqual([
    { action: 'add', table: 'check_log', fields: { check_type_id: 'cty-full_groom', outcome: 'ok', how_recorded: 'tapped', subject_id: 'dog-c' } },   // never groomed: the most days late, first
    { action: 'add', table: 'check_log', fields: { check_type_id: 'cty-full_groom', outcome: 'ok', how_recorded: 'tapped', subject_id: 'dog-b' } }
  ]);
  expect(sent.some((b) => b.action === 'add_site')).toBe(false);
  await expect(card.locator('[data-due-count]')).toHaveText('All done');
  await expect(card.locator('[data-due-item="dog-b"] [data-due-state]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M$/);
  await expect(card.getByRole('button', { name: 'Done: 0 dogs' })).toBeDisabled();
});

/* The owner 2 Dec 2026: a count of days late only grows; past 60 days the list shows the day it became late instead */
test('Board jobs due list shows Late since the day it became late for a job 120 days late, and the count for 60 days or fewer @regression @live', async ({ page }) => {
  const words = (iso) => { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] + ' ' + y; };
  const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const lateDays = daysBetween(addDays(at(40).slice(0, 10), 28), londonDay(0));
  await setup(page, { check_log: [
    { id: 'clg-a', check_type_id: 'cty-full_groom', subject_id: 'dog-a', outcome: 'ok', taken_at: at(148), happened_at: at(148) },   // every 28 days: late by 120
    { id: 'clg-b', check_type_id: 'cty-full_groom', subject_id: 'dog-b', outcome: 'ok', taken_at: at(40), happened_at: at(40) },     // late by 12
    { id: 'clg-c', check_type_id: 'cty-full_groom', subject_id: 'dog-c', outcome: 'ok', taken_at: at(1), happened_at: at(1) }
  ] });
  await page.goto('cdhub/staff/#m/jobs');
  const card = page.locator('[data-due-job="full_groom"]');
  await card.getByRole('button', { name: 'Full groom: 2 dogs due, 2 late' }).click();
  await expect(card.locator('[data-due-item="dog-a"] [data-due-state]')).toHaveText('Late since ' + words(londonDay(120 * 86400000)));
  await expect(card.locator('[data-due-item="dog-b"] [data-due-state]')).toHaveText(lateDays + ' days late');
  await expect(card.locator('[data-due-item]').first()).toHaveAttribute('data-due-item', 'dog-a');   // still sorted by the true days late
  await expect(card.getByRole('checkbox', { name: 'Dog A' })).toHaveAccessibleName('Dog A: Late since ' + words(londonDay(120 * 86400000)));
});

test('Board jobs weight job sends each dog its own amount, and a ticked dog with no amount is not sent and is named @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#m/jobs');
  const card = page.locator('[data-due-job="weight_condition"]');
  await card.getByRole('button', { name: 'Weight and condition: 3 dogs due, 3 late' }).click();
  await card.getByLabel('Amount (kg): Dog A').fill('21.5');
  await card.getByLabel('Amount (kg): Dog B').fill('19');
  await card.getByRole('button', { name: 'Done: 3 dogs' }).click();
  await expect(card.locator('[data-due-msg]')).toHaveText('Saved 2 of 2. Not sent, no amount: Dog C.');
  expect(rows(sent)).toEqual([
    { action: 'add', table: 'check_log', fields: { check_type_id: 'cty-weight_condition', outcome: 'ok', how_recorded: 'tapped', subject_id: 'dog-a', amount: '21.5' } },
    { action: 'add', table: 'check_log', fields: { check_type_id: 'cty-weight_condition', outcome: 'ok', how_recorded: 'tapped', subject_id: 'dog-b', amount: '19' } }
  ]);
  await expect(card.locator('[data-due-item="dog-c"] [data-due-state]')).toHaveText('Not sent: no amount');
  await expect(card.getByRole('checkbox', { name: 'Dog C' })).toBeChecked();   // still ticked, ready once the amount is typed
  await expect(card.locator('[data-due-count]')).toHaveText('1 dog due, 1 late');
});

/* The owner 2 Dec 2026 (G): a dog weighed on the weights table (BLD-weight) has its Weight and condition done for that day */
test('a dog weighed on the weights table is not due for weight and condition on the Board list @regression @live', async ({ page }) => {
  const weighed = londonDay(3 * 86400000);
  await setup(page, { weight: [{ id: 'wgt-1', subject_id: 'dog-a', performed_on: weighed, weight_kg: '20.5' }] });
  await page.goto('cdhub/staff/#m/jobs');
  const card = page.locator('[data-due-job="weight_condition"]');
  await card.getByRole('button', { name: 'Weight and condition: 2 dogs due, 2 late' }).click();
  await expect(card.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await expect(card.getByRole('checkbox', { name: 'Dog A' })).not.toBeChecked();
  await expect(card.locator('[data-due-item="dog-a"] [data-due-state]')).toHaveText(/^Next /);
  await page.goto('cdhub/staff/#s/DOGATAG2');
  await expect(page.getByRole('heading', { name: 'Dog A' })).toBeVisible();
  await expect(page.locator('[data-job="weight_condition"] .ds')).toHaveText(/^Next /);
});

test('a microchip check for breeding dogs shows only for a breeding dog, on the site list and on a dog scan @regression @live', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#m/jobs');
  const chip = page.locator('[data-due-job="microchip_check"]');
  await chip.getByRole('button', { name: 'Microchip check: 1 dog due' }).click();
  await expect(chip.getByRole('checkbox')).toHaveCount(1);
  await expect(chip.getByRole('checkbox', { name: 'Dog A' })).toBeChecked();
  await page.goto('cdhub/staff/#s/DOGBTAG2');
  await expect(page.getByRole('heading', { name: 'Dog B' })).toBeVisible();
  await expect(page.locator('[data-job="weight_condition"]')).toBeVisible();
  await expect(page.locator('[data-job="microchip_check"]')).toHaveCount(0);
  await page.goto('cdhub/staff/#s/DOGATAG2');
  await expect(page.getByRole('heading', { name: 'Dog A' })).toBeVisible();
  await expect(page.locator('[data-job="microchip_check"]')).toBeVisible();
});

/* every request id the page sent for check_log rows, whether one add or inside a list save */
function ids(sent) {
  const out = [];
  sent.forEach((b) => { if (b.action === 'add_many') b.items.forEach((it) => out.push(it.request_id || it.requestId)); else if (b.table === 'check_log') out.push(b.request_id || b.requestId); });
  return out;
}

test('no signal at Done: N dogs: each dog\'s row is kept on the phone and sent by itself once the signal is back, with the same request ids and no second row @regression @live', async ({ page }) => {
  test.setTimeout(120000);   // allows the once-a-minute retry (see the poll below)
  const net = { down: true };
  const sent = await setup(page, null, net);
  await page.goto('cdhub/staff/#m/jobs');
  const card = page.locator('[data-due-site] [data-due-job="full_groom"]');
  await card.getByRole('button', { name: 'Full groom: 2 dogs due, 2 late' }).click();
  await card.getByRole('button', { name: 'Done: 2 dogs' }).click();
  await expect.poll(() => sent.length).toBeGreaterThan(0);                                   // it tried
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length);
  await expect.poll(kept).toBeGreaterThan(0);                                                // kept on the phone, not lost
  const first = [...new Set(ids(sent))];
  expect(first).toHaveLength(2);                                                             // one row per dog, each with its own id
  first.forEach((id) => expect(id, 'each row carries a request id').toBeTruthy());
  const before = sent.length;
  // the signal comes back: nobody taps again, the kept rows go by themselves
  net.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(kept, { timeout: 75000 }).toBe(0);   // a send already under way when the signal returns is tried again within the minute
  const reached = sent.slice(before).filter((b) => !b.noSignal);                             // the tries that reached the script
  ids(sent.slice(before)).forEach((id) => expect(first).toContain(id));                      // any try carries one of the kept ids
  const again = ids(reached);
  expect(again.slice().sort()).toEqual(first.slice().sort());                                // the same two ids, each sent once
  expect(rows(reached).map((r) => r.fields.subject_id).sort()).toEqual(['dog-b', 'dog-c']);
  await page.waitForTimeout(500);
  expect(ids(sent.slice(before).filter((b) => !b.noSignal))).toHaveLength(2);
});
