// Staff messages name the owner from a settings row (the owner 29 Nov 2026, option C): rule row owner.display_name in
// BLD-breeding_rule. The page holds no name; no row or a blank value says "the owner". Invented name only ("Owner A").
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

test('owner name in staff messages: the owner.display_name row names the owner; with no row it says the owner @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-breeding_rule.csv', csv(H, ['brl-t1,t,owner.display_name,Owner A,2026-01-01,test,,,test,']));
  await HUBS.cdhub.open(page, guard);
  expect(await page.evaluate(() => ownerName())).toBe('Owner A');
  // the same page with the row gone, then with a blank value: the plain words
  expect(await page.evaluate(() => { T['BLD-breeding_rule.csv'] = []; return ownerName(); })).toBe('the owner');
  expect(await page.evaluate(() => { T['BLD-breeding_rule.csv'] = [{ rule_key: 'owner.display_name', value: ' ', effective_from: '2026-01-01' }]; return ownerName(); })).toBe('the owner');
  // a row that starts later is not in force yet
  expect(await page.evaluate(() => { T['BLD-breeding_rule.csv'] = [{ rule_key: 'owner.display_name', value: 'Owner A', effective_from: '2099-01-01' }]; return ownerName(); })).toBe('the owner');
});
