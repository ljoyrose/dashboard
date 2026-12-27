// No-move: on Temperature photos, Approve leaves the button and every card and control above or beside it in place,
// while saving, once saved and once refused. Invented rows only; pretend save script and Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { markAbove, movedSince } = require('../support/no-move');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const URL_ = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const RULES = ['k1,t,link_kind.evidence,Evidence,2026-01-01,Pretend,,,,', 'k2,t,link_kind.evidence_checked,Reading matches photo,2026-01-01,Pretend,,,,', 'k3,t,link_kind.inspector_view,Shown to inspector,2026-01-01,Pretend,,,,'];

async function setUp(page, guard, o) {
  o = o || {};
  let release; const gate = new Promise((r) => { release = r; });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b); await gate;
    const id = b.action === 'correct' ? 'rdg-new' : 'lnk-new-' + sent.length;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-30T10:00:00Z' } }) });
  });
  const w = guard.world, th = o.thermos ? 'th-a' : '';
  put(w, 'BLD-area_reading.csv', csv('id,tenant_id,area_id,taken_at,period_start,min_c,max_c,spot_c,taken_by,corrects_id,thermometer_id', [
    o.removed ? 'rdg-1b,t,area-1,2026-11-29T18:20:00Z,2026-11-29T00:00:00Z,16.8,19.3,,Sample Staff A,rdg-1,' + th : 'rdg-1,t,area-1,2026-11-29T09:00:00Z,2026-11-29T00:00:00Z,17.5,23.9,,Sample Staff A,,' + th,
    'rdg-2,t,area-1,2026-11-29T16:00:00Z,2026-11-29T12:00:00Z,18.0,22.0,,Sample Staff A,,' + th, ...(o.more || [])]));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,taken_on', ['fil-1,t,photo,DRIVEthermoPhoto1,,image/jpeg,2026-11-29', 'fil-2,t,photo,DRIVEthermoPhoto2,,image/jpeg,2026-11-29', ...(o.moreFiles || [])]));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,area_reading,rdg-1,files,fil-1,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:01:00Z,',
    'l2,t,area_reading,rdg-2,files,fil-2,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T16:01:00Z,',
    'l3,t,area_reading,rdg-2,files,fil-2,evidence_checked,,,2026-11-29,,CD Hub,Sample Staff B,2026-11-29T17:00:00Z,',
    ...(o.shown ? ['l4,t,area_reading,rdg-2,files,fil-2,inspector_view,,,2026-11-29,,CD Hub,Sample Staff B,2026-11-29T17:05:00Z,'] : []), ...(o.moreLinks || [])]));
  if (o.thermos) put(w, 'BLD-thermometer.csv', csv('id,tenant_id,area_id,name', o.thermos.map((x) => x + ',t,area-1,Pretend ' + x.slice(3).toUpperCase())));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', o.noRules ? [] : RULES));
  for (const id of ['DRIVEthermoPhoto1', 'DRIVEthermoPhoto2', 'DRIVEthermoPhoto3', 'DRIVEthermoPhoto4']) w.file(id, id + '.png', '', { mimeType: 'image/png' });
  if (o.fail) await page.unroute(/^https:\/\/script\.google\.com\/macros\//);
  if (o.fail) await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b); await gate;
    const bad = o.fail(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(bad ? { ok: false, code: 'NOT_SAVED', message: 'Pretend refusal' } : { ok: true, result: { status: 'saved', id: 'lnk-new-' + sent.length, at: '2026-11-29T20:00:00Z' } }) });
  });
  // the photos load as real images, so the screen knows each was seen (All the rest look right needs that)
  await page.route(/\/drive\/v3\/files\/DRIVEthermoPhoto\d\?[^#]*alt=media/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('compliance/compPhotos'));                          // its tab (Records), its fold open
  const box = page.locator('#compPhotos');
  await expect(box).toBeVisible();
  // signed out after Compliance has read its tables (a read with no sign-in fails), then drawn again without it
  if (o.signedOut) await page.evaluate(() => { window.TOKEN = ''; prRedraw(); });
  if (o.round) await page.evaluate((r) => { BLDTempPhotos.show(r[0], r[1]); prRedraw(); }, o.round);
  return { sent, box, release: () => release() };
}

const card = (box, item) => box.locator('[data-pr-item="' + item + '"]');

for (const outcome of ['saved', 'refused']) {
  test('Temperature photos: Approve and everything above it stay put once ' + outcome + ' @regression', async ({ page, guard }) => {
    const { box, release } = await setUp(page, guard, {
      round: ['2026-11-29', 'am'],
      thermos: ['th-a', 'th-b', 'th-c'],
      more: ['rdg-3,t,area-1,2026-11-29T09:05:00Z,2026-11-29T00:00:00Z,,,,Sample Staff A,,th-b', 'rdg-4,t,area-1,2026-11-29T09:07:00Z,2026-11-29T00:00:00Z,18.0,21.0,,Sample Staff A,,th-c'],
      moreFiles: ['fil-3,t,photo,DRIVEthermoPhoto3,,image/jpeg,2026-11-29', 'fil-4,t,photo,DRIVEthermoPhoto4,,image/jpeg,2026-11-29'],
      moreLinks: ['l5,t,area_reading,rdg-3,files,fil-3,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:06:00Z,', 'l6,t,area_reading,rdg-4,files,fil-4,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:08:00Z,'],
      fail: outcome === 'refused' ? () => true : null,
    });
    const k = await card(box, 'rdg-1|fil-1').getAttribute('data-tp-key');   // a card with a flagged card above it
    expect((await box.locator('[data-tp-key]').first().getAttribute('data-tp-key')) === k).toBe(false);
    const one = box.locator('[data-tp-key="' + k + '"]');
    const btn = one.locator('[data-pr-check]');
    expect(await markAbove(page, btn, '#compPhotos')).toBeGreaterThan(5);
    await btn.click();
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // while saving
    release();
    if (outcome === 'saved') await expect(box.locator('[data-tp-key="' + k + '"]')).toHaveAttribute('data-pr-state', 'checked');
    else await expect(box.locator('[data-tp-key="' + k + '"] [data-pr-msg]')).not.toHaveText(/^(\s*|Saving.*)$/);
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // once answered
  });
}
