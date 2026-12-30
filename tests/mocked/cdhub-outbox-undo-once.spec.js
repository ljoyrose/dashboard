const { test, expect } = require('../support/test');
const { csv, put } = require('../support/dog-photo-world');
const { readAs } = require('../support/read-shapes');

const H = 3600000, SINK = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const today = () => new Date().toISOString().slice(0, 10);
const KIND = {
  dose: [() => ({ table: 'dispense', fields: { subject_id: 'sub-a', given_on: today(), product: 'Pretend tablet', dose_volume: '1 tablet' } }), { dose_volume: '2 tablets', product: 'pretend  Tablet' }],
  job: [(t) => ({ table: 'check_log', fields: { check_type_id: 'j1', subject_id: 'sub-a', outcome: 'ok', happened_at: new Date(t).toISOString() } }), { outcome: 'concern' }],
  reading: [(t) => ({ table: 'area_reading', fields: { area_id: 'area-1', min_c: '19', max_c: '21', period_start: new Date(t).toISOString().slice(0, 13) + ':00:00+00:00' } }), { max_c: '23' }]
};
async function world(page, body, age, o = {}) {
  const w = { sent: [], rows: o.rows || [], o };
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const q = route.request(), J = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (q.method() !== 'POST') return J({ ok: true, saveEnabled: true, readEnabled: true, tables: [] });
    const d = JSON.parse(q.postData() || '{}');
    if (d.action === 'read') return J(o.noRead && d.table === body.table ? { ok: false, code: 'NOT_ALLOWED', message: 'Pretend' } : ['dispense', 'check_log', 'area_reading'].includes(d.table) ? readAs('OWNER', d.table, w.rows.filter((r) => r.t === d.table).map((r) => r.r), d.filter) : { ok: true, result: { table: d.table, rows: [], truncated: false } });
    const one = (x) => { w.sent.push(x.request_id); w.rows.push({ t: x.table, r: Object.assign({ id: 'r' + w.rows.length, taken_at: new Date(Date.now() - (o.gap || 0) * 60000).toISOString() }, x.fields) }); return { ok: true, result: { status: 'saved', id: 'r' + w.rows.length } }; };
    if (o.unclear) { o.unclear = false; return J({ ok: false, code: 'UNEXPECTED', message: 'Pretend' }); }
    if (o.lose) { o.lose = false; one(d); return route.fulfill({ status: 200, contentType: 'text/html', body: 'Pretend' }); }
    return J(d.action === 'add_many' ? { ok: true, result: { items: d.items.map((x) => Object.assign({ request_id: x.request_id }, one(x))) } } : one(d));
  });
  await page.addInitScript(([it, url]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'test-code-1');
    if (!sessionStorage.getItem('s')) { localStorage.setItem('cdhub.outbox', JSON.stringify([it])); sessionStorage.setItem('s', '1'); }
  }, [Object.assign({}, o.item, { id: 'rid-kept-0001', at: new Date(Date.now() - age * H).toISOString(), body: Object.assign({ v: 1, action: 'add', request_id: 'rid-kept-0001' }, body) }), SINK]);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  w.bar = page.locator('#hub-outbox');
  w.type = (change) => page.evaluate((x) => sinkSend(x), Object.assign({ action: 'add', request_id: 'rid-typed-0002' }, body, { fields: Object.assign({}, body.fields, change) }));
  w.kept = (k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').map((x) => x.id), k);
  w.remove = async () => { await w.bar.locator('[data-outbox-remove-old]').click(); await w.bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click(); };
  w.undo = () => page.evaluate(() => { T['BLD-area_reading.csv'] = []; hubUndoAside(); });
  w.send = async () => { await w.bar.locator('[data-outbox-send-old]').click(); await expect(w.bar.locator('[data-outbox-send-old]:disabled')).toHaveCount(0); await page.waitForFunction(() => !hubFlushing); };
  return w;
}

const SAID = { dose: 'Not sent: Dog A, Pretend tablet, 1 tablet, ', job: 'This job is already on file for that day. Send only if this was another time.', reading: 'already recorded as' };
const people = (guard) => {
  put(guard.world, 'BLD-subject.csv', csv('id,name,sex,dob,kind,neuter_status', ['sub-a,Dog A,F,2022-03-01,Adult,entire']));
  put(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from', ['j1,t,feed,Pretend feed,dog,true,2020-01-01']));
};
Object.keys(KIND).forEach((kind) => ['the same', 'changed'].forEach((value) => [5.5, 7].forEach((age) => [1, 31].forEach((gap) => test(`a ${kind} removed after ${age} hours, typed again ${value}, then Undo and Send ${gap} min later: nothing goes twice by itself and nothing is dropped unseen @regression`, async ({ page, guard }) => {
  people(guard);
  const w = await world(page, KIND[kind][0](Date.now() - age * H), age, { gap });
  await w.remove();
  expect((await w.type(value === 'changed' ? KIND[kind][1] : {})).ok).toBe(true);
  await w.undo();
  expect(await w.kept('cdhub.outbox')).toEqual(['rid-kept-0001']);
  if (kind === 'reading' && value === 'changed') await page.evaluate((x) => { T['BLD-area_reading.csv'] = [Object.assign({ id: 'r0', taken_at: '2020-01-01T00:00:00Z' }, x)]; }, w.rows[0].r);
  await w.send();
  expect(w.sent).toEqual(['rid-typed-0002']);
  const line = w.bar.locator('[data-outbox-on-file]'), decide = kind === 'dose' || (kind === 'job' && value === 'changed');
  expect(await w.kept('cdhub.outbox')).toEqual(decide ? ['rid-kept-0001'] : []);
  expect(await w.kept('cdhub.outbox.refused')).toEqual(kind === 'reading' && value === 'changed' ? ['rid-kept-0001'] : []);
  if (kind === 'reading' && value === 'changed') await expect(w.bar.locator('[data-outbox-refused]')).toContainText(SAID.reading);
  if (!decide) return;
  await expect(line).toContainText(SAID[kind]);
  if (kind === 'dose') await expect(line).toContainText('A dose of this medicine is already on file for that day. Send only if this was another dose.');
  else await expect(line).toContainText('Not sent: Pretend feed, Dog A, ');
  await page.evaluate(() => hubFlush({ ask: true, old: true }));
  expect(w.sent).toEqual(['rid-typed-0002']);
  if (gap === 1) {
    await w.bar.locator('[data-outbox-decide]').click();
    await expect.poll(() => w.sent).toEqual(['rid-typed-0002', 'rid-kept-0001']);
    await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
  } else {
    await w.bar.locator('[data-outbox-decide-remove]').click();
    expect(await w.kept('cdhub.outbox')).toEqual([]);
    expect(await w.kept('cdhub.outbox.aside')).toEqual(['rid-kept-0001']);
  }
})))));

test('a dose never typed again is sent once after Undo; another medicine the same day does not stop it @regression', async ({ page }) => {
  const w = await world(page, KIND.dose[0](), 5.5);
  await w.remove();
  await w.type({ product: 'Another pretend tablet' });
  await w.undo(); await w.send();
  expect(w.sent).toEqual(['rid-typed-0002', 'rid-kept-0001']);
  expect(await w.kept('cdhub.outbox')).toEqual([]);
});

test('a dose put back with Undo whose records cannot be read is kept and not sent @regression', async ({ page }) => {
  const w = await world(page, KIND.dose[0](), 5.5, { noRead: true });
  await w.remove(); await w.undo(); await w.send();
  expect(w.sent).toEqual([]);
  expect(await w.kept('cdhub.outbox')).toEqual(['rid-kept-0001']);
  await expect(w.bar).toContainText('Not sent: the records could not be looked up just now.');
});

test('a dose with a lost answer, never removed, goes again with its own number although a dose is on file: nobody is told to add it again @regression', async ({ page }) => {
  const b = KIND.dose[0](), w = await world(page, b, 7, { rows: [{ t: 'dispense', r: Object.assign({ id: 'd1' }, b.fields) }] });
  await w.send();
  expect(w.sent).toEqual(['rid-kept-0001']);
  expect(await w.kept('cdhub.outbox')).toEqual([]);
  await expect(w.bar).not.toContainText('again');
});

const feed = (at, more) => Object.assign({ check_type_id: 'j1', subject_id: 'sub-a', outcome: 'ok', happened_at: at }, more);
[['after 7 hours', 7, false], ['after an unclear answer', 0.5, true]].forEach(([name, age, unclear]) => test('the morning feed waits and only the evening one is on file: it is sent, not dropped, ' + name + ' @regression', async ({ page }) => {
  const at = new Date(Date.now() - age * H).toISOString(), other = at.slice(0, 11) + (at.slice(11, 13) === '23' ? '12:00:00Z' : '23:30:00Z');
  const rows = [{ t: 'check_log', r: feed(other, { id: 'c9', taken_at: new Date().toISOString() }) }];
  const w = await world(page, { table: 'check_log', fields: feed(at) }, age, { rows, item: unclear ? { checkFirst: true, unsure: true } : {} });
  if (unclear) await page.evaluate(() => hubFlush({ ask: true })); else await w.send();
  await expect.poll(() => w.sent).toEqual(['rid-kept-0001']);
  await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
}));

test('a dose marked not given does not hold back the one put back with Undo; one saved and then removed waits for the person and says so @regression', async ({ page, guard }) => {
  people(guard);
  const b = KIND.dose[0](), w = await world(page, b, 5.5);
  w.rows.push({ t: 'dispense', r: Object.assign({ id: 'd1' }, b.fields) }, { t: 'dispense', r: Object.assign({ id: 'd2', corrects_id: 'd1', end_reason: 'Entered in error' }, b.fields) });
  await w.remove(); await w.undo(); await w.send();
  expect(w.sent).toEqual([]);
  await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('This was saved, then removed. Send only to save it again.');
  await w.bar.locator('[data-outbox-decide-remove]').click();
  w.rows.splice(0, 2, { t: 'dispense', r: Object.assign({ id: 'd3', outcome: 'not_given' }, b.fields) });
  await w.undo(); await w.send();
  expect(w.sent).toEqual(['rid-kept-0001']);
});

[['taken off', { outcome: 'void' }, true], ['changed to another item', { item: 'Pretend two' }, false], ['moved by two hours', 2, false]].forEach(([what, last, kept]) => test(`a job saved with a lost answer and ${what} since is never sent again by itself @regression`, async ({ page, guard }) => {
  people(guard);
  const at = new Date(Date.now() - 7 * H).toISOString(), now = new Date().toISOString(), change = typeof last === 'number' ? { happened_at: new Date(Date.now() - (7 + last) * H).toISOString() } : last;
  const rows = [{ t: 'check_log', r: feed(at, { id: 'c1', taken_at: now }) }, { t: 'check_log', r: feed(at, Object.assign({ id: 'c2', corrects_id: 'c1', taken_at: now }, change)) }];
  const w = await world(page, { table: 'check_log', fields: feed(at) }, 7, { rows });
  await page.evaluate(() => hubFlush({ ask: true, old: true }));
  await expect.poll(() => w.kept('cdhub.outbox')).toEqual(kept ? ['rid-kept-0001'] : []);
  if (kept) await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('Pretend feed, Dog A, ');
  if (kept) await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('This was saved, then removed. Send only to save it again.');
  expect(w.sent).toEqual([]);
}));

test('Send on a kept job looks first: the records cannot be read, it stays and says Press Send again; a Send whose answer was lost is found on the next press, not saved twice @regression', async ({ page, guard }) => {
  people(guard);
  const w = await world(page, KIND.job[0](Date.now() - 7 * H), 7);
  await w.remove(); await w.type(KIND.job[1]); await w.undo(); await w.send();
  const line = w.bar.locator('[data-outbox-on-file]'), go = w.bar.locator('[data-outbox-decide]');
  await expect(line).toContainText(SAID.job);
  w.o.noRead = true; await go.click();
  await expect(line).toContainText('This job is already on file for that day. Could not send. Press Send again.');
  await expect(line).not.toContainText('Send only');
  expect(w.sent).toEqual(['rid-typed-0002']);
  w.o.noRead = false; w.o.lose = true; await go.click();
  await expect.poll(() => w.sent).toEqual(['rid-typed-0002', 'rid-kept-0001']);
  await expect(line).toContainText('Press Send again.');
  await go.click();
  await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
  expect(w.sent).toEqual(['rid-typed-0002', 'rid-kept-0001']);
});

test('a line for an entry held because one is on file names the animal and the job after the page is opened again @regression', async ({ page, guard }) => {
  people(guard);
  const w = await world(page, KIND.job[0](Date.now() - 7 * H), 7, { item: { onFile: true, undone: true, checkFirst: true } });
  await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('Not sent: Pretend feed, Dog A, ');
  expect(w.sent).toEqual([]);
});

[['two appliances', 'item_id', 'itm-a', 'itm-b'], ['two medicines', 'item', 'Pretend one', 'Pretend two']].forEach(([what, k, a, b]) => [['after 7 hours', 7, {}], ['after an unclear answer', 0.5, { checkFirst: true, unsure: true }]].forEach(([when, age, item]) => test(`${what}, the same minute: the waiting one is sent although the other one is on file, ${when} @regression`, async ({ page }) => {
  const at = new Date(Date.now() - age * H).toISOString(), rows = [{ t: 'check_log', r: feed(at, { id: 'c9', taken_at: new Date().toISOString(), [k]: a }) }];
  const w = await world(page, { table: 'check_log', fields: feed(at, { [k]: b }) }, age, { rows, item });
  await page.evaluate(() => hubFlush({ ask: true, old: true }));
  await expect.poll(() => w.sent).toEqual(['rid-kept-0001']);
  await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
})));

[['one animal is not here', 'item'], ['a whole round', 'exceptions']].forEach(([what, k]) => [false, true].forEach((last) => test(`Present round, ${what}: a change with an unclear answer is not dropped when another change of the same round is on file; ${last ? 'Send makes it the change of the newest record, once' : 'found on file since, it is settled'} @regression`, async ({ page, guard }) => {
  people(guard);
  const w = await world(page, KIND.job[0](Date.now()), 1);
  await page.evaluate(() => hubPut(HUB_BOX, []));
  w.sent.length = 0; w.rows.length = 0; w.o.unclear = true;
  const mine = await page.evaluate(async (one) => {
    const date = todayISO(), pt = { id: 'j1' };
    if (one) await presenceSave('area-1', 'sub-a', 'not', date, pt, null, 'c1');
    else { presenceType = () => pt; const d = presentGet(date); d.seen = { 'sub-a': 'not' }; d.sent = d.sent || {}; d.why = {}; d.fix = 'c1'; d.first = ''; presentPut(date, d); await presentSend(date); }
    return hubList(HUB_BOX).map((x) => x.body.fields);
  }, k === 'item');
  expect(mine).toHaveLength(1);
  expect([mine[0].corrects_id, mine[0].item || mine[0].exceptions]).toEqual(['c1', k === 'item' ? 'not here' : 'sub-a:not_here']);
  const row = Object.assign({}, mine[0], { id: 'c2', taken_at: new Date().toISOString() }, k === 'item' ? { item: 'present' } : { exceptions: '', covered_ids: 'sub-a' });
  w.rows.push({ t: 'check_log', r: row });
  await page.evaluate(() => hubFlush({ ask: true }));
  await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('This record has since been changed. Send only to use this change instead.');
  expect(w.sent).toEqual([]);
  if (last) {
    w.rows.push({ t: 'check_log', r: Object.assign({}, row, { id: 'c3', corrects_id: 'c2', note: 'Pretend' }) });
    await w.bar.locator('[data-outbox-decide]').click();
    await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
    expect(w.sent).toHaveLength(1);
    expect(w.rows.slice(2).map((x) => x.r.corrects_id)).toEqual(['c3']);
    return;
  }
  w.rows.push({ t: 'check_log', r: Object.assign({}, row, { id: 'c3', corrects_id: 'c2', outcome: 'void' }) });
  await page.evaluate(() => { const a = hubList(HUB_BOX); a.forEach((x) => { delete x.onFile; }); hubPut(HUB_BOX, a); return hubFlush({ ask: true }); });
  await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('This was saved, then removed. Send only to save it again.');
  await expect(w.bar.locator('[data-outbox-on-file]')).not.toContainText('changed');
  expect(w.sent).toEqual([]);
  await page.evaluate((f) => { const a = hubList(HUB_BOX); a.forEach((x) => { x.body.fields = f; }); hubPut(HUB_BOX, a); }, mine[0]);
  w.rows.length = 1;
  w.rows[0].r = Object.assign({}, mine[0], { id: 'c2', covered_ids: '', taken_at: row.taken_at });
  await w.bar.locator('[data-outbox-decide]').click();
  await expect.poll(() => w.kept('cdhub.outbox')).toEqual([]);
  expect(w.sent).toEqual([]);
})));

test('a line held because one is on file is still drawn on the hub and the staff page when the look-up file is an older one without its sentences @regression', async ({ page }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route(/\/lib\/kept-check\.js/, async (route) => { const r = await route.fetch(); return route.fulfill({ response: r, body: (await r.text()) + ';delete BLDKeptCheck.says;' }); });
  const w = await world(page, KIND.dose[0](), 7, { item: { onFile: true, undone: true, checkFirst: true } });
  await expect(w.bar.locator('[data-outbox-on-file]')).toContainText('Not sent: Pretend tablet, 1 tablet, ');
  await page.evaluate((u) => { localStorage.setItem('bld.device.code', 'FAKE-CODE-1'); localStorage.setItem('bld.scriptUrl', u); localStorage.setItem('bld.outbox', localStorage.getItem('cdhub.outbox')); }, SINK);
  await page.goto('cdhub/staff/');
  await expect(page.locator('#outbox [data-outbox-on-file]')).toContainText('Not sent: Pretend tablet, 1 tablet, ');
  expect(errs).toEqual([]);
  expect(w.sent).toEqual([]);
});
