// Job saves on the page: each list of a many-item save shows as soon as it answers; the outbox line says Sending while a
// save is on its way and "not sent yet" only once it has failed; a kept job save answered later (or already in the
// records) ticks the calendar and the dog card without a reload. Invented dogs and rows only; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { londonToday } = require('../support/london-day');

const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,site_scope,includes,group';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by';
const DOGS = ['sub-s1', 'sub-s2', 'sub-s3', 'sub-s4', 'sub-s5', 'sub-s6', 'sub-s7'];

async function world(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', DOGS.map((d, i) => `${d},t,Dog ${i + 1},Female,2020-01-01,Pet,spayed`)));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', DOGS.map((d, i) => `st${i},t,${d},Active`)));
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort,use', ['area-1,A1,rooms,1,room']));
  put(w, 'BLD-occupancy.csv', csv('subject_id,area_id,moved_in,moved_out,classification,off_site_kind', DOGS.map((d) => `${d},area-1,2020-01-01,,,`)));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-hc,t,health_check_all,Pretend health check,none,2020-01-01,true,1,per_dog,,Health',
    'ct-ex,t,exercise_all,Pretend exercise: all dogs,none,2020-01-01,true,1,one_line,exercise,Exercise',
    'ct-e1,t,exercise,Pretend exercise,area,2020-01-01,true,1,per_dog,,Exercise'
  ]));
  put(w, 'BLD-check_log.csv', csv(LOG_H, []));
  put(w, 'BLD-breeding_rule.csv', csv(RULE_H, ['r1,t,compliance.calendar.health_check_all,1,2020-01-01,,,,', 'r2,t,compliance.calendar.exercise_all,2,2020-01-01,,,,']));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
}
async function compliance(page) {
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');
  await expect(page.locator('#jobCals')).toBeVisible();
}
const saved = (b) => (b.items || [b]).map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'chk-' + (it.request_id || i), at: new Date().toISOString(), who: 'Pretend Staff' } }));
const answer = (b) => (b.action === 'add_many' ? { ok: true, result: { items: saved(b) } } : saved(b)[0]);

test('All done today in two lists: the first list shows on the calendar while the second is still on its way @regression', async ({ page, guard }) => {
  await world(page, guard);
  let release; const held = new Promise((r) => { release = r; }); const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'add_many' && sent.filter((x) => x.action === 'add_many').length === 2) await held;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await compliance(page);
  const today = londonToday();
  await page.locator('[data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await expect.poll(() => sent.filter((x) => x.action === 'add_many').length).toBe(2);
  expect(sent.filter((x) => x.action === 'add_many').map((x) => x.items.length)).toEqual([6, 2]);
  // the first list's 6 rows are on the page now: health check part done, not still due
  await expect(page.locator('[data-jcal="health_check_all"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bpart\b/);
  await expect(page.locator('[data-jcal-all-msg]')).toContainText('6 of 8 saved.');
  release();
  await expect(page.locator('[data-jcal="health_check_all"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('[data-jcal="exercise_all"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
});

test('the outbox line says Sending while a job save is on its way, and not sent yet only after it fails @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);
  await world(page, guard);
  let release; const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => { await held; return route.abort('failed'); });
  await compliance(page);
  await page.locator('[data-jcal="exercise_all"] [data-jcal-done]').click();
  const line = page.locator('#hub-outbox [data-outbox-waiting]');
  await expect(line).toContainText('Sending 1\u2026');
  await expect(line).not.toContainText('not sent yet');
  release();
  await expect(line).toContainText('1 not sent yet.');
  await expect(line).not.toContainText('Sending 1');
});

for (const kind of ['saved', 'already in the records']) {
  test(`a kept job save answered later (${kind}) ticks the calendar and the open dog card without a reload @regression`, async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);
    await world(page, guard);
    let up = false;
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}');
      if (!up) return route.abort('failed');
      const body = kind === 'saved' ? answer(b) : { ok: false, code: 'DUPLICATE', message: 'already in the records' };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await compliance(page);
    const today = londonToday();
    await page.locator('[data-jcal="exercise_all"] [data-jcal-done]').click();
    await expect(page.locator('#hub-outbox [data-outbox-waiting]')).toContainText('1 not sent yet.');
    await expect(page.locator('[data-jcal="exercise_all"]').locator(`[data-day="${today}"]`)).not.toHaveClass(/\bdone\b/);
    await page.evaluate(() => go('dogs/sub-s1'));
    const card = page.locator('#rows article.dc[data-dog="sub-s1"]');
    await expect(card.locator('[data-dj-daily="exercise"] .dj-stat')).toContainText('not yet today');
    up = true;
    await page.evaluate(() => hubFlush({ ask: true }));
    await expect(card.locator('[data-dj-daily="exercise"] .dj-stat')).toContainText('done today');   // the open dog card, redrawn
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
    await compliance(page);
    await expect(page.locator('[data-jcal="exercise_all"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  });
}

// The pretend script holds one lock: a save that arrives while another is still open is answered BUSY, as the real one does.
test('a big All done with kept entries waiting gets no BUSY: the outbox waits for the lists, then sends one at a time @regression', async ({ page, guard }) => {
  await world(page, guard);
  let open = 0, busy = 0; const order = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.action === 'read' || !b.action) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { rows: [] } }) });
    if (open > 0) { busy++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'BUSY', message: 'busy' }) }); }
    open++; order.push(b.action === 'add_many' ? 'list' : b.table);
    await new Promise((r) => setTimeout(r, 250));
    open--;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await compliance(page);
  const today = londonToday();
  // three kept entries from earlier: a room reading and two job taps, as the outbox keeps them
  await page.evaluate((day) => {
    const at = new Date().toISOString();
    const kept = [
      { id: 'kept-t1', at, body: { v: 1, request_id: 'kept-t1', table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: day + 'T08:00:00Z', min_c: '15', max_c: '20' } } },
      { id: 'kept-j1', at, body: { v: 1, request_id: 'kept-j1', table: 'check_log', action: 'add', fields: { check_type_id: 'ct-e1', subject_id: 'sub-s1', area_id: 'area-1', outcome: 'ok', how_recorded: 'tapped' } } },
      { id: 'kept-j2', at, body: { v: 1, request_id: 'kept-j2', table: 'check_log', action: 'add', fields: { check_type_id: 'ct-e1', subject_id: 'sub-s2', area_id: 'area-1', outcome: 'ok', how_recorded: 'tapped' } } }
    ];
    localStorage.setItem('cdhub.outbox', JSON.stringify(kept));
  }, today);
  await page.locator('[data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await page.evaluate(() => hubFlush({ ask: true }));   // the outbox tries while the lists are on their way
  await expect(page.locator('[data-jcal="health_check_all"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length), { timeout: 15000 }).toBe(0);
  expect(busy).toBe(0);
  expect(order.slice(0, 2)).toEqual(['list', 'list']);   // the two lists first, then the kept entries
  expect(order.slice(2).sort()).toEqual(['area_reading', 'list']);   // the reading alone; the two job taps as one list
});
