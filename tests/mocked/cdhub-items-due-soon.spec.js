// Due soon per test, set in the app (owner 4 Dec 2026: "a setting in the item in the app, not a code decision"). The
// item's Tests table shows each test's due-soon window with Change; saving writes a new check_type row from today, for every
// item of that kind. Invented rows only.
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { usabilityInPage } = require('../support/usability-guard');
const U = usabilityInPage.toString();

const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-items-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

test('Items: each test shows its due soon with Change; a change saves a new test row from today and the status follows @regression @live', async ({ page, guard }) => {
  const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);   // done two days ago, every 31 days
  addTable(guard.world, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k2,t,pretend_ext,Pretend extinguisher,x,o,2026-01-01']));
  addTable(guard.world, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by',
    ['i2,t,E-01,Pretend CO2,pretend_ext,,,,2 kg,2020-01-01,2099-01-01,,,,2026-01-01T00:00:00Z,o']));
  addTable(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days,item_kind',
    ['c3,t,pretend_look,Pretend look,item,true,2020-01-01,31,pretend_ext']));
  addTable(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id',
    ['l3,t,c3,,,,,ok,' + day + 'T12:00:00Z,,,o,,,typed,,,i2']));
  addTable(guard.world, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', ['br1,t,items.due_soon_days,30,2020-01-01,x,,,,']));
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'cty-new-1', at: new Date().toISOString(), who: 'Test Owner' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { location.hash = '#/items'; });
  await page.locator('#itmPage .itm-row').first().click();
  const cell = page.locator('#itmCard [data-itm-soon="pretend_look"]');
  await expect(cell).toContainText('30 days before (general)');
  await expect(page.locator('#itmCard h2')).toContainText(/Due soon/i);   // next in 29 days, inside the general 30
  await cell.getByRole('button', { name: 'Change due soon: Pretend look' }).click();
  const form = page.locator('form[data-itm-save="soon"]');
  await expect(form).toContainText('every Pretend extinguisher');
  const bad = (await page.evaluate(`(${U})('#itmCard', {dead: true})`)).map((o) => `${o.rule}: ${o.el} "${o.text}": ${o.got}`);
  expect(bad).toEqual([]);
  await form.locator('input[name="due_soon_days"]').fill('1');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('check_type');
  expect(sent[0].action).toBe('add');
  expect(sent[0].fields.type_key).toBe('pretend_look');
  expect(sent[0].fields.due_soon_days).toBe('1');
  expect(sent[0].fields.every_days).toBe('31');
  expect(sent[0].fields.item_kind).toBe('pretend_ext');
  expect(sent[0].fields.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(sent[0].fields.id).toBeUndefined();
  await expect(page.locator('#itmCard [data-itm-soon="pretend_look"]')).toContainText('1 day before');
  await expect(page.locator('#itmCard h2')).not.toContainText(/Due soon/i);
});
