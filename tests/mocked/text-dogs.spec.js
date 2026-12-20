// FEWER, PLAINER WORDS on Dogs, Items, SOPs and Outstanding (4 Dec 2026, the owner: "many sentences are not needed, others
// nonsense"). Each says what to know or do, with no internal names. Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
test('Dogs, Items, SOPs and Outstanding say what to know or do in short plain lines @regression', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
  const open = async (id) => { await page.evaluate((i) => { history.replaceState(null, '', '#/' + i); go(i, false); }, id); };
  const main = page.locator('#main');
  // the move list: the dog and "to:", the rooms speak for themselves
  const dog = await page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
  const move = await page.evaluate(async (d) => { await BLDLazy.load(['move-list.js']); const x = CD._byId[d]; return movePickerHtml(x.area_id, d); }, dog);   // the move list loads later (move-list.js)
  expect(move).toMatch(/<b>Move .+ to:<\/b>/);
  expect(move).not.toMatch(/rooms with space, tap one, or Close/);
  // the dog card: notes not set up, no internal row names
  await open('dogs/' + dog);
  await main.evaluate((m) => m.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await expect(main.locator('[data-note-off]').first()).toHaveText('Notes are not set up yet.');
  await expect(main).not.toContainText('check list');
  // Items with none yet
  await open('items');
  await expect(main).toContainText('No items yet.');
  await expect(main).not.toContainText('once their list is set up');
  // an SOP whose wording is not added
  await open('sops/Cleaning');
  await expect(main).toContainText('SOP wording not added yet.');
  await expect(main).not.toContainText('Drive folder');
  // Outstanding: what to do, in plain words
  await open('work');
  await expect(main).toContainText('Set gestation timings in Compliance.');
  await expect(main).not.toContainText('gestation rows');
});
