// A SAVE NAMED BY ITS ACTION IS HELD WHEN ITS TABLE IS OFF (4 Dec 2026: a Breed Better score save, action score_save with no
// table, was answered TABLE_OFF and sent again every minute instead of being held; on the phone it then went from view).
// It is kept and held like a table save, named by its table, and goes only on Send now. Invented entries only.
const { test, expect } = require('../support/test');

test('a score save answered switched off is kept and held, not sent again by itself, and the next one is held without sending @regression', async ({ page }) => {
  const posts = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}'); posts.push(b.action);
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"result":{"rows":[]}}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'TABLE_OFF', message: 'That table is switched off.' }) });
  });
  await page.addInitScript(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1'); });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  const f = { subject_id: 'sub-1', scheme_id: 'sch-1', period: '2026-12', verdict: 'pass', points_earned: '10', points_available: '10' };
  const r1 = await page.evaluate((x) => sinkAct('score_save', x), f);
  expect(r1).toMatchObject({ code: 'TABLE_OFF', kept: true, held: true });
  expect(r1.message).toMatch(/switched off on the save script/);
  const box = () => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => ({ action: x.body.action, held: x.held || '' })));
  expect(await box()).toEqual([{ action: 'score_save', held: 'off' }]);
  const sent = posts.filter((a) => a === 'score_save').length;
  await page.evaluate(() => hubFlush());   // the minute timer: a held entry is not sent by itself
  expect(posts.filter((a) => a === 'score_save').length).toBe(sent);
  const r2 = await page.evaluate((x) => sinkAct('score_save', Object.assign({}, x, { subject_id: 'sub-2' })), f);
  expect(r2).toMatchObject({ code: 'TABLE_OFF', kept: true, held: true });   // known off: kept and held, not sent
  expect(posts.filter((a) => a === 'score_save').length).toBe(sent);
  expect((await box()).map((x) => x.held)).toEqual(['off', 'off']);
  await page.evaluate(() => hubFlush({ ask: true }));   // Send now sends them
  expect(posts.filter((a) => a === 'score_save').length).toBe(sent + 2);
  expect(await box()).toHaveLength(2);   // still switched off: still kept
});
