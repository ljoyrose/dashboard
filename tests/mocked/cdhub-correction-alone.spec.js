const { test, expect } = require('../support/test');

const SINK = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';

for (const at of [0, 1, 3]) {
  test(`a correction kept at place ${at} among other saves is sent on its own, so its link is never lost; the plain saves still go in a list @regression`, async ({ page }) => {
    const sent = [];
    await page.route(SINK, async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      sent.push(body);
      const out = body.action === 'add_many'
        ? { ok: true, result: { status: 'many', items: (body.items || []).map((it) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-x' } })) } }
        : { ok: true, result: { status: 'saved', id: 'clg-one' } };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
    });
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
    await page.evaluate(({ url, at }) => {
      window.sinkGate = async () => ({ ok: true, url, code: 'pretend-code' });
      const list = ['a', 'b', 'c'].map((k) => ({ id: 'cd-kept-' + k + '00001', fields: { check_type_id: 'cty-' + k, subject_id: 'sub-' + k, outcome: 'recorded' } }));
      list.splice(at, 0, { id: 'cd-kept-fix001', fields: { check_type_id: 'cty-a', subject_id: 'sub-z', outcome: 'recorded', corrects_id: 'clg-old-1' } });
      localStorage.setItem('cdhub.outbox', JSON.stringify(list.map((x) => ({ id: x.id, at: new Date().toISOString(), body: { v: 1, request_id: x.id, table: 'check_log', action: 'add', fields: x.fields } }))));
      return hubFlush();
    }, { url: SINK, at });
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
    const alone = sent.filter((b) => b.action === 'add').filter((b) => b.fields.corrects_id);
    expect(alone.map((b) => b.fields.corrects_id), 'at ' + at).toEqual(['clg-old-1']);
    const listed = sent.filter((b) => b.action === 'add_many').flatMap((b) => b.items);
    expect(listed.some((i) => i.fields.corrects_id), 'at ' + at).toBe(false);
    expect(sent.filter((b) => b.action === 'add' && !b.fields.corrects_id).length + listed.length).toBe(3);
  });
}
