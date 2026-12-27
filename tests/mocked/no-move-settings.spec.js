// No-move: a job setting saved in Settings leaves its Save button and everything above or beside it in place, while
// saving, once saved and once refused. Invented rows; pretend save script.
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');
const { markAbove, movedSince } = require('../support/no-move');

function putTable(d, name, content) {
  const f = d.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); return; }
  d.file('nm-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
}
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  putTable(d, 'BLD-field_visibility.csv', 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason\nfv-t1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,x\n');
  putTable(d, 'BLD-audience.csv', 'id,code,name,description,is_signed_in,rank,notes\naud-staff,staff,Staff,x,yes,60,\n');
  putTable(d, 'BLD-code_register.csv', 'id,tenant_id,code_id,who,role,from_date,to_date,ended_by\n');
  putTable(d, 'BLD-inspect_link.csv', 'id,tenant_id,code_id,label,ends,made_at,made_by\n');
  putTable(d, 'BLD-check_type.csv', 'id,tenant_id,type_key,label,target,active,effective_from,every_days\ncty-feed,t,feeding,Feeding,dog,true,2026-01-01,1\ncty-week,t,weekly_test,Weekly test,dog,true,2026-01-01,7\n');
  putTable(d, 'BLD-check_setting.csv', 'id,tenant_id,type_key,record_as,every_days,frequency,session_row,from_date,to_date,source\n');
  putTable(d, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date\n');
  await use(d);
} });

for (const outcome of ['saved', 'refused']) {
  test('Settings job setting: Save and everything above it stay put once ' + outcome + ' @regression', async ({ page }) => {
    const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
    let release; const gate = new Promise((r) => { release = r; });
    await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
    await page.route(url, async (route) => {
      await gate;
      const j = outcome === 'saved' ? { ok: true, result: { status: 'saved', id: 'row-1' } } : { ok: false, message: 'Not saved.' };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    });
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
    await tabClick(page, '#nav button[data-go="admin"]');
    await page.locator('[data-adm-open="checks"]').click();
    const box = page.locator('[data-ck="weekly_test"]');
    const save = box.locator('[data-ck-save]');
    expect(await markAbove(page, save, '#adm-checks')).toBeGreaterThan(3);
    await save.click();
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // while saving
    release();
    await expect(box.locator('[data-ck-msg]')).not.toHaveText(/^(\s*|Saving.*)$/);
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // once answered
  });
}
