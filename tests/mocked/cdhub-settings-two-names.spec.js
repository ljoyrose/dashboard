// 8 Dec 2026, the owner: "rename". The general settings list may be called BLD-setting.csv or, until she renames it,
// BLD-breeding_rule.csv. The hub reads whichever one is in the folder as the same settings; both = refused, never merged.
// Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');

const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by';
const csv = (rows) => [RULE_H].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
function rename(world, from, to) { const f = world.files.find((x) => x.name === from && !x.trashed); if (f) f.name = to; }

test('the settings list renamed to BLD-setting.csv is read as the settings, the same as before @regression @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-breeding_rule.csv', csv(['b1,t,dog.adult_from_months,6,2010-01-01,Pretend law,,,']));
  rename(guard.world, 'BLD-breeding_rule.csv', 'BLD-setting.csv');
  await HUBS.cdhub.open(page, guard);
  // step 1: the settings rows are there under the one name the code uses
  expect(await page.evaluate(() => (T['BLD-breeding_rule.csv'] || []).map((r) => r.rule_key))).toContain('dog.adult_from_months');
  // step 2: Compliance shows the setting as set
  await tabClick(page, '#nav button[data-go="compliance"]');
  await expect(page.locator('#compRules tr[data-rule="dog.adult_from_months"]')).toContainText('Pretend law');
});

test('both settings names in the folder: the hub refuses to guess and says keep one @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-breeding_rule.csv', csv(['b1,t,dog.adult_from_months,6,2010-01-01,Pretend law,,,']));
  put(guard.world, 'BLD-setting.csv', csv(['b2,t,dog.adult_from_months,9,2010-01-01,Other copy,,,']));
  await HUBS.cdhub.open(page, guard, { expectError: true }).catch(() => {});
  await expect.poll(() => page.evaluate(() => LOAD && LOAD.state)).toBe('ambiguous');
  await expect(page.locator('body')).toContainText('two settings files: keep one');
});
