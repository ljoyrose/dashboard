// Import missing records, under More > Import & export: one tab of the template sheet as CSV. Every row is checked and counted first;
// nothing is saved before the press; rows already on file are skipped; each save goes through the pretend save script.
// Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id';
const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const day = (n) => { const d = new Date(london(new Date()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

async function openGaps(page, guard, logs = [], readings = [], occupancy = ['sub-a,area-1,Resident,,2024-01-01', 'sub-b,area-2,Resident,,2024-01-01'], more = [], logH = LOG_H) {
  const w = guard.world;
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort,area_value,m2_confirmed,m2_note', ['area-1,Room 1,cabins,1,12,yes,invented', 'area-2,Room 2,cabins,1,10,yes,invented']));
  put(w, 'BLD-subject.csv', csv('id,name,sex,dob,kind,neuter_status', ['sub-a,Dog A,F,2022-03-01,Adult,entire', 'sub-b,Dog B,M,2021-06-15,Adult,entire']));
  put(w, 'BLD-subject_status.csv', csv('subject_id,state', ['sub-a,active', 'sub-b,active']));
  put(w, 'BLD-occupancy.csv', csv('id,subject_id,area_id,classification,off_site_kind,moved_in,moved_out', occupancy.map((r, i) => `occ-${i + 1},${r},`)));
  put(w, 'BLD-litter.csv', csv('id,dam_subject_id,sire_subject_id,born_on,notes,pairing', ['lit-1,sub-a,sub-b,2026-01-20,invented,Litter 1']));
  put(w, 'BLD-thermometer.csv', csv('id,tenant_id,name,area_id,made_at,made_by', ['thm-1,t,Thermo 1,area-1,,']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line',
    'j2,t,room_clean,Pretend room cleaned,area,true,2020-01-01,,1,,,Cleaning,',
    'j3,t,dog_groom,Pretend groom,dog,true,2020-01-01,,7,,,Care,',
    'j4,t,litter_check,Pretend litter check,litter,true,2020-01-01,,30,,,Care,',
    'cty-round_presence-1,t,round.presence,Present,dog,true,2020-01-01,,1,,,,'
  ].concat(more)));
  put(w, 'BLD-check_log.csv', csv(logH, logs));
  put(w, 'BLD-field_visibility.csv', csv('id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason', ['fv-t1,t,area,*,aud-staff,yes,,,test,2026-10-16,every row']));   // Settings on: the owner's page
  put(w, 'BLD-area_reading.csv', csv('id,tenant_id,area_id,thermometer_id,reading_type,min_c,max_c,period_start,taken_at,taken_by,corrects_id', readings));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('#main .adm-card[data-go="imports"]').click();
  await expect(page.locator('#impImport')).toBeVisible();
  await expect(page.locator('[data-fold="impImport"]')).toHaveJSProperty('open', true);
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'pretend-staff-1' }); }, SINK);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    bodies.push(b);
    const one = (rid) => ({ request_id: rid, ok: true, result: { status: 'saved', id: 'new-' + rid, at: new Date().toISOString() } });
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map((it) => one(it.request_id)) } } : { ok: true, result: one(b.request_id).result };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return bodies;
}
/** Every save the script was asked for, one per row: {table, action, fields}, a list save opened up. */
const sent = (bodies) => bodies.flatMap((b) => (b.action === 'add_many' ? b.items.map((it) => ({ table: it.table, action: 'add', fields: it.fields, request_id: it.request_id })) : [{ table: b.table, action: b.action, fields: b.fields, request_id: b.request_id }]));
async function choose(page, name, text) {
  await page.locator('[data-imp-file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
}
async function counts(page) {
  const c = page.locator('[data-gaps-counts]');
  await expect(c).toBeVisible();
  const n = async (k) => Number(await c.locator(`[data-n="${k}"] b`).textContent());
  return { ready: await n('ready'), have: await n('have'), blank: await n('blank'), bad: await n('bad') };
}

test('Import missing records, Daily jobs: room jobs and whole-site jobs are counted, one already on file is skipped, and each save is marked import @regression @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [`l1,t,j2,area-1,,,,ok,${day(3)}T09:00:00Z,,${day(3)}T09:00:00Z,Staff,,,tapped,`]);
  await choose(page, 'daily.csv', [
    'Fill in one row per job and day,,,,,,,,,,',
    'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id',
    `${day(2)},Pretend bowls washed,,,,done,,,,,`,
    `${day(2)},Pretend room cleaned,Room 1,,,done,,,,,`,
    `${day(3)},Pretend room cleaned,Room 1,,,done,,,,,`,
    `${day(9)},Anything,Nope,,,concern,Door left open,room_clean,area-2,,`,
    `${day(2)},Pretend room cleaned,Room 2,,,,,,,,`,
    `${day(2)},Pretend room cleaned,Room 9,,,done,,,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Daily jobs');
  expect(await counts(page)).toEqual({ ready: 3, have: 1, blank: 1, bad: 1 });
  await expect(page.locator('[data-gaps-why]')).toContainText('Room 9 not found');
  expect(bodies).toEqual([]);   // nothing saved before the press
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 3, not saved 0.');
  const s = sent(bodies);
  expect(s.find((x) => x.action === 'add_site')).toMatchObject({ table: 'check_log', fields: { check_type_id: 'j1', outcome: 'ok', how_recorded: 'import', happened_at: day(2) + 'T12:00:00Z' } });
  const adds = s.filter((x) => x.action === 'add').map((x) => x.fields).sort((a, b) => a.area_id.localeCompare(b.area_id));
  expect(adds).toEqual([
    { check_type_id: 'j2', outcome: 'ok', how_recorded: 'import', happened_at: day(2) + 'T12:00:00Z', area_id: 'area-1' },
    { check_type_id: 'j2', outcome: 'concern', how_recorded: 'import', happened_at: day(9) + 'T12:00:00Z', area_id: 'area-2', note: 'Door left open', confirm_unusual: 'yes' }
  ]);
  expect(s).toHaveLength(3);
});

test('Import missing records, Daily jobs and Presence: a row dated today before noon is sent at now, never a time still to come @regression', async ({ page, guard }) => {
  // live 19 Dec 2026: rows dated today, imported at 11:04, went at 12:00 and were refused "happened_at: That time is in the future."
  await page.clock.setFixedTime(new Date('2026-12-19T11:04:50Z'));
  const bodies = await openGaps(page, guard);
  await choose(page, 'daily.csv', 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\n2026-12-18,Pretend room cleaned,Room 1,,,done,,,,,\n2026-12-19,Pretend room cleaned,Room 2,,,done,,,,,\n2026-12-19,Pretend bowls washed,,,,done,,,,,\n');
  expect(await counts(page)).toEqual({ ready: 3, have: 0, blank: 0, bad: 0 });
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 3, not saved 0.');
  const at = Object.fromEntries(sent(bodies).map((x) => [x.fields.area_id || x.fields.check_type_id, x.fields.happened_at]));
  expect(at).toEqual({ 'area-1': '2026-12-18T12:00:00Z', 'area-2': '2026-12-19T11:04:50.000Z', j1: '2026-12-19T11:04:50.000Z' });
  await choose(page, 'presence.csv', 'date,room,dog,present,note,dog_id,room_id\n2026-12-19,Room 1,Dog A,present,,,\n');
  await page.locator('[data-gaps-go]').click();
  await expect.poll(() => sent(bodies).filter((x) => x.fields.item === 'present').map((x) => x.fields.happened_at)).toEqual(['2026-12-19T11:04:50.000Z']);
});

test('Import missing records, Non-daily jobs: done_on is the record date, target_kind and target_id name the dog, a blank done_on is not filled in @regression @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [`l1,t,j3,,sub-a,,,ok,${day(3)}T09:00:00Z,,${day(3)}T09:00:00Z,Staff,,,tapped,`]);
  await choose(page, 'nondaily.csv', [
    'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id',
    `${day(2)},Pretend groom,,Dog A,,done,,${day(40)},${day(33)},7,,dog,sub-b`,
    `${day(2)},Pretend litter check,,,Litter 1,not done,Vet visit moved,,,30,,,`,
    `${day(3)},Pretend groom,,Dog A,,done,,,,7,,,`,
    `,Pretend groom,,Dog B,,done,,,,7,,,`,
    `${day(2)},Pretend groom,,Dog B,,,,,,7,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Non-daily jobs');
  expect(await counts(page)).toEqual({ ready: 2, have: 1, blank: 2, bad: 0 });
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 2, not saved 0.');
  const f = sent(bodies).map((x) => { expect(x).toMatchObject({ table: 'check_log', action: 'add' }); return x.fields; }).sort((a, b) => a.check_type_id.localeCompare(b.check_type_id));
  expect(f).toEqual([
    { check_type_id: 'j3', outcome: 'ok', how_recorded: 'import', happened_at: day(2) + 'T12:00:00Z', subject_id: 'sub-b' },
    { check_type_id: 'j4', outcome: 'not_done', how_recorded: 'import', happened_at: day(2) + 'T12:00:00Z', litter_id: 'lit-1', note: 'Vet visit moved' }
  ]);
});

test('Import missing records, Presence: present and not here with a note are saved as Present rows, one already recorded is skipped @regression @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [`l1,t,cty-round_presence-1,area-1,sub-a,present,,recorded,${day(3)}T12:00:00Z,,${day(3)}T12:00:00Z,Staff,,,tapped,`]);
  await choose(page, 'presence.csv', [
    'date,room,dog,present,note,dog_id,room_id',
    `${day(2)},Room 1,Dog A,present,,,`,
    `${day(2)},,Dog B,not here,At the vet,,area-2`,
    `${day(3)},Room 1,Dog A,present,,,`,
    `${day(4)},Room 2,Dog B,not here,,,`,
    `${day(5)},Room 2,Dog B,,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Presence');
  expect(await counts(page)).toEqual({ ready: 2, have: 1, blank: 1, bad: 1 });
  await expect(page.locator('[data-gaps-why]')).toContainText('not here needs a note');
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 2, not saved 0.');
  const f = sent(bodies).map((x) => { expect(x).toMatchObject({ table: 'check_log', action: 'add' }); return x.fields; }).sort((a, b) => a.subject_id.localeCompare(b.subject_id));
  expect(f).toEqual([
    { check_type_id: 'cty-round_presence-1', subject_id: 'sub-a', item: 'present', outcome: 'recorded', happened_at: day(2) + 'T12:00:00Z', how_recorded: 'import', area_id: 'area-1' },
    { check_type_id: 'cty-round_presence-1', subject_id: 'sub-b', item: 'not here', outcome: 'recorded', happened_at: day(2) + 'T12:00:00Z', how_recorded: 'import', area_id: 'area-2', note: 'At the vet' }
  ]);
});

test('Import missing records (owner only): a Daily jobs row and a Present row dated before the job started are taken on its earliest row; the Round keeps refusing that day @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [], [], undefined, [`j5,t,late_room,Pretend late room job,area,true,${day(5)},,1,,,Cleaning,`]);
  const start = day(5);
  await page.evaluate((d) => { T['BLD-check_type.csv'].forEach((r) => { if (r.id === 'cty-round_presence-1') r.effective_from = d; }); }, start);
  await choose(page, 'daily.csv', ['date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id', `${day(20)},Pretend late room job,Room 1,,,done,,,,,`].join('\n') + '\n');
  expect(await counts(page)).toEqual({ ready: 1, have: 0, blank: 0, bad: 0 });
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await choose(page, 'presence.csv', ['date,room,dog,present,note,dog_id,room_id', `${day(20)},Room 1,Dog A,present,,,`].join('\n') + '\n');
  expect(await counts(page)).toEqual({ ready: 1, have: 0, blank: 0, bad: 0 });
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  expect(sent(bodies).map((x) => x.fields)).toEqual([
    { check_type_id: 'j5', outcome: 'ok', how_recorded: 'import', happened_at: day(20) + 'T12:00:00Z', area_id: 'area-1', confirm_unusual: 'yes' },
    { check_type_id: 'cty-round_presence-1', subject_id: 'sub-a', item: 'present', outcome: 'recorded', happened_at: day(20) + 'T12:00:00Z', how_recorded: 'import', area_id: 'area-1', confirm_unusual: 'yes' }
  ]);
  // the day-to-day reading is unchanged: no Present row is in force that day, and the job row still starts on its own date
  expect(await page.evaluate((d) => presenceType(d), day(20))).toBeNull();
  expect(await page.evaluate(() => T['BLD-check_type.csv'].find((r) => r.id === 'j5').effective_from)).toBe(start);
});

test('Import missing records, Temperatures: readings go through the readings import, a slot already read is skipped, ids win over names @regression @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [], [`rdg-1,t,area-1,thm-1,temperature,14.0,19.0,${day(3)}T00:00:00+00:00,${day(3)}T08:00:00Z,Staff,`]);
  await choose(page, 'temps.csv', [
    'Temperatures,,,,,,,,,',
    'date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id',
    `${day(2)},Room 1,Thermo 1,overnight,15,20,,,,`,
    `${day(3)},Room 1,Thermo 1,overnight,15,20,,,,`,
    `${day(2)},Room 1,Thermo 1,day,,,,,,`,
    `${day(2)},Nope,Nope,day,16.5,22,,Heater on,area-1,thm-1`,
    `${day(2)},Room 9,,day,16,22,,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Temperatures');
  await expect(page.locator('[data-gaps-preview] thead')).toContainText('date');
  await expect(page.locator('[data-gaps-preview] thead')).toContainText('thermometer');
  await expect(page.locator('[data-gaps-preview] thead')).toContainText('min');
  await expect(page.locator('[data-gaps-preview] thead')).toContainText('max');
  await expect(page.locator('[data-gaps-preview]')).not.toContainText('Who or where');
  expect(await counts(page)).toEqual({ ready: 2, have: 1, blank: 1, bad: 1 });
  // the values are checked before Import; a one-thermometer room shows its code once (owner, 20 Dec 2026)
  const tr = page.locator('.gaps-t tbody tr');
  await expect(tr.nth(0).locator('td')).toHaveText([/\d/, /\d{1,2} \w{3} \d{4}/, 'Room 1', '', 'overnight', '15', '20', '', '', 'ready']);
  await expect(tr.nth(3).locator('td').nth(5)).toHaveText('16.5');
  await expect(tr.nth(3).locator('td').nth(6)).toHaveText('22');
  await expect(tr.nth(3).locator('td').nth(8)).toHaveText('Heater on');
  for (const width of [390, 600, 780, 840]) {   // below 900 px each row is a line, with no sideways scroll
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator('.gaps-t thead')).toBeHidden();
    await expect(tr.nth(0).locator('td[data-col="min"]')).toBeVisible();
    expect(await tr.nth(0).locator('td[data-col="min"]').evaluate((el) => getComputedStyle(el, '::before').content)).toContain('min');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 2, not saved 0.');
  const ps = await page.evaluate((d) => [isoAt(d, '00'), isoAt(d, '12')], day(2));
  const s = sent(bodies).sort((a, b) => a.fields.period_start.localeCompare(b.fields.period_start));
  expect(s.map((x) => [x.table, x.action, x.request_id])).toEqual([
    ['area_reading', 'add', `rimp-area-1-thm-1-${day(2)}-00`], ['area_reading', 'add', `rimp-area-1-thm-1-${day(2)}-12`]
  ]);
  expect(s.map((x) => x.fields)).toEqual([
    { area_id: 'area-1', period_start: ps[0], read_method: 'typed', thermometer_id: 'thm-1', min_c: '15.0', max_c: '20.0' },
    { area_id: 'area-1', period_start: ps[1], read_method: 'typed', thermometer_id: 'thm-1', min_c: '16.5', max_c: '22.0', mitigation_note: 'Heater on' }
  ]);
});

/** The save script's status answer (?status=1, a GET with no code): only its version matters here. Counted, never a save. */
async function scriptAt(page, version) {
  const asked = [];
  await page.evaluate((url) => localStorage.setItem('cdhub.sink.url', url), SINK);
  await page.route((u) => u.href.startsWith(SINK + '?status=1'), async (route) => {
    asked.push(route.request().method());
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version, saveEnabled: true, tables: [] }) });
  });
  return asked;
}

test('Import missing records, Location: past days are saved as closed past stays, a later day as a move, days already covered are skipped @regression @live', async ({ page, guard }) => {
  // Dog A is in Room 1 from 10 days ago. Dog B was in Room 1 from 60 days ago and is in Room 2 from 30 days ago.
  const bodies = await openGaps(page, guard, [], [], ['sub-a,area-1,Resident,,' + day(10), 'sub-b,area-1,Resident,,' + day(60), 'sub-b,area-2,Resident,,' + day(30)]);
  const asked = await scriptAt(page, '1.5.0');
  await choose(page, 'location.csv', [
    'date,dog,room,note,last_known_room,dog_id',
    `${day(12)},Dog A,Room 2,,Room 1,`,
    `${day(11)},Dog A,Room 2,,Room 1,`,
    `${day(5)},Dog A,Room 1,,Room 1,`,
    `${day(3)},Dog A,Room 2,,Room 1,`,
    `${day(2)},Dog A,Room 2,,Room 1,`,
    `${day(70)},Nope,Room 1,,,sub-b`,
    `${day(45)},Dog B,Room 2,,,`,
    `${day(4)},Dog A,,,,`,
    `${day(12)},Dog A,Room 1,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Location');
  expect(asked).toEqual(['GET']);
  expect(await counts(page)).toEqual({ ready: 4, have: 2, blank: 1, bad: 2 });
  await expect(page.locator('[data-gaps-why]')).toContainText('on file in Room 1 that day');
  await expect(page.locator('[data-gaps-why]')).toContainText('repeated in this file');
  await expect(page.locator('tr[data-state="have"]').nth(1)).toContainText('covered by row 5 in this file');
  expect(bodies).toEqual([]);   // nothing saved before the press
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 4, not saved 0.');
  const s = sent(bodies);
  expect(s.map((x) => [x.table, x.action])).toEqual(Array(4).fill(['occupancy', 'add']));
  // oldest first; a past day is closed (moved_out = moved_in) so it never becomes the room; the day after the latest move is a move; no how_recorded (occupancy has no such column)
  expect(s.map((x) => x.fields)).toEqual([
    { subject_id: 'sub-b', area_id: 'area-1', moved_in: day(70), moved_out: day(70) },
    { subject_id: 'sub-a', area_id: 'area-2', moved_in: day(12), moved_out: day(12) },
    { subject_id: 'sub-a', area_id: 'area-2', moved_in: day(11), moved_out: day(11) },
    { subject_id: 'sub-a', area_id: 'area-2', moved_in: day(3) }
  ]);
});

test('Import missing records, Location: an older save script imports nothing and offers no Import button', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  const asked = await scriptAt(page, '1.4.0');
  await choose(page, 'location.csv', `date,dog,room,note,last_known_room,dog_id\n${day(2)},Dog A,Room 2,,Room 1,\n`);
  await expect(page.locator('[data-gaps-off]')).toHaveText('Location import needs a save script change; nothing was imported.');
  await expect(page.locator('[data-gaps-go]')).toHaveCount(0);
  expect(asked).toEqual(['GET']);
  expect(bodies).toEqual([]);
});

async function openTemplates(page) {
  await page.locator('[data-fold="impTpl"]').evaluate((d) => { d.open = true; });
}
async function openExport(page) {
  await page.locator('[data-fold="impExp"]').evaluate((d) => { d.open = true; });
}

test('Import missing records, Download a template: each button saves its tab as CSV made on the page, and that file reads back as the same tab @live', async ({ page, guard }) => {
  await openGaps(page, guard);
  await openTemplates(page);
  const row = page.locator('#impTpl');
  await expect(row.locator('[data-gaps-tpl]')).toHaveText(['Daily jobs', 'Non-daily jobs', 'Item jobs', 'Presence', 'Temperatures', 'Location']);
  for (const [name, file, head] of [['Daily jobs', 'import-daily-jobs.csv', 'date,job,room,dog,litter,outcome'], ['Item jobs', 'import-item-jobs.csv', 'date,job,item,outcome,note,job_key,item_id'], ['Location', 'import-location.csv', 'date,dog,room,note,last_known_room,dog_id,room_id']]) {
    const asked = [];
    const watch = (r) => { if (!r.url().startsWith('blob:') && !/gaps-import\.js/.test(r.url())) asked.push(r.url()); };
    page.on('request', watch);
    const [dl] = await Promise.all([page.waitForEvent('download'), row.locator('[data-gaps-tpl]', { hasText: new RegExp(`^${name}$`) }).click()]);
    page.off('request', watch);
    expect(dl.suggestedFilename()).toBe(file);
    const text = require('fs').readFileSync(await dl.path(), 'utf8');
    const lines = text.split('\r\n');
    expect(lines[0]).toMatch(/^".*17\/11\/2026.*Ids win over names\."$/);
    expect(lines[1].startsWith(head)).toBe(true);
    expect(lines[2]).toMatch(/^"EXAMPLE 17\/11\/2026",/);   // one example row under the headings, never saved
    expect(lines.slice(3).filter((l) => !l.startsWith('"NAMES"'))).toEqual(['']);   // then the names on file, never imported
    expect(asked).toEqual([]);   // made on the page: nothing fetched for it
    await expect(page.locator('[data-gaps-msg]')).toContainText(file);
    await choose(page, file, text);
    // The file is read and planned after its scripts load (slower against the live site); its redraw would clear the
    // next template's message, so wait for the plan before the next button.
    await page.waitForFunction(() => !!(window.GAPS && window.GAPS.plan));
    await expect(page.locator('[data-gaps-preview]')).not.toContainText('heading row was not found');
  }
});

test('Import & export opens from its button on Settings for the owner, holds one Import fold, and Compliance no longer does @live', async ({ page, guard }) => {
  await openGaps(page, guard);
  await expect(page.locator('main h2').first()).toHaveText('Import & export');
  await expect(page.locator('[data-fold="impImport"]')).toHaveJSProperty('open', true);
  await expect(page.locator('[data-fold="impTpl"]')).toHaveJSProperty('open', false);
  await expect(page.locator('[data-fold="impExp"]')).toHaveJSProperty('open', false);
  await expect(page.locator('[data-imp-file]')).toHaveCount(1);
  await expect(page.locator('main')).not.toContainText('Pick its record type above');
  await expect(page.locator('main')).not.toContainText('Import missing records');
  await expect(page.locator('main')).not.toContainText('Import a file');
  await openTemplates(page);
  const kinds = page.locator('[data-imp-kind] option');
  await expect(kinds).toHaveCount(26);
  await expect(kinds.first()).toHaveText('Job records');
  await expect(page.locator('[data-imp-kind] option[value="person"]')).toHaveText('People (wait for your approval)');
  await expect(page.locator('[data-imp-kind] option[value="code_vaults"]')).toHaveCount(0);
  await expect(page.locator('[data-imp-job] option')).toHaveText(['Present', 'Pretend bowls washed', 'Pretend groom', 'Pretend litter check', 'Pretend room cleaned']);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await expect(page.locator('h2', { hasText: 'Compliance' })).toBeVisible();
  await expect(page.locator('#impImport')).toHaveCount(0);
});

test('Import & export, Download a template: a record type and one job, made on the page from the save script rules @live', async ({ page, guard }) => {
  await openGaps(page, guard);
  await openTemplates(page);
  const asked = [];
  page.on('request', (r) => { if (!r.url().startsWith('blob:')) asked.push(new URL(r.url()).pathname.split('/').pop()); });
  await page.locator('[data-imp-kind]').selectOption('items');
  let [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-imp-dl]').click()]);
  expect(dl.suggestedFilename()).toBe('import-items.csv');
  let lines = require('fs').readFileSync(await dl.path(), 'utf8').split('\r\n');
  expect(lines[0]).toMatch(/^"Items: one row per record\. Needed: item_no, name, kind_key;/);
  expect(lines[1]).toBe('item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note');
  await expect(page.locator('[data-imp-msg]')).toHaveText('Downloaded import-items.csv.');
  await page.locator('[data-imp-job]').selectOption('j2');
  [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-imp-job-dl]').click()]);
  expect(dl.suggestedFilename()).toBe('import-job-pretend-room-cleaned.csv');
  lines = require('fs').readFileSync(await dl.path(), 'utf8').split('\r\n');
  expect(lines[0]).toMatch(/^"?Job: Pretend room cleaned: one row per record\..*\[fixed: check_type_id=j2\]"?$/);
  expect(lines[1]).toBe('area,area_id,outcome,happened_at,note');   // a room job: its room, no other record, no job column
  expect(asked).toEqual(['import-specs.json']);   // the rules, once; the template itself is made on the page
});

/** The pretend save script's status: which tables are switched on. */
async function tablesOn(page, on, version = '1.5.37') {
  await page.evaluate((url) => localStorage.setItem('cdhub.sink.url', url), SINK);
  await page.unroute((u) => u.href.startsWith(SINK + '?status=1')).catch(() => {});
  await page.route((u) => u.href.startsWith(SINK + '?status=1'), (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, version, saveEnabled: true, tables: Object.keys(on).map((key) => ({ key, on: on[key] })) }) }));
}
async function importFile(page, kind, name, text) {
  await page.locator('[data-imp-file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  await expect(page.locator('[data-imp-counts]')).toBeVisible();
}
const ITEMS = '"Items: one row per record."\nitem_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note\n';

test('Import & export, Import a file: items are checked, one already on file is skipped, one with a problem says why, the ready one is saved through the normal add @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-items.csv', csv('id,item_no,name,kind_key', ['itm-1,T-001,Pretend item one,test_kind']));
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { items: true });
  await importFile(page, 'items', 'items.csv', ITEMS + 'T-001,Pretend item one,test_kind,,,,,,,,\nT-002,Pretend item two,test_kind,,,,,01/02/2025,,,\nT-003,,test_kind,,,,,,,,\n');
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-bad]')).toHaveText('Row 5 has no name. Add one to import it.');
  expect(bodies).toEqual([]);   // nothing saved before the press
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('Saved 1, not saved 0.');
  expect(sent(bodies)).toEqual([{ table: 'items', action: 'add', fields: { item_no: 'T-002', name: 'Pretend item two', kind_key: 'test_kind', made_on: '2025-02-01' }, request_id: expect.any(String) }]);
});

test('Import a file: once rows are saved the button reads Close, and Close keeps the saved line @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { items: true });
  await importFile(page, 'items', 'items.csv', ITEMS + 'T-002,Pretend item two,test_kind,,,,,,,,\n');
  await expect(page.locator('[data-imp-preview] [data-imp-cancel]')).toHaveText('Cancel');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('Saved 1, not saved 0.');
  await expect(page.locator('[data-imp-preview] [data-imp-cancel]')).toHaveText('Close');
  await page.locator('[data-imp-preview] [data-imp-cancel]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('Saved 1, not saved 0.');
  await expect(page.locator('[data-imp-counts]')).toHaveCount(0);
  expect(sent(bodies)).toHaveLength(1);
});

test('Import a missing-records file: once rows are saved the button reads Close, and Close keeps the saved line @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await choose(page, 'daily.csv', DAILY_CSV);
  await expect(page.locator('[data-gaps-cancel]')).toHaveText('Cancel');
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await expect(page.locator('[data-gaps-cancel]')).toHaveText('Close');
  await page.locator('[data-gaps-cancel]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await expect(page.locator('[data-gaps-go], [data-gaps-cancel]')).toHaveCount(0);
  expect(sent(bodies)).toHaveLength(1);
});

test('Import & export, Import a file: a table switched off is checked but nothing is saved, and it says so', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { items: false });
  await importFile(page, 'items', 'items.csv', ITEMS + 'T-002,Pretend item two,test_kind,,,,,,,,\n');
  await expect(page.locator('[data-imp-stop]')).toHaveText('Not switched on yet: nothing will be saved.');
  await expect(page.locator('[data-imp-counts] [data-n="held"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  expect(bodies).toEqual([]);
});

test('Import & export, Import a file: a job template fills its job in, and a room by name becomes its id @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { check_log: true });
  await openTemplates(page);
  await page.locator('[data-imp-job]').selectOption('j2');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-imp-job-dl]').click()]);
  const text = require('fs').readFileSync(await dl.path(), 'utf8');
  await importFile(page, '', 'job.csv', text + `Room 1,,ok,${day(3)},\r\n`);
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-old]')).toHaveCount(0);
  await importFile(page, '', 'job.csv', text + `Room 1,,ok,${day(3)},\r\nRoom 1,,ok,${day(10)},\r\nRoom 1,,ok,${day(12)},\r\n`);
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('3');
  await expect(page.locator('[data-imp-old]')).toHaveText('2 rows are dated more than 7 days ago; saving confirms them');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('Saved 3, not saved 0.');
  const out = sent(bodies);
  expect(out[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'j2', area_id: 'area-1', outcome: 'ok', happened_at: `${day(3)}T12:00:00Z`, how_recorded: 'import' } });
  expect(out[0].fields.confirm_unusual).toBeUndefined();
  expect(out[1].fields).toMatchObject({ happened_at: `${day(10)}T12:00:00Z`, confirm_unusual: 'yes' });
  expect(out[2].fields).toMatchObject({ happened_at: `${day(12)}T12:00:00Z`, confirm_unusual: 'yes' });
});

test('Import & export, Import a file: people are sent to wait for approval, and the check says how many', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { person: true });
  await importFile(page, 'person', 'people.csv', '"People: one row per record."\nfull_name,known_as\nTEST person A,A\nTEST person B,\n');
  await expect(page.locator('[data-imp-note]')).toHaveText('2 rows will wait for your approval.');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveAttribute('data-imp-done', '');
  expect(sent(bodies).map((b) => [b.table, b.fields.full_name])).toEqual([['person', 'TEST person A'], ['person', 'TEST person B']]);
});

const today = () => day(0);
test('Import & export, Export: job records come out in their template layout with names beside ids, and read back as already on file @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard, [`l1,t,j2,area-1,,,,ok,${day(3)}T09:00:00Z,Door shut,${day(3)}T09:00:00Z,Staff,,,tapped,`, `l2,t,j3,,sub-a,,,concern,${day(4)}T09:00:00Z,,${day(4)}T09:00:00Z,Staff,,,tapped,`]);
  const asked = [];
  page.on('request', (r) => { if (!r.url().startsWith('blob:')) asked.push(new URL(r.url()).pathname.split('/').pop()); });
  await openExport(page);
  await page.locator('[data-exp-kind]').selectOption('check_log');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exp-dl]').click()]);
  expect(dl.suggestedFilename()).toBe(`export-check-log-${today()}.csv`);
  const text = require('fs').readFileSync(await dl.path(), 'utf8'), lines = text.split('\r\n');
  expect(lines[0]).toMatch(/^"?Job records: one row per record\./);
  expect(lines[1]).toMatch(/^check_type,check_type_id,area,area_id,subject,subject_id,/);
  expect(lines[2]).toMatch(new RegExp(`^Pretend room cleaned,j2,Room 1,area-1,,,.*,ok,${day(3)}T09:00:00Z,Door shut`));
  expect(lines[3]).toMatch(/^Pretend groom,j3,,,Dog A,sub-a,/);
  expect(lines[4]).toBe('');
  await expect(page.locator('[data-exp-msg]')).toHaveText(`Downloaded export-check-log-${today()}.csv: 2 records.`);
  expect(asked).toEqual(['import-specs.json']);   // made on the page from rows it already has
  await tablesOn(page, { check_log: true });
  await importFile(page, 'check_log', 'back.csv', text);
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('2');
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('0');
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  expect(bodies).toEqual([]);
});

test('Import & export, Export: items test history lists every test of every item, loading the Items code only when pressed @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-items.csv', csv('id,item_no,name,kind_key,created_at', ['itm-1,T-001,Pretend item one,test_kind,2025-01-01T00:00:00Z', 'itm-2,T-002,Pretend item two,test_kind,2025-01-01T00:00:00Z']));
  put(guard.world, 'BLD-item_kinds.csv', csv('kind_key,label', ['test_kind,Pretend kind']));
  const H = LOG_H + ',item_id';
  await openGaps(page, guard, [`l1,t,j5,,,,,ok,${day(30)}T09:00:00Z,,${day(30)}T09:00:00Z,Staff,,,tapped,,itm-1`, `l2,t,j5,,,,,concern,${day(400)}T09:00:00Z,Worn,${day(400)}T09:00:00Z,Staff,,,tapped,,itm-1`],
    [], undefined, ['j5,t,item_test,Pretend item test,item,true,2020-01-01,,365,,,,'], H);
  const asked = [];
  page.on('request', (r) => { if (!r.url().startsWith('blob:')) asked.push(new URL(r.url()).pathname.split('/').pop()); });
  await openExport(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exp-items]').click()]);
  expect(dl.suggestedFilename()).toBe(`items-test-history-${today()}.csv`);
  const lines = require('fs').readFileSync(await dl.path(), 'utf8').trim().split('\r\n');
  expect(lines[0]).toBe('item_no,name,kind,room,archived,test,done_on,outcome,readings,note,by');
  const one = lines.filter((l) => l.startsWith('T-001,'));
  expect(one).toEqual([`T-001,Pretend item one,Pretend kind,,,Pretend item test,${day(30)},ok,,,Staff`, `T-001,Pretend item one,Pretend kind,,,Pretend item test,${day(400)},concern,,Worn,Staff`]);
  expect(lines).toContain('T-002,Pretend item two,Pretend kind,,,,,,,,');   // never tested: still listed
  await expect(page.locator('[data-exp-msg]')).toHaveText(`Downloaded items-test-history-${today()}.csv.`);
  expect(asked.filter((x) => x === 'items-view.js')).toHaveLength(1);
});

test('Import & export, sales and moves off site: approved people only, an existing animal, rows wait for approval, and a move off site waits for the script that keeps its date @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-person.csv', csv('id,full_name,known_as', ['per-a,TEST person A,A']));
  put(guard.world, 'BLD-household.csv', csv('id,name,primary_person_id,stage', ['hh-1,TEST household,per-a,enquiry']));
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { sale: true, occupancy_out: true }, '1.5.41');
  const SALE = '"Sales: one row per record."\nsubject,subject_id,person,person_id,household,household_id,deposit,deposit_date,sold_on,price\n';
  await importFile(page, 'sale', 'sales.csv', SALE + `Dog A,,TEST person A,,TEST household,,,,${day(20)},1500\nDog B,,TEST person B,,TEST household,,,,${day(20)},1500\n`);
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-bad]')).toHaveText('Row 4: person not found among approved records: approve the people first: TEST person B');
  await expect(page.locator('[data-imp-note]')).toHaveText('1 row will wait for your approval.');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveAttribute('data-imp-done', '');
  expect(sent(bodies)).toEqual([{ table: 'sale', action: 'add', fields: { subject_id: 'sub-a', person_id: 'per-a', household_id: 'hh-1', sold_on: day(20), price: '1500' }, request_id: expect.any(String) }]);

  const OUT = '"Moves off site: one row per record."\nsubject,subject_id,off_site_kind,classification_note,moved_in\n';
  await importFile(page, 'occupancy_out', 'out.csv', OUT + `Dog B,,sold,,${day(20)}\n`);
  await expect(page.locator('[data-imp-note]')).toHaveText('1 row will wait for your approval.');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toHaveAttribute('data-imp-done', '');
  expect(sent(bodies)[1]).toMatchObject({ table: 'occupancy_out', action: 'add', fields: { subject_id: 'sub-b', off_site_kind: 'sold', moved_in: day(20) } });

  await tablesOn(page, { occupancy_out: true }, '1.5.40');   // a script before this change dated every move today
  await importFile(page, 'occupancy_out', 'out2.csv', OUT + `Dog A,,temporary,,${day(5)}\n`);
  await expect(page.locator('[data-imp-stop]')).toHaveText('The save script needs updating (to 1.5.41) before these can be saved with their own dates: nothing will be saved.');
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  expect(sent(bodies)).toHaveLength(2);
});

test('Import & export, Export: moves off site and room moves share a file, but each export holds only its own rows', async ({ page, guard }) => {
  await openGaps(page, guard, [], [], ['sub-a,area-1,Resident,,2024-01-01', 'sub-b,,,sold,2025-03-02']);
  await openExport(page);
  await page.locator('[data-exp-kind]').selectOption('occupancy_out');
  let [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exp-dl]').click()]);
  let lines = require('fs').readFileSync(await dl.path(), 'utf8').split('\r\n');
  expect(lines.slice(1, 4)).toEqual(['subject,subject_id,off_site_kind,classification,classification_note,moved_in', 'Dog B,sub-b,sold,,,2025-03-02', '']);
  await page.locator('[data-exp-kind]').selectOption('occupancy');
  [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exp-dl]').click()]);
  lines = require('fs').readFileSync(await dl.path(), 'utf8').split('\r\n');
  expect(lines.filter((l) => l.includes('sub-b'))).toEqual([]);
  expect(lines.filter((l) => l.includes('sub-a'))).toHaveLength(1);
});

const TEMPS_OUTDOOR = 'date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id,outdoor_min_C,outdoor_max_C,outdoor_08:00_C,outdoor_15:00_C,outdoor_source';

test('Import & export, one Choose a CSV file: a temperatures sheet with a title line and extra outdoor columns is Temperatures, preview shows its own columns, nothing saved before Import @regression @live', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await choose(page, 'temperatures.csv', [
    'Temperatures to fill,,,,,,,,,,,,,,',
    TEMPS_OUTDOOR,
    `${day(2)},Room 1,Thermo 1,PM,15.5,20.0,,,area-1,thm-1,6.6,11.1,6.9,11.0,invented outdoor`,
    `${day(2)},Room 1,Thermo 1,AM,,,,,,area-1,thm-1,6.6,11.1,6.9,11.0,invented outdoor`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Temperatures');
  expect(await counts(page)).toEqual({ ready: 1, have: 0, blank: 1, bad: 0 });
  const heads = page.locator('[data-gaps-preview] thead th');
  await expect(heads).toHaveText(['Row', 'date', 'room', 'thermometer', 'slot', 'min', 'max', 'room_empty', 'note', 'status']);
  await expect(page.locator('[data-gaps-preview] tr[data-state="ready"]')).toContainText('15.5');
  await expect(page.locator('[data-gaps-preview] tr[data-state="ready"]')).toContainText('20.0');
  await expect(page.locator('[data-gaps-preview] tr[data-state="ready"]')).toContainText('Room 1');
  await expect(page.locator('[data-gaps-preview] tr[data-state="ready"]')).not.toContainText('Thermo 1');
  await expect(page.locator('[data-imp-unknown]')).toBeHidden();
  expect(bodies).toEqual([]);
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  expect(sent(bodies)).toHaveLength(1);
  expect(sent(bodies)[0]).toMatchObject({ table: 'area_reading', action: 'add', fields: { area_id: 'area-1', thermometer_id: 'thm-1', min_c: '15.5', max_c: '20.0' } });
});

test('Import & export, one Choose a CSV file: a temperatures file is still checked when the record-type rules cannot load @regression', async ({ page, guard }) => {
  await openGaps(page, guard);
  await page.route('**/import-specs.json', (route) => route.fulfill({ status: 500, body: 'no' }));
  await choose(page, 'temps.csv', `date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id\n${day(2)},Room 1,Thermo 1,day,16,21,,,,\n`);
  await expect(page.locator('[data-gaps-kind]')).toContainText('Temperatures');
  expect(await counts(page)).toEqual({ ready: 1, have: 0, blank: 0, bad: 0 });
});

test('Import & export, one Choose a CSV file: a heading that matches no record type says what was expected, then offers a record-type choice @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 500/);
  await openGaps(page, guard);
  await page.locator('[data-imp-file]').setInputFiles({ name: 'unknown.csv', mimeType: 'text/csv', buffer: Buffer.from('alpha,beta,gamma\n1,2,3\n') });
  await expect(page.locator('[data-imp-unknown-msg]')).toContainText('A Temperatures file starts with date, room, thermometer, slot, min, max');
  await expect(page.locator('[data-imp-unknown-msg]')).toContainText('last_known_room');
  await expect(page.locator('[data-imp-unknown-msg]')).toContainText('alpha, beta, gamma');
  await expect(page.locator('[data-imp-pick]')).toBeVisible();
  await expect(page.locator('[data-gaps-go]')).toHaveCount(0);
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('');
  await expect(page.locator('[data-gaps-msg]')).toHaveText('');
  await page.locator('[data-imp-pick]').selectOption('gaps:temps');
  await page.locator('[data-imp-pick-go]').click();
  await expect(page.locator('[data-imp-unknown]')).toBeVisible();
  await expect(page.locator('[data-imp-pick]')).toBeVisible();
  await expect(page.locator('[data-gaps-msg]')).not.toHaveText('');
  await page.locator('[data-imp-unknown] [data-imp-cancel]').click();
  await expect(page.locator('[data-gaps-msg]')).toHaveText('');
  await expect(page.locator('[data-imp-run-msg]')).toContainText('Cancelled');
  await page.locator('[data-imp-file]').setInputFiles({ name: 'unknown.csv', mimeType: 'text/csv', buffer: Buffer.from('alpha,beta,gamma\n1,2,3\n') });
  await expect(page.locator('[data-imp-pick]')).toBeVisible();
  await page.locator('[data-imp-unknown] [data-imp-cancel]').click();
  await page.route('**/import-specs.json', (route) => route.fulfill({ status: 500, body: 'no' }));
  await page.locator('[data-imp-file]').setInputFiles({ name: 'unknown.csv', mimeType: 'text/csv', buffer: Buffer.from('alpha,beta,gamma\n1,2,3\n') });
  await expect(page.locator('[data-imp-pick]')).toBeVisible();
  await expect(page.locator('[data-imp-pick] option[value="gaps:temps"]')).toHaveCount(1);
});

test('Import & export: a file that is too big does not let the previous check put its Import button back @regression', async ({ page, guard }) => {
  await openGaps(page, guard);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/gaps-import.js', async (route) => { await held; await route.continue(); });
  const started = page.waitForRequest((r) => r.url().includes('gaps-import.js'));
  await choose(page, 'temps.csv', `date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id\n${day(2)},Room 1,Thermo 1,day,16,21,,,,\n`);
  await started;
  await page.locator('[data-imp-file]').setInputFiles({ name: 'big.csv', mimeType: 'text/csv', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 97) });
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('That file is too big (5 MB at most).');
  const loaded = page.waitForResponse((r) => r.url().includes('gaps-import.js') && r.ok());
  release();
  await loaded;
  await page.waitForFunction(() => !!window.BLDGapsImport);
  await page.locator('[data-gaps-go]').waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
  await expect(page.locator('[data-gaps-go]')).toHaveCount(0);
  await expect(page.locator('[data-gaps-kind]')).toHaveCount(0);
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('That file is too big (5 MB at most).');
});

test('Import & export, Import a file: a column the template does not have is named as not imported, not dropped silently @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { items: true });
  const EXTRA = '"Items: one row per record."\nitem_no,name,kind_key,Strength,note,Batch\n';
  await importFile(page, 'items', 'items.csv', EXTRA + 'T-009,Pretend item nine,test_kind,10mg,,B1\n');
  await expect(page.locator('[data-imp-unmatched]')).toHaveText('Not imported: 2 columns Strength, Batch. The template does not have them; what is in them is not saved.');
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('1');
  await importFile(page, 'items', 'items2.csv', ITEMS + 'T-010,Pretend item ten,test_kind,,,,,,,,\n');
  await expect(page.locator('[data-imp-unmatched]')).toHaveCount(0);
  expect(bodies).toEqual([]);
});

/* SAVE AUDIT M6 (17 Dec 2026, owner rule: never show Saved unless the save script confirmed it). The script answers
   'queued' for a row that waits for approval and DUPLICATE for one already on file: neither is "Saved", and a refusal
   names its row. */
async function answerEach(page, answers) {
  let n = 0;
  await page.unroute(SINK);
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    const one = (rid) => Object.assign({ request_id: rid }, answers[n++ % answers.length]);
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map((it) => one(it.request_id)) } } : one(b.request_id);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}
const QUEUED = { ok: true, result: { status: 'queued', id: 'per-q', pending_id: 'pnd-1' } };
const DUP = { ok: false, code: 'DUPLICATE', error: 'This looks like the same entry as one already saved.' };
const REFUSED = { ok: false, code: 'BAD_FIELD', error: 'Pretend refusal.' };
const SAVED = { ok: true, result: { status: 'saved', id: 'new-1', at: '2026-12-01T12:00:00Z' } };

test('Import a file: rows queued for approval, already on file and refused are each counted, none as Saved, and the refused row is named @regression', async ({ page, guard }) => {
  await openGaps(page, guard);
  await tablesOn(page, { person: true });
  await answerEach(page, [QUEUED, DUP, REFUSED, QUEUED]);
  await importFile(page, 'person', 'people.csv', '"People: one row per record."\nfull_name,known_as\nTEST person A,A\nTEST person B,\nTEST person C,\nTEST person D,\n');
  await page.locator('[data-imp-go]').click();
  const msg = page.locator('[data-imp-run-msg]');
  await expect(msg).toHaveAttribute('data-imp-done', '');
  await expect(msg).toContainText('Saved 0, waiting for your approval 2, already on file 1, not saved 1.');
  await expect(msg).toContainText('row 5 (');
  await expect(msg).not.toContainText('phone');
  await expect(page.locator('[data-imp-bad]')).toContainText('Row 5: not saved');   // the refused row is listed, not left as ready
});

test('Import missing records: a row the script calls a duplicate is "already on file" and a refused row is "not saved", not Saved @regression', async ({ page, guard }) => {
  await openGaps(page, guard);
  await answerEach(page, [SAVED, DUP, REFUSED, QUEUED]);
  await choose(page, 'daily.csv', [
    'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id',
    `${day(2)},Pretend room cleaned,Room 1,,,done,,,,,`,
    `${day(3)},Pretend room cleaned,Room 1,,,done,,,,,`,
    `${day(4)},Pretend room cleaned,Room 1,,,done,,,,,`,
    `${day(5)},Pretend room cleaned,Room 1,,,done,,,,,`
  ].join('\n') + '\n');
  expect(await counts(page)).toEqual({ ready: 4, have: 0, blank: 0, bad: 0 });
  await page.locator('[data-gaps-go]').click();
  const msg = page.locator('[data-gaps-msg]');
  await expect(msg).toHaveAttribute('data-gaps-done', '');
  await expect(msg).toContainText('Saved 1, waiting for your approval 1, already on file 1, not saved 1.');
  await expect(msg).toContainText('row ');
  await expect(msg.locator('[data-saved]')).toHaveAttribute('data-saved', 'bad');   // not the success tick
  await expect(page.locator('[data-gaps-preview] tr[data-state="waits"]')).toContainText('waiting for your approval');
  await expect(page.locator('[data-gaps-preview] tr[data-state="saved"]')).toHaveCount(1);
});

test('Import a file: medicines given, matched on every column but the one the script stamps, read back from their export as already on file, a same row twice is flagged, and diet and feeding plans are read when needed @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,note,given_by,corrects_id,how_recorded',
    [`dsp-1,t,sub-a,${day(3)},Pretend drops,1 ml,,Staff,,tapped`, `dsp-2,t,sub-b,${day(3)},Pretend drops,2 ml,with food,Staff,,tapped`, `dsp-0,t,sub-b,${day(3)},Pretend drops,9 ml,,Staff,,tapped`, `dsp-3,t,sub-b,${day(3)},Pretend drops,3 ml,corrected,Staff,dsp-0,tapped`]));
  put(guard.world, 'BLD-feeding_plans.csv', csv('id,tenant_id,subject_id,feeds_per_day,from_date', [`fpl-1,t,sub-a,2,${day(9)}`]));
  put(guard.world, 'BLD-feed_products.csv', csv('id,tenant_id,name,from_date', [`fpr-1,t,Pretend kibble,${day(9)}`]));
  put(guard.world, 'BLD-feeding_plan_lines.csv', csv('id,tenant_id,feeding_plan_id,meal_slot,feed_product_id,amount', ['fpn-1,t,fpl-1,am,fpr-1,100']));
  put(guard.world, 'BLD-diet.csv', csv('id,tenant_id,subject_id,food,grams,effective_from', [`dit-1,t,sub-a,Pretend food,200,${day(9)}`]));
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { dispense: true, feeding_plans: true, diet: true, feeding_plan_lines: true });
  await openExport(page);
  await page.locator('[data-exp-kind]').selectOption('dispense');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-exp-dl]').click()]);
  await importFile(page, 'dispense', 'back.csv', require('fs').readFileSync(await dl.path(), 'utf8'));
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('0');
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('3');
  // the script writes who saved over given_by, so a file naming someone else still matches the dose on file
  await importFile(page, 'dispense', 'mine.csv', '"Medicines given: one row per record."\nsubject,subject_id,given_on,product,dose_volume,given_by\n' + `,sub-a,${day(3)},Pretend drops,1 ml,Someone else\n`);
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('1');
  // no folder list yet: the records could not be read, which is never taken as "none on file"
  const list = await page.evaluate(() => { window.__keep = window._driveFiles; window._driveFiles = []; return window.__keep.length; });
  expect(list).toBeGreaterThan(0);
  await importFile(page, 'feeding_plans', 'plans0.csv', '"Feeding plans: one row per record."\nsubject,subject_id,feeds_per_day,from_date\n,sub-a,2,' + day(9) + '\n');
  await expect(page.locator('[data-imp-stop]')).toHaveText('The records on file for these could not be read, so the file cannot be checked against them: nothing will be saved. Check the connection and try again.');
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  await page.evaluate(() => { window._driveFiles = window.__keep; });
  // diet and feeding plans are not loaded by this page: they are read now, so a row on file is found
  await importFile(page, 'feeding_plans', 'plans.csv', '"Feeding plans: one row per record."\nsubject,subject_id,feeds_per_day,from_date\n,sub-a,2,' + day(9) + '\n');
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('1');
  // plan lines also look up plans and products, which are read too: one line on file, one new
  await importFile(page, 'feeding_plan_lines', 'lines.csv', '"Feeding plan lines: one row per record."\nfeeding_plan,feeding_plan_id,meal_slot,feed_product,feed_product_id,amount\n,fpl-1,am,,fpr-1,100\n,fpl-1,pm,,fpr-1,100\n');
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('1');
  await importFile(page, 'diet', 'diet.csv', '"Diets: one row per record."\nsubject,subject_id,food,grams,effective_from\n,sub-a,Pretend food,200,' + day(9) + '\n');
  await expect(page.locator('[data-imp-counts] [data-n="have"] b')).toHaveText('1');
  await expect(page.locator('[data-imp-stop]')).toHaveCount(0);
  const H = '"Medicines given: one row per record."\nsubject,subject_id,given_on,product,dose_volume,note\n';
  await importFile(page, 'dispense', 'twice.csv', H + `,sub-a,${day(2)},Pretend drops,1 ml,\n,sub-a,${day(2)},Pretend drops,1 ml,\n,sub-a,${day(3)},Pretend drops,1 ml,second dose\n`);
  await expect(page.locator('[data-imp-counts] [data-n="ready"] b')).toHaveText('3');
  await expect(page.locator('[data-imp-same]')).toHaveText('1 row is the same as an earlier row in this file (row 4 = row 3). Each is saved as its own record: remove a copy before importing.');
  expect(bodies).toEqual([]);
});


test('Import and export Record type pickers are 44px tall on a device, the same as the buttons beside them @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGaps(page, guard);
  await page.locator('[data-fold="impTpl"] > summary').click();
  await page.locator('[data-fold="impExp"] > summary').click();
  for (const sel of ['[data-imp-kind]', '[data-exp-kind]']) {
    const el = page.locator(sel);
    await expect(el).toBeVisible();
    expect((await el.boundingBox()).height, sel).toBeGreaterThanOrEqual(44);
  }
});

test('Import a downloaded template with its EXAMPLE row kept: the example is named as not imported and only the real row is saved @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await choose(page, 'daily.csv', [
    '"Daily jobs: one row per job and day."',
    'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id',
    '"EXAMPLE 17/11/2026","Room clean","Room 1","","","done"',
    `${day(2)},Pretend room cleaned,Room 1,,,done,,,,,`
  ].join('\n') + '\n');
  await expect(page.locator('[data-gaps-example]')).toHaveText("Row 3 is the template's example: not imported.");
  expect(await counts(page)).toEqual({ ready: 1, have: 0, blank: 0, bad: 0 });
  await expect(page.locator('[data-gaps-preview] tr[data-state="ready"] td').first()).toHaveText('4');
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  expect(sent(bodies)).toHaveLength(1);
});

test('Download a Temperatures template from the hub: NAMES rows list each room with its thermometer, and reading the file back imports none of them @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await openTemplates(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#impTpl [data-gaps-tpl]', { hasText: /^Temperatures$/ }).click()]);
  const text = require('fs').readFileSync(await dl.path(), 'utf8');
  expect(text.split('\r\n').filter((l) => l.startsWith('"NAMES"'))).toEqual(['"NAMES","Room 1","Thermo 1"', '"NAMES","Room 2"']);
  await choose(page, 'temps.csv', text);
  await expect(page.locator('[data-gaps-preview]')).toContainText("2 NAMES rows are the template's list of names: not imported.");
  expect(bodies).toEqual([]);
});

const DAILY_CSV = ['date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id', `${day(2)},Pretend room cleaned,Room 1,,,done,,,,,`].join('\n') + '\n';
const TEMPS_CSV = `date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id\n${day(2)},Room 1,Thermo 1,day,16,21,,,,\n`;
const many = (page, files) => page.locator('[data-imp-file]').setInputFiles(files.map(([name, text]) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })));

test('Import several files at once: each file is checked and imported on its own, Next file moves on, and the earlier file keeps its saved count @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await many(page, [['daily.csv', DAILY_CSV], ['temps.csv', TEMPS_CSV]]);
  await expect(page.locator('[data-imp-file-n]')).toHaveText('File 1 of 2: daily.csv');
  await expect(page.locator('[data-gaps-kind]')).toContainText('Daily jobs');
  expect(bodies).toEqual([]);   // nothing saved before the press
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await page.locator('[data-imp-next]').click();
  await expect(page.locator('[data-imp-file-n]')).toHaveText('File 2 of 2: temps.csv');
  await expect(page.locator('[data-imp-next]')).toHaveCount(0);
  await expect(page.locator('[data-imp-files] li')).toHaveText(['daily.csv: Saved 1, not saved 0.']);
  await expect(page.locator('[data-gaps-kind]')).toContainText('Temperatures');
  expect(sent(bodies)).toHaveLength(1);   // the second file waits for its own Import
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  expect(sent(bodies).map((x) => x.table)).toEqual(['check_log', 'area_reading']);
});

test('Import several files at once: a file passed over with Next file is listed as not imported, nothing saved, never as saved @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await many(page, [['daily.csv', DAILY_CSV], ['temps.csv', TEMPS_CSV]]);
  await expect(page.locator('[data-gaps-kind]')).toContainText('Daily jobs');
  await page.locator('[data-imp-next]').click();
  await expect(page.locator('[data-imp-files] li')).toHaveText(['daily.csv: not imported, nothing saved']);
  await expect(page.locator('[data-gaps-kind]')).toContainText('Temperatures');
  expect(bodies).toEqual([]);
});

// Cancel pressed after an import must not turn the file log into "nothing saved".
test('Import several files at once: Cancel pressed after a file was imported keeps its saved count in the file log @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await many(page, [['daily.csv', DAILY_CSV], ['temps.csv', TEMPS_CSV]]);
  await page.locator('[data-gaps-go]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await page.locator('[data-gaps-cancel]').click();
  await expect(page.locator('[data-gaps-msg]')).toContainText('Saved 1, not saved 0.');
  await page.locator('[data-imp-next]').click();
  await expect(page.locator('[data-imp-files] li')).toHaveText(['daily.csv: Saved 1, not saved 0.']);
  expect(sent(bodies)).toHaveLength(1);
});

test('Import a file holding two sections (two heading rows): nothing is checked or saved, and the rows of each heading are named @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await choose(page, 'day.csv', DAILY_CSV + '\n' + TEMPS_CSV);
  await expect(page.locator('[data-imp-run-msg]')).toHaveText('This file has 2 heading rows (rows 1, 4), so it holds more than one section. Nothing was checked or saved. Put each section in its own file, then choose the files together.');
  await expect(page.locator('[data-gaps-go]')).toHaveCount(0);
  await expect(page.locator('[data-imp-go]')).toHaveCount(0);
  expect(bodies).toEqual([]);
});

test('a record-type file: a row with no date is shown as a problem and never sent; the dated row beside it is saved @regression', async ({ page, guard }) => {
  const bodies = await openGaps(page, guard);
  await tablesOn(page, { occupancy: true });
  await choose(page, 'stays.csv', 'subject,subject_id,area,area_id,classification_note,moved_in,moved_out\nDog A,,,area-2,,,\nDog B,,,area-1,,2026-12-01,\n');
  await expect(page.locator('[data-imp-counts]')).toContainText('1 ready');
  await expect(page.locator('[data-imp-bad]')).toHaveText('Row 2 has no date. Add one to import it.');
  await page.locator('[data-imp-go]').click();
  await expect(page.locator('[data-imp-run-msg]')).toContainText('Saved 1, not saved 0.');
  expect(sent(bodies).filter((x) => x.table === 'occupancy').map((x) => x.fields.moved_in)).toEqual(['2026-12-01']);
});
