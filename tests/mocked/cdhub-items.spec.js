// Items page (ITEMS, 14 Nov 2026): list, card, status, filters, CSV. Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

// Replaces a sample table that already exists (two files with one name stop the hub), else adds it.
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-items-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';

test.describe('CD Hub: items', () => {
  test('items list by kind, best to worst; the card shows room, tests and readings', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k1,t,pretend_plug,Pretend plug,x,o,2026-01-01', 'k2,t,pretend_ext,Pretend extinguisher,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by',
      ['i1,t,P-01,Pretend kettle,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o', 'i2,t,E-01,Pretend CO2,pretend_ext,,,,2 kg,2020-01-01,2099-01-01,,,,2026-01-01T00:00:00Z,o']));
    addTable(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days,item_kind',
      ['c1,t,pretend_pat,Pretend PAT,item,true,2020-01-01,365,pretend_plug', 'c2,t,pretend_svc,Pretend service,item,true,2020-01-01,3650,pretend_ext']));
    addTable(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id',
      ['l1,t,c1,,,,,ok,2020-05-28T12:00:00Z,,,o,,,typed,,,i1', 'l2,t,c2,,,,,ok,2024-05-28T12:00:00Z,,,o,,,typed,,,i2']));
    addTable(guard.world, 'BLD-check_field.csv', csv('id,tenant_id,type_key,field_key,label,kind,choices,required,sort,active,effective_from,set_at,set_by',
      ['f1,t,pretend_pat,look,Pretend look,choice,Pass|Fail,false,1,true,2020-01-01,,']));
    addTable(guard.world, 'BLD-check_value.csv', csv('id,tenant_id,check_log_id,check_field_id,field_key,value', ['v1,t,l1,f1,look,Pass']));
    addTable(guard.world, 'BLD-reading_kinds.csv', csv('id,tenant_id,kind_key,label,unit_id,value_shape,precision_dp,source,set_by,set_on', ['r1,t,pretend_earth,Pretend earth,Ω,single,2,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-reading_limits.csv', csv('id,tenant_id,kind_id,scope_table,scope_id,low,high,label,from_date,to_date,source,set_by,set_on', ['m1,t,r1,,,,0.1,,2020-01-01,,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-readings.csv', csv('id,tenant_id,kind_id,area_id,item_id,subject_id,check_log_id,value_min,value_max,value,unit_id,taken_at,in_range', ['g1,t,r1,,i1,,l1,,,0.2,Ω,2020-05-28T12:00:00Z,']));
    addTable(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,created_at,updated_at', ['n1,t,reading_kinds,r1,reading_for_job,check_types,pretend_pat,2020-01-01,,x,o,2026-01-01,,,,']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => { location.hash = '#/items'; });
    const rowsIn = page.locator('#itmPage .itm-row');
    await expect(rowsIn).toHaveCount(2);
    await expect(rowsIn.nth(0)).toContainText('Pretend CO2');        // in date first
    await expect(rowsIn.nth(1)).toContainText('Overdue');           // tested 2020, every 365 days
    await page.locator('[data-itm-filter="due"]').click();
    await expect(page.locator('#itmPage .itm-row')).toHaveCount(1);
    await page.locator('#itmPage .itm-row').first().click();
    await expect(page.locator('#itmCard')).toContainText('Pretend PAT');
    await expect(page.locator('#itmCard')).toContainText('outside');  // 0.2 Ω above the 0.1 limit
    await expect(page.locator('#itmCard [data-itm-form="archive"]')).toBeVisible();
    await page.locator('#itmCard [data-itm-form="test:pretend_pat"]').click();
    await page.locator('[name="r_r1"]').fill('0.09');
    await expect(page.locator('.itm-lim.ok')).toHaveText('inside limit');
  });

  test('a test never done is named in the list; the item is not called never tested (16 Nov 2026)', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k2,t,pretend_ext,Pretend extinguisher,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by',
      ['i2,t,E-01,Pretend CO2,pretend_ext,,,,,,,,,,2026-01-01T00:00:00Z,o', 'i3,t,E-02,Pretend foam,pretend_ext,,,,,,,,,,2026-01-01T00:00:00Z,o']));
    addTable(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days,item_kind',
      ['c2,t,pretend_svc,Pretend service,item,true,2020-01-01,3650,pretend_ext', 'c3,t,pretend_look,Pretend look,item,true,2020-01-01,30,pretend_ext']));
    addTable(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id',
      ['l2,t,c2,,,,,ok,2024-05-28T12:00:00Z,,,o,,,typed,,,i2']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => { location.hash = '#/items'; });
    const done = page.locator('#itmPage .itm-row', { hasText: 'Pretend CO2' });
    await expect(done).toContainText('Pretend look never done');
    await expect(done).toContainText('next 26 May 2034');
    await expect(done).not.toContainText('never tested');
    await expect(page.locator('#itmPage .itm-row', { hasText: 'Pretend foam' })).toContainText('never tested');
  });

  test('a next-due date already past reads Overdue since, not next (17 Nov 2026)', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k1,t,pretend_plug,Pretend plug,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by',
      ['i1,t,P-01,Pretend kettle,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o', 'i4,t,P-02,Pretend lamp,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o']));
    addTable(guard.world, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days,item_kind',
      ['c1,t,pretend_pat,Pretend PAT,item,true,2020-01-01,365,pretend_plug']));
    addTable(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id',
      ['l1,t,c1,,,,,ok,2020-05-28T12:00:00Z,,,o,,,typed,,,i1', 'l4,t,c1,,,,,ok,2099-01-01T12:00:00Z,,,o,,,typed,,,i4']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => { location.hash = '#/items'; });
    const late = page.locator('#itmPage .itm-row', { hasText: 'Pretend kettle' });
    await expect(late).toContainText('Overdue since 28 May 2021');
    await expect(late).not.toContainText('next 28 May 2021');
    await expect(page.locator('#itmPage .itm-row', { hasText: 'Pretend lamp' })).toContainText('next 1 Jan 2100');
  });

  test('the printed report shows each item with its photo, kind and expiry (18 Nov 2026)', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k2,t,pretend_ext,Pretend CO2 extinguisher,x,o,2026-01-01']));
    addTable(guard.world, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by',
      ['i2,t,E-01,Pretend CO2,pretend_ext,,,,2 kg,,2030-07-01,,,,2026-01-01T00:00:00Z,o', 'i3,t,E-02,Pretend foam,pretend_ext,,,,,,2030-07-01,,,,2026-01-01T00:00:00Z,o']));
    addTable(guard.world, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on',
      ['fl1,t,photo,PRETENDdrivePhotoId000001,,image/jpeg,e01.jpg,1,2026-11-18,,x,o,2026-11-18']));
    addTable(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,created_at,updated_at',
      ['n9,t,items,i2,main,files,fl1,2026-11-18,,x,o,2026-11-18,,,,']));
    guard.world.file('PRETENDdrivePhotoId000001', 'e01.jpg', '', { mimeType: 'image/jpeg' });   // the list thumbnail and the report read it
    guard.world.byId('PRETENDdrivePhotoId000001').thumbnailLink = 'https://example.com/pretend-e01.png';
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => { location.hash = '#/items'; });
    await expect(page.locator('#itmPage .itm-row')).toHaveCount(2);
    const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-itm-report="print"]').click()]);
    await expect(pop.locator('thead')).toContainText('Photo');
    const row = pop.locator('tbody tr', { hasText: 'E-01' });
    await expect(row).toContainText('Pretend CO2 extinguisher');
    await expect(row).toContainText('1 Jul 2030');
    await expect(row).toContainText('18 Nov 2026');            // the photo's date
    // the shared signed-in loader (staff/lib/photo-load.js), never the cookie thumbnail address
    await expect(row.locator('img.ph')).toHaveAttribute('data-photo-drive', 'PRETENDdrivePhotoId000001');
    await expect(pop.locator('tbody tr', { hasText: 'E-02' }).locator('img')).toHaveCount(0);
    await pop.close();
  });
});
