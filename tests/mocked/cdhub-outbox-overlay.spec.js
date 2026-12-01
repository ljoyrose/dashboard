// The outbox line (#hub-outbox, "1 not sent yet. Kept on this phone") lies over the page above the bottom tabs. It used to
// be put at the top of the page, so while a save was on its way everything below moved down (about 84 px); Chrome's scroll
// anchoring hid that, Safari has none, so on an iPhone the page jumped on every save. overflow-anchor: none makes Chromium
// behave like Safari here. Invented rows only; pretend save script.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';

test('the outbox line overlays the page: a dog card stays put on screen while a save is on its way and after (no scroll anchoring) @live', async ({ page, guard }) => {
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  let answer; const held = new Promise((r) => { answer = r; });
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await held;   // the save is on its way until the test lets it answer
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.fields && b.fields.id } }) });
  });
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-a,t,Dog A,Female,2021-03-02,Breeding,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s0,t,sub-a,Active']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEmain0001,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
    'fil-2,t,photo,DRIVEnext0002,,image/jpeg,,,2026-01-01,,camera,owner,2026-01-01T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,subjects,sub-a,files,fil-1,gallery,,,2026-06-02,,dog card,owner,2026-06-02T10:00:00Z,',
    'l2,t,subjects,sub-a,files,fil-2,gallery,,,2026-01-01,,dog card,owner,2026-01-01T10:00:00Z,',
    'm1,t,subjects,sub-a,files,fil-1,main,,,2026-06-02,,dog card,owner,2026-06-02T11:00:00Z,']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.gallery,Photos,2026-01-01,Sample,,,,', 'k2,t,link_kind.main,Main photo,2026-01-01,Sample,,,,']));
  for (const id of ['DRIVEmain0001', 'DRIVEnext0002']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
  await page.setViewportSize({ width: 390, height: 760 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const gal = page.locator('.dc[data-dog="sub-a"] details[data-k="gallery"]');
  await gal.locator('> summary').click();
  await page.addStyleTag({ content: 'html,body{overflow-anchor:none}' });   // as Safari: nothing keeps the view in place
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; window.scrollTo(0, 640); });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
  const top = () => page.evaluate(() => document.querySelector('.dc[data-dog="sub-a"]').getBoundingClientRect().top);
  const t1 = await top();
  await page.evaluate(() => document.querySelector('.gi[data-file="fil-2"] .gx').click());
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].action).toBe('link_end');
  const box = page.locator('#hub-outbox');
  await expect(box.locator('[data-outbox-waiting="1"]')).toBeVisible();       // the line shows while the save is on its way
  await expect(box).toHaveAttribute('role', 'status');
  expect(Math.abs((await top()) - t1)).toBeLessThanOrEqual(2);
  // it sits above the bottom tabs, inside the screen, and covers neither the top bar nor the tabs
  const r = await box.boundingBox(), tabs = await page.locator('#nav').boundingBox(), head = await page.locator('header.top').boundingBox();
  expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(390);
  expect(r.y + r.height).toBeLessThanOrEqual(tabs.y);
  expect(r.y).toBeGreaterThanOrEqual(head.y + head.height);
  answer();
  await expect(box).toBeHidden();
  expect(Math.abs((await top()) - t1)).toBeLessThanOrEqual(2);
});
