// A list that held the save lock too long (save script 1.5.75, overseer; live 13 Dec 2026: one run held the lock about
// 6 minutes and 9 saves were told "busy"). The script now stops a list after 60 s in the lock and answers the items it
// did not try TIMEOUT. The page needs no change: TIMEOUT is "not this time", so the item stays kept on the phone, is not
// listed as Not saved, and goes again with the SAME request id. Pretend script; invented checks; made-up code.
const { test, expect } = require('../support/test');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';

test('a list item answered TIMEOUT (the list held the lock too long) stays kept, is not Not saved, and goes again once with the same id @regression @live', async ({ page }) => {
  const sent = [];
  let lists = 0;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    let out;
    if (body.action === 'add_many') {
      lists++;
      out = { ok: true, result: { status: 'many', items: body.items.map((it, i) => (lists === 1 && it.fields.check_type_id === 'cty-b'
        ? { request_id: it.request_id, ok: false, code: 'TIMEOUT', message: 'Not saved yet: saving took too long. It is kept on this device and goes again by itself.' }
        : { request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-' + lists + i } })) } };
    } else out = { ok: true, result: { status: 'saved', id: 'clg-one' } };
    await new Promise((r) => setTimeout(r, 150));   // a slow script, so the saves wait in line together
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  const answers = await page.evaluate(() => Promise.all([
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-a', outcome: 'ok' } }),
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-b', outcome: 'ok' } }),
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-c', outcome: 'ok' } })
  ]));
  const b = sent.flatMap((x) => (x.action === 'add_many' ? x.items : [x])).find((it) => it.fields && it.fields.check_type_id === 'cty-b');
  expect(b).toBeTruthy();
  const timedOut = answers.filter((a) => !a.ok);
  expect(timedOut.length).toBe(1);
  expect(timedOut[0].kept).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();   // never "Not saved"
  const kept = JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')) || '[]');
  expect(kept.map((k) => k.id)).toEqual([b.request_id]);
  // sent again (Send now, or by itself): the same request id, once more, and nothing else again
  await page.evaluate(() => hubFlush({ ask: true }));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  const all = sent.flatMap((x) => (x.action === 'add_many' ? x.items : [x])).filter((it) => it.fields);
  const times = {};
  all.forEach((it) => { times[it.fields.check_type_id] = (times[it.fields.check_type_id] || 0) + 1; });
  expect(times).toEqual({ 'cty-a': 1, 'cty-b': 2, 'cty-c': 1 });
  expect(all.filter((it) => it.fields.check_type_id === 'cty-b').every((it) => it.request_id === b.request_id)).toBe(true);
});
