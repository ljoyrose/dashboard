// Decide is a view, not a table. It lists the records waiting on the owner. Each row has one action.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

test.describe('CD Hub Decide', () => {
  test('Decide sits with Main and lists only records waiting on the owner; Show opens Do at that item', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('#chips .hcl')).toHaveText(['Main', 'Today', 'Do', 'Decide']);
    await page.locator('#chips button[data-go="decide"]').click();
    await expect(page.locator('#main h2').first()).toHaveText('Decide');
    const rows = page.locator('#decideCard .mrow');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('a sample answer');
    await rows.first().getByRole('button', { name: /^Show:/ }).click();
    await expect(page.locator('#main h2').first()).toHaveText('Outstanding');
    await expect(page.locator('#work-W001')).toBeFocused();
  });

  test('nothing waiting: Decide says so', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-WORK.csv', 'id,area,item,status,owner,blocked_on,evidence,note\nW002,sample,Sample open item,OPEN,other,,,\n');
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => go('decide'));
    await expect(page.locator('#decideCard')).toContainText('Nothing is waiting on you.');
  });
  test('Decide lists saves waiting in the approvals queue; room moves and rejected items are left out', async ({ page, guard }) => {
    const hd = 'event_id,pending_id,event,at,by,role,target_file,kind,row_id,corrects_id,note,payload_json,result\n';
    const q = (e, p, ev, file, kind, cor, note, pay) => [e, p, ev, '2026-12-20T09:15:00', 'Sample Staff', 'STAFF', file, kind, 'r-' + p, cor, note, '"' + pay.replace(/"/g, '""') + '"', ''].join(',');
    setFile(guard.world, 'BLD-_pending.csv', hd
      + q('e1', 'p1', 'queued', 'BLD-area_reading.csv', 'correction', 'ar-1', 'typed wrong', '{}') + '\n'
      + q('e2', 'p2', 'queued', 'BLD-occupancy.csv', 'new', '', '', '{"area_id":"A1"}') + '\n'
      + q('e3', 'p3', 'queued', 'BLD-check_log.csv', 'new', '', '', '{}') + '\n'
      + q('e4', 'p3', 'rejected', 'BLD-check_log.csv', 'new', '', '', '{}') + '\n'
      + q('e5', 'p4', 'queued', 'BLD-occupancy.csv', 'new', '', '', '{"off_site_kind":"sold"}') + '\n');
    await page.goto('cdhub/');
    await page.evaluate(() => localStorage.setItem('cdhub.owner.url', 'https://script.google.com/macros/s/OWNERPAGE/exec'));
    await signIn(page);
    await page.evaluate(() => go('decide'));
    const rows = page.locator('#decideCard .mrow');
    await expect(rows).toHaveCount(3);
    await expect(page.locator('#decideCard')).toContainText('Temperatures: correction waiting for approval');
    await expect(page.locator('#decideCard')).toContainText('From Sample Staff \u00b7 typed wrong');
    await expect(page.locator('#decideCard')).toContainText('Room moves: new entry waiting for approval');
    await expect(page.locator('#decideCard')).not.toContainText('Daily checks');
    const open = rows.filter({ hasText: 'Temperatures' }).getByRole('link', { name: /^Open owner page:/ });
    await expect(open).toHaveAttribute('href', 'https://script.google.com/macros/s/OWNERPAGE/exec?page=approve');
    await expect(open).toHaveAttribute('target', '_blank');
  });

  test('a waiting save with no owner page address offers Set up the owner page', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-_pending.csv', 'event_id,pending_id,event,at,by,role,target_file,kind,row_id,corrects_id,note,payload_json,result\n'
      + 'e1,p1,queued,2026-12-20T09:15:00,Sample Staff,STAFF,BLD-check_log.csv,new,r1,,,{},\n');
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => go('decide'));
    await expect(page.locator('#decideCard')).toContainText('Daily checks: new entry waiting for approval');
    await expect(page.locator('#decideCard').getByRole('button', { name: /^Set up the owner page:/ })).toBeVisible();
  });
});
