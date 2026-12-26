// Per-dog health check panel (3 Dec 2026; per-dog health check PR 2). No button opens it yet: the test loads it the way the
// page will (BLDLazy, on first open) and calls BLDHealthCheckUI.open({dogId}). All fine is one tap; anything not normal needs
// a note and saves a dog concern exception; a photo goes through the photo outbox, linked to the saved check_log row.
// Invented dogs and rows only (Dog A, Room A); pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { tabClick } = require('../support/tabs');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function open(page, guard, { rules = [], offline = false } = {}) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', ['o1,t,sub-a,ar-a,,,,Breeding Bitch,']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,asks_outcome,active,effective_from,every_days,site_scope,not_in_areas', ['cty-hc,t,health_check_all,Health check: all dogs,none,true,true,2026-01-01,1,per_dog,none']));
  if (rules.length) put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', rules));
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    localStorage.setItem('cdhub.google.saves', '1');
  }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (offline) { await route.abort('internetdisconnected'); return; }
    const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-1' } : b.action === 'link_add' ? { status: 'saved', id: 'lnk-1' }
      : { status: 'saved', id: 'clg-1', session: true, saved: 1, at: '2026-12-03T08:40:00Z', covered_ids: b.fields.exceptions ? '' : b.fields.dog_ids, exceptions: b.fields.exceptions || '' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  expect(await page.evaluate(() => !!window.BLDHealthCheckUI)).toBe(false);   // not on first load
  await page.evaluate(() => BLDLazy.load(['health-check-ui.js']).then(() => BLDHealthCheckUI.open({ dogId: 'sub-a' })));
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: 'Dog A: health check' })).toBeVisible();
  return { sent, p };
}
const logs = (sent) => sent.filter((b) => b.table === 'check_log');

test('all fine in one tap saves the same add_site as the one-tap round, for this dog only @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { sent, p } = await open(page, guard);
  await expect(p.locator('[data-k="hck-room"]')).toHaveText('Room: Room A');
  await expect(p.locator('[data-k="hck-day"]')).toHaveText(/^Check for (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  await expect(p.locator('[data-k="hck-who"]')).toHaveText('Done by Owner');
  await expect(p.locator('[data-k="hck-about"]')).toHaveCount(0);   // no SOP text or video rule: no fold
  await expect(p.locator('[data-k="hck-points"]')).toHaveCount(0);  // the points only after "Something's not right"
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, label.btn, summary')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-hck-fine]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M · all fine\.$/);
  const s = logs(sent);
  expect(s).toHaveLength(1);
  expect(s[0]).toEqual({ v: 1, code: 'pretend-code', google_token: 'FAKE-TEST-TOKEN', table: 'check_log', action: 'add_site', request_id: s[0].request_id,
    fields: { check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-a' } });
  expect(s[0].request_id).toBeTruthy();
  await expect(p.locator('[data-hck-fine]')).toBeDisabled();   // saved once
  expect(sent.filter((b) => b.action === 'file_add')).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(p).toHaveCount(0);
});

test('something not right: untick 2 points, a note and a photo; saves the dog concern exception and queues the photo link to the saved row @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { sent, p } = await open(page, guard);
  await p.locator('[data-hck-flag]').click();
  const pts = p.locator('[data-hck-pt]');
  await expect(pts).toHaveCount(12);
  await expect(p.locator('[data-hck-pt]:checked')).toHaveCount(12);
  await expect(p.locator('[data-hck-note]')).toHaveCount(0);   // notes and photo only once a point is unticked
  await expect(p.locator('[data-k="hck-photo"]')).toHaveCount(0);
  await p.locator('[data-hck-pt="ears"]').uncheck();
  await p.locator('[data-hck-pt="behaviour"]').uncheck();
  await expect(p.locator('[data-k="hck-count"]')).toContainText('10 of 12 normal');
  await expect(p.locator('.hck-pt.off')).toHaveCount(2);
  await p.locator('[data-hck-note]').fill('Left ear red, head shaking. Vet booked.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').last().setInputFiles({ name: 'ear.png', mimeType: 'image/png', buffer: PNG });
  await expect(p.locator('[data-k="hck-files"]')).toContainText('ear.jpg');
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, label.btn, .hck-pt')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M · concern: Ears, Behaviour\. The photo is on its way\.$/);
  const s = logs(sent);
  expect(s).toHaveLength(1);
  expect(s[0].fields).toEqual({ check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-a',
    exceptions: 'sub-a:concern:Not normal: Ears, Behaviour. Left ear red, head shaking. Vet booked.' });
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  const file = sent.find((b) => b.action === 'file_add');
  expect(file.fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', name: 'ear.jpg', source: 'Health check' });
  expect(file.fields.data_base64.length).toBeGreaterThan(100);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
});

test('the note is needed when a point is not normal; nothing is sent without it @live', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard);
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="eyes"]').uncheck();
  await expect(p.locator('[data-hck-save]')).toHaveText('Save check');
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Say what is not normal and what was done.');
  await expect(p.locator('[data-hck-note]')).toBeFocused();
  expect(logs(sent)).toEqual([]);
  // ticking it again: all normal, no note needed, the same save as All fine
  await p.locator('[data-hck-pt="eyes"]').check();
  await expect(p.locator('[data-hck-note]')).toHaveCount(0);
  await expect(p.locator('[data-hck-save]')).toHaveText('All fine: save');
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText(/all fine\.$/);
  expect(logs(sent).map((b) => b.fields)).toEqual([{ check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-a' }]);
});

test('About this check shows the owner’s SOP text and video link from rules, and the owner’s check_field labels are used @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-check_field.csv', csv('id,tenant_id,type_key,field_key,label,kind,choices,required,sort,active,effective_from,set_at,set_by,unit,limit_low,limit_high,source',
    ['cfd-1,t,health_check_all,vocal,Vocal,yesno,,false,12,false,2026-01-01,,,,,,owner', 'cfd-2,t,health_check_all,ears,Ears and head,yesno,,false,1,true,2026-01-01,,,,,,owner']));
  const { p } = await open(page, guard, { rules: ['r1,t,health.sop_text,Daily before breakfast. Report anything not normal the same day.,2026-01-01,owner,,,,', 'r2,t,health.video_url,https://example.com/health-check-video,2026-01-01,owner,,,,'] });
  const about = p.locator('[data-k="hck-about"]');
  await about.locator('summary').click();
  await expect(about).toContainText('Daily before breakfast. Report anything not normal the same day.');
  await expect(about.getByRole('link', { name: 'Watch the video' })).toHaveAttribute('href', 'https://example.com/health-check-video');
  await p.locator('[data-hck-flag]').click();
  await expect(p.locator('[data-hck-pt]')).toHaveCount(11);
  await expect(p.locator('.hck-pt').first()).toContainText('Ears and head');
});

test('no signal: the check waits on this phone and says so; the photo is kept to go with it @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource/);
  const { sent, p } = await open(page, guard, { offline: true });
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="skin"]').uncheck();
  await p.locator('[data-hck-note]').fill('Small lump on the left side.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').first().setInputFiles({ name: 'lump.png', mimeType: 'image/png', buffer: PNG });
  await expect(p.locator('[data-k="hck-files"]')).toContainText('lump.jpg');
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Waiting on this device. Sends when there\u2019s signal. The photo goes with it.');
  expect(logs(sent)).toHaveLength(1);
  const rid = logs(sent)[0].request_id;
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}'));
  expect(Object.keys(kept)).toEqual([rid]);
  expect(kept[rid].files.map((f) => [f.kind, f.mime, f.name])).toEqual([['photo', 'image/jpeg', 'lump.jpg']]);
  // once the save goes, the page hands it over and the photo joins the saved row through the photo outbox
  await page.unroute(SINK);
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.action === 'file_add' ? 'fil-2' : 'lnk-2' } }) });
  });
  await page.evaluate((r) => BLDHealthCheckUI.delivered({ body: { request_id: r } }, { ok: true, result: { id: 'clg-9' } }), rid);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-9', to_id: 'fil-2' });
  expect(await page.evaluate(() => localStorage.getItem('cdhub.health.proof'))).toBe('{}');
});
