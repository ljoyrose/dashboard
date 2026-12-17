// CD Hub Admin (More -> Admin), owner-only. the owner 12 Nov 2026. Invented rows only.
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const FV = [
  'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason',
  'fv-t1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,every row',
  'fv-t2,ten-x,area,code,aud-staff,yes,,,test,2026-10-16,room list',
  'fv-t3,ten-x,area,*,aud-guest,yes,,,test,2026-11-08,guest room list',
  'fv-t4,ten-x,area,code,aud-guest,yes,,,test,2026-11-08,guest room list',
  'fv-t5,ten-x,subject,name,aud-public,yes,,,test,2026-09-24,shop window',
  'fv-t6,ten-x,area,code,aud-staff,yes,,,test,2099-01-01,not yet in force',
].join('\n') + '\n';
const AUD = 'id,code,name,description,is_signed_in,rank,notes\naud-staff,staff,Staff,works here,yes,60,\naud-public,public,Anyone on the internet,x,no,0,\n';
const CODES = 'id,tenant_id,code_id,who,role,from_date,to_date,ended_by\ncr-1,ten-x,sc-aaaaaa,Test Person,STAFF,2026-10-01,,\ncr-2,ten-x,sc-bbbbbb,Old Helper,STAFF,2026-01-01,2026-06-30,ended by owner\n';
const LINK = 'id,tenant_id,code_id,label,ends,made_at,made_by\nil-1,ten-x,ic-1,Test visit,2099-12-31,2026-11-01,test\nil-2,ten-x,ic-2,Old visit,2020-01-01,2019-12-25,test\n';

function world({ owner = true, codes = CODES } = {}) {
  const d = buildWorld();
  if (!owner) return d;
  d.file('adm-fv', 'BLD-field_visibility.csv', FV, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  d.file('adm-aud', 'BLD-audience.csv', AUD, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  d.file('adm-codes', 'BLD-code_register.csv', codes, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  d.file('adm-link', 'BLD-inspect_link.csv', LINK, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return d;
}
const asOwner = base.extend({ world: async ({}, use) => use(world()) });
const asOther = base.extend({ world: async ({}, use) => use(world({ owner: false })) });
// 14 Dec 2026 (the owner: a count must name its items): ten open links and one ended
const MANY = 'id,tenant_id,code_id,label,ends,made_at,made_by\n' + Array.from({ length: 10 }, (_, i) => `il-${i},ten-x,ic-${i},Visit ${i + 1},2099-12-${String(i + 10).padStart(2, '0')},2026-11-01,test`).join('\n') + '\nil-x,ten-x,ic-x,Old visit,2020-01-01,2019-12-25,test\n';
const asOwnerMany = base.extend({ world: async ({}, use) => { const d = world(); putTable(d, 'BLD-inspect_link.csv', MANY); await use(d); } });
const asOwnerEmpty = base.extend({ world: async ({}, use) => use(world({ codes: 'id,tenant_id,code_id,who,role,from_date,to_date,ended_by\n' })) });
function putTable(d, name, content) {
  const f = d.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); return; }
  d.file('adm-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
}
function worldChecks() {
  const d = world();
  putTable(d, 'BLD-check_type.csv', 'id,tenant_id,type_key,label,target,active,effective_from,every_days\ncty-feed,t,feeding,Feeding,dog,true,2026-01-01,1\ncty-week,t,weekly_test,Weekly test,dog,true,2026-01-01,7\n');
  putTable(d, 'BLD-check_setting.csv', 'id,tenant_id,type_key,record_as,every_days,frequency,session_row,from_date,to_date,source\n');
  putTable(d, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date\n');
  return d;
}
const asChecks = base.extend({ world: async ({}, use) => use(worldChecks()) });

const open = async (page) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};

asOther.describe('CD Hub Admin: not the owner', () => {
  asOther('no Admin in More without the permission rows; Staff shows without owner links', async ({ page }) => {
    await open(page);
    await expect(page.locator('#nav button[data-go="admin"]')).toHaveCount(0);
    await tabClick(page, '#nav button[data-go="staff"]');
    await expect(page.locator('#main a.adm-card', { hasText: 'Jobs' })).toHaveAttribute('href', /staff\/#m\/jobs$/);
    await expect(page.locator('#main a.adm-card', { hasText: 'Print' })).toHaveCount(0);
  });
});

asOwner.describe('CD Hub Admin: owner', () => {
  asOwner('Admin is in More; set-up QR is one tap away and names the staff host', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('#main h2')).toContainText('Settings');
    await expect(page.locator('[data-adm-open]')).toHaveCount(15);   // visits card plus check settings, plus Features on/off (8 Dec 2026)
    await expect(page.locator('[data-adm-open]').first()).toHaveAttribute('data-adm-open', 'codes');
    await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-fake-address/exec'); go('admin', false); });
    await page.locator('[data-adm-open="phone"]').click();
    const staff = await page.evaluate(() => {
      var path = location.pathname, i = path.indexOf('/cdhub/');
      return location.origin + (i >= 0 ? path.slice(0, i) : '') + '/cdhub/staff/';
    });
    await expect(page.locator('#adm-phone')).toContainText('ljoyrose.github.io');
    await expect(page.locator('#adm-phone')).not.toContainText('pages.dev');
    await page.locator('[data-adm-qr]').click();
    await expect(page.locator('.adm-qr svg')).toBeVisible();
    const held = await page.evaluate(() => { const b = BLDQr.svg; let t = ''; BLDQr.svg = (x, l) => { t = x; return b(x, l); }; go('admin', false); return new Promise((r) => setTimeout(() => r(t), 300)); });
    expect(held.indexOf('https://ljoyrose.github.io/dashboard/cdhub/staff/#setup=')).toBe(0);
    expect(held).not.toContain('pages.dev');
    expect(held.indexOf(staff)).toBe(-1);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /code/i.test(k)).map((k) => localStorage.getItem(k)).join(''))).toBe('');
  });

  asOwner('who sees what comes from the live rows on today\'s date, with the row behind each mark', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    const map = page.locator('#admMap');
    await expect(map.locator('[data-adm-aud="aud-staff"]').first()).toHaveText('Staff');
    await expect(map.locator('[data-adm-aud="aud-guest"]').first()).toBeVisible();
    await map.locator('[data-adm-cell="area|aud-staff"]').first().click();
    const why = page.locator('#admMap .adm-why');
    await expect(why).toContainText('fv-t2');
    await expect(why).toContainText('16 Oct 2026');
    await expect(why).not.toContainText('fv-t6');   // a row from a later date is not in force today
    await expect(page.locator('#admMap .adm-later')).toContainText('Website people');
  });

  asOwner('inspector links read from rows: open and ended', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('[data-adm-open="inspect"] small')).toHaveText('1 open');
    await page.locator('[data-adm-open="inspect"]').click();
    await expect(page.locator('#adm-inspect')).toContainText('Test visit');
    await expect(page.locator('#adm-inspect')).toContainText('31 Dec 2099');
    await expect(page.locator('#adm-inspect')).toContainText('ended');
  });

  asOwnerMany('inspector links: "N open" lists all N open links, even more than 8 @regression @live', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('[data-adm-open="inspect"] small')).toHaveText('10 open');
    await page.locator('[data-adm-open="inspect"]').click();
    const box = page.locator('#adm-inspect');
    for (let i = 1; i <= 10; i++) await expect(box.locator('.adm-list li', { hasText: new RegExp('\\bVisit ' + i + '\\b') })).toHaveCount(1);
    await expect(box.locator('.adm-list li').filter({ hasNotText: 'ended' })).toHaveCount(10);
    await expect(box).toContainText('10 open now.');
  });

  asOwner('the 3-year list shows, most frequent first', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('#admFuture .adm-future tbody tr').first()).toContainText('Approve pending saves');
    await page.locator('[data-adm-future]').click();
    await expect(page.locator('#admFuture .adm-future tbody tr')).toHaveCount(62);
  });

  asOwner('Codes is first: every code by name, role and dates, ended ones kept; remind means reset', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('[data-adm-open="codes"] small')).toHaveText('1 live');
    await page.locator('[data-adm-open="codes"]').click();
    const c = page.locator('#adm-codes');
    await expect(c).toContainText('Test Person');
    await expect(c).toContainText('1 Oct 2026');
    await expect(c).toContainText('Old Helper');
    await expect(c).toContainText('30 Jun 2026');
    await expect(c).toContainText('ended');
    await expect(c).toContainText('Remind');
  });

  asOwner('Admin tables keep their column widths as rows load, show all and redraw (house-table)', async ({ page }) => {
    await open(page);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && !LOAD.copy);
    await tabClick(page, '#nav button[data-go="admin"]');
    await expect(page.locator('#admFuture .adm-future tbody tr').first()).toBeVisible();
    const widths = () => page.locator('#admFuture table.house-table thead th').evaluateAll((hs) => hs.map((h) => Math.round(h.getBoundingClientRect().width)));
    const before = await widths();
    expect(before.length).toBe(3);
    await page.locator('[data-adm-future]').click();   // 8 rows to 62
    await expect(page.locator('#admFuture .adm-future tbody tr')).toHaveCount(62);
    expect(await widths()).toEqual(before);
    await page.evaluate(() => { redrawAfterRead(); });   // the redraw after the later tables land
    await expect(page.locator('#admFuture .adm-future tbody tr').first()).toBeVisible();
    expect(await widths()).toEqual(before);
    // a long row cannot push the columns about
    await page.evaluate(() => { const tb = document.querySelector('#admFuture tbody'); const tr = tb.rows[0].cloneNode(true); tr.cells[0].textContent = 'x'.repeat(300); tb.appendChild(tr); });
    expect(await widths()).toEqual(before);
    await page.locator('[data-adm-open="codes"]').click();
    await expect(page.locator('#adm-codes table.house-table td[data-label="Who"]').first()).toContainText('Test Person');
  });

  asOwner('on a phone, Admin table rows read as label / value lines', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await tabClick(page, '#nav button[data-go="admin"]');
    const row = page.locator('#admFuture .adm-future tbody tr').first();
    await expect(row).toBeVisible();
    expect(await page.locator('#admFuture thead').evaluate((e) => getComputedStyle(e).display)).toBe('none');
    expect(await row.locator('td').first().evaluate((e) => [getComputedStyle(e).display, getComputedStyle(e, '::before').content])).toEqual(['grid', '"Job"']);
    const fit = await page.locator('#admFuture .adm-future').evaluate((e) => e.scrollWidth <= e.clientWidth);
    expect(fit).toBe(true);
  });

  asOwner('Staff in More lists every staff page; owner links open Admin on the right card', async ({ page }) => {
    await open(page);
    await tabClick(page, '#nav button[data-go="staff"]');
    for (const t of ['Board', 'Jobs', 'Scan', 'Temps', 'Where', 'This phone', 'Guest', 'Inspector', 'Print', 'Phone set-up', 'Codes']) {
      await expect(page.locator('#main a.adm-card', { hasText: t }).first()).toBeVisible();
    }
    await expect(page.locator('#main a.adm-card', { hasText: 'Checks' })).toHaveCount(0);   // retired 22 Nov 2026: checks are on Jobs
    await expect(page.locator('#main a[href$="checks/"]')).toHaveCount(0);
    await page.locator('#main a.adm-card', { hasText: 'Phone set-up' }).click();
    await expect(page.locator('#adm-phone')).toBeVisible();
  });
});

asOwnerEmpty('Codes: an empty register (V8 live, not yet filled) says to press Fill the code register on the owner page', async ({ page }) => {
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await expect(page.locator('[data-adm-open="codes"] small')).toHaveText('0 live');
  await page.locator('[data-adm-open="codes"]').click();
  await expect(page.locator('#adm-codes')).toContainText('Fill the code register');
});

// 15 Nov 2026: Set up a phone → Show QR stuck on "Drawing…". The QR now fills its own box when the drawer loads (no
// page redraw needed), and a drawer that does not load says so instead of waiting for ever.
asOwner('Show QR draws even when the page is not redrawn', async ({ page }) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/staff\/lib\/qr\.js$/, async (route) => { await gate; route.continue(); });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-fake-address/exec'); go('admin', false); });
  await page.locator('[data-adm-open="phone"]').click();
  await page.locator('[data-adm-qr]').click();
  await expect(page.locator('#adm-qr-box')).toContainText('Drawing');
  await page.evaluate(() => { const f = document.getElementById('admFuture'); if (f) f.remove(); });   // the old redraw needed this
  release();
  await expect(page.locator('#adm-qr-box .adm-qr svg')).toBeVisible();
});

asOwner('Show QR: a QR drawer that cannot load says so, and Show QR tries again', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|ERR_FAILED|qr\.js/);   // the drawer is made to fail on purpose
  await page.route(/staff\/lib\/qr\.js$/, (route) => route.abort());
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-fake-address/exec'); go('admin', false); });
  await page.locator('[data-adm-open="phone"]').click();
  await page.locator('[data-adm-qr]').click();
  await expect(page.locator('#adm-phone')).toContainText('did not load');
  await page.unroute(/staff\/lib\/qr\.js$/);
  await page.locator('[data-adm-qr]').click();   // Hide
  await page.locator('[data-adm-qr]').click();   // Show again
  await expect(page.locator('#adm-phone .adm-qr svg')).toBeVisible();
});

// the owner 15 Nov 2026: an always-visible link labelled exactly "Script page" opens the owner page.
asOwner('Admin always shows a "Script page" link to the owner page', async ({ page }) => {
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-fake-address/exec'); localStorage.setItem('cdhub.owner.url', 'https://script.google.com/macros/s/SAMPLE-owner-page/exec'); go('admin', false); });
  const link = page.locator('.adm-script a', { hasText: 'Script page' });
  await expect(link).toHaveText('Script page');
  await expect(link).toHaveAttribute('href', /SAMPLE-owner-page\/exec\?page=approve$/);
});

// 29 Nov 2026: the owner page opened from the save address said "for the kennel owner" to the owner (the save address is
// open to anyone, so Google does not say who is looking). The owner page links now use the owner deployment's own address,
// kept on this phone from Settings; with none they say so, and the save address is refused as the owner address.
// Invented addresses only.
asOwner('owner page links use the owner page address from Settings; with none they say so, and the save address is refused @regression @live', async ({ page }) => {
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-hub-save/exec'); localStorage.removeItem('cdhub.owner.url'); go('admin', false); });
  await expect(page.locator('.adm-script')).toContainText('Owner page link not set up yet. Add it in Settings');
  await expect(page.locator('.adm-script [data-go="admin/owner-url"]')).toHaveText('Add it in Settings');   // 4 Dec 2026: a button to the box, never plain text
  await page.locator('.adm-script [data-go="admin/owner-url"]').click();
  await expect(page.locator('#admOwnerUrl')).toBeFocused();
  await expect(page.locator('#admOwnerUrl')).toBeInViewport();
  await expect(page.locator('a[href*="page=approve"]')).toHaveCount(0);   // never a link that turns the owner away
  const box = page.locator('#admOwnerUrl');
  await box.fill('https://script.google.com/macros/s/SAMPLE-hub-save/exec');
  await page.locator('[data-owner-url-save]').click();
  await expect(page.locator('[data-owner-url-msg]')).toContainText('That is the save address');
  await box.fill('https://example.com/not-a-script');
  await page.locator('[data-owner-url-save]').click();
  await expect(page.locator('[data-owner-url-msg]')).toContainText('That address is not right');
  await box.fill('https://script.google.com/macros/s/SAMPLE-owner-page/exec');
  await page.locator('[data-owner-url-save]').click();
  await expect(page.locator('.adm-script a', { hasText: 'Script page' })).toHaveAttribute('href', 'https://script.google.com/macros/s/SAMPLE-owner-page/exec?page=approve');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.owner.url'))).toBe('https://script.google.com/macros/s/SAMPLE-owner-page/exec');
  await page.locator('[data-adm-open="codes"]').click();
  await expect(page.locator('#adm-codes a.btn[href*="page=approve"]').first()).toHaveAttribute('href', /SAMPLE-owner-page\/exec\?page=approve/);
});

// the owner 16 Nov 2026: "it says what to do but no link". Add staff opens the owner page with a real button.
asOwner('Add staff has a Make a code button to the owner page codes section', async ({ page }) => {
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/SAMPLE-fake-address/exec'); localStorage.setItem('cdhub.owner.url', 'https://script.google.com/macros/s/SAMPLE-owner-page/exec'); go('admin', false); });
  await page.locator('[data-adm-open="staff"]').click();
  const link = page.locator('.adm-make a', { hasText: 'Make a code' });
  await expect(link).toHaveAttribute('href', /SAMPLE-owner-page\/exec\?page=approve&section=codes$/);
  await expect(page.locator('#adm-staff')).toContainText('name tag');
});

asOwner('Check settings shows the legal minimum and refuses a shorter keep period', async ({ page }) => {
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  await expect(page.locator('#adm-checks')).toContainText('How long check records are kept');
  await expect(page.locator('#adm-checks')).toContainText('Legal minimum: 6 years');
  await page.locator('#adm-checks [data-ck-years]').fill('4');
  await page.locator('#adm-checks [data-ck-keep]').click();
  await expect(page.locator('#adm-checks [data-ck-msg]')).toContainText('at least 6 years');
});

asChecks('Check settings saves times a day and feeding age bands as breeding rules @live', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'row-test-' + sent.length } }) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  const feed = page.locator('[data-ck="feeding"]');
  await expect(feed.locator('[data-ck-times]')).toBeVisible();
  await expect(feed.locator('[data-ck-band]')).toHaveCount(1);
  await expect(page.locator('[data-ck="weekly_test"] [data-ck-times]')).toHaveCount(0);
  await feed.locator('[data-ck-age-from]').fill('0');
  await feed.locator('[data-ck-save]').click();
  await expect(feed.locator('[data-ck-msg]')).toContainText('whole days');
  expect(sent).toHaveLength(0);
  await feed.locator('[data-ck-age-from]').fill('');
  await feed.locator('[data-ck-times]').fill('2');
  await feed.locator('[data-ck-add]').click();
  await expect(feed.locator('[data-ck-band]')).toHaveCount(2);
  const bands = feed.locator('[data-ck-band]');
  await bands.nth(0).locator('[data-ck-age-from]').fill('0');
  await bands.nth(0).locator('[data-ck-age-to]').fill('10');
  await bands.nth(0).locator('[data-ck-meals]').fill('4');
  await bands.nth(1).locator('[data-ck-age-from]').fill('11');
  await bands.nth(1).locator('[data-ck-meals]').fill('2');
  await feed.locator('[data-ck-save]').click();
  await expect(feed.locator('[data-ck-msg]')).toHaveText('Saved.');
  expect(sent.map((b) => b.table)).toEqual(['check_setting', 'breeding_rule', 'breeding_rule']);
  expect(sent[0].fields.type_key).toBe('feeding');
  expect(sent[0].fields.times_per_day).toBeUndefined();
  expect(JSON.stringify(sent[0].fields)).not.toContain('by_age');
  expect(sent[1].fields).toMatchObject({ rule_key: 'job.times_per_day.feeding', value: '2' });
  expect(sent[2].fields).toMatchObject({ rule_key: 'job.times_per_day.feeding.by_age', value: '0-10:4|11-:2' });
});

// Save audit 29 Nov 2026: retention_setting had no tested save (only the refusal), so the save is checked on the deployed page.
asChecks('How long check records are kept: 7 years saves one retention_setting row for checks @live', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'row-test-' + sent.length } }) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  await page.locator('#adm-checks [data-ck-years]').fill('7');
  await page.locator('#adm-checks [data-ck-keep]').click();
  await expect(page.locator('#adm-checks [data-ck-msg]').first()).toHaveText('Saved.');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ table: 'retention_setting', fields: { section: 'checks', keep_years: '7' } });
});

// Adults only in the app (owner 4 Dec 2026: "settable in the app wherever the owner edits a job"). Young dogs on a dog job
// saves a new version of the job (check_type, copied from the row in force) from the From day, after the setting row.
asChecks('Check settings: Young dogs "Adults only" saves a new version of the job from the From day @regression @live', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'row-test-' + sent.length } }) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  const wk = page.locator('[data-ck="weekly_test"]');
  const sel = wk.locator('[data-ck-adults]');
  await expect(sel).toHaveValue('');
  await wk.locator('[data-ck-save]').click();   // no change: only the setting row
  await expect(wk.locator('[data-ck-msg]')).toHaveText('Saved.');
  expect(sent.map((b) => b.table)).toEqual(['check_setting']);
  await sel.selectOption('true');
  await wk.locator('[data-ck-from]').fill('2026-12-10');
  await wk.locator('[data-ck-save]').click();
  await expect.poll(() => sent.length).toBe(3);
  const row = sent[2];
  expect(row.table).toBe('check_type');
  expect(row.action).toBe('add');
  expect(row.fields).toMatchObject({ type_key: 'weekly_test', label: 'Weekly test', target: 'dog', every_days: '7', adults_only: 'true', effective_from: '2026-12-10' });
  expect(row.fields.id).toBeUndefined();
  await expect(wk.locator('[data-ck-msg]')).toHaveText('Saved.');
  // the row in force is the new one on that day: the select reads Adults only
  await page.evaluate(() => { go('admin', false); });
});

// Save audit 17 Dec 2026 (owner: never "Saved" unless it was). Check settings: Save is off while saving (a double press
// sent twice); a refused part says which parts were saved, in the warning colour; a save waiting for approval says so and
// is not added to the lists in force.
asChecks('Check settings: one press sends once; a refused times rule names it and what was saved, in the warning colour @regression', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  let release;
  const hold = new Promise((r) => { release = r; });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    if (b.table === 'check_setting') await hold;
    const body = b.table === 'breeding_rule'
      ? { ok: false, code: 'INVALID', message: 'Some details need fixing.', fields: { value: 'Use a whole number from 1 to 12.' } }
      : { ok: true, result: { status: 'saved', id: 'row-test-' + sent.length } };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  const feed = page.locator('[data-ck="feeding"]');
  await feed.locator('[data-ck-times]').fill('2');
  const save = feed.locator('[data-ck-save]');
  await save.click();
  await expect(save).toBeDisabled();
  await save.click({ force: true });
  await page.waitForTimeout(200);
  release();
  const line = feed.locator('[data-ck-msg] [data-saved="bad"]');
  await expect(line).toHaveText('Not saved: the times of day: Use a whole number from 1 to 12. Saved: the setting.');
  await expect(feed.locator('[data-ck-msg]')).not.toContainText(/^Saved/);
  await expect(save).toBeEnabled();
  expect(sent.filter((b) => b.table === 'check_setting')).toHaveLength(1);   // the second press sent nothing
});

asChecks('Check settings: a save waiting for approval says so and is not added to the lists in force; How long kept too @regression', async ({ page }) => {
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'queued', id: 'pnd-' + sent.length } }) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  const before = await page.evaluate(() => ({ s: (T['BLD-check_setting.csv'] || []).length, r: (T['BLD-retention_setting.csv'] || []).length }));
  const feed = page.locator('[data-ck="feeding"]');
  await feed.locator('[data-ck-save]').click();
  await expect(feed.locator('[data-ck-msg] [data-saved="wait"]')).toHaveText('Sent, waiting for approval.');
  await page.locator('#adm-checks [data-ck-years]').fill('7');
  await page.locator('#adm-checks [data-ck-keep]').click();
  await expect(page.locator('#adm-checks [data-ck="__keep"] [data-ck-msg]')).toHaveText('Sent, waiting for approval.');
  const after = await page.evaluate(() => ({ s: (T['BLD-check_setting.csv'] || []).length, r: (T['BLD-retention_setting.csv'] || []).length }));
  expect(after).toEqual(before);   // nothing waiting is shown as in force
});

// Bugbot on #1448: a redraw while saving (the future list loading) gave back an enabled Save and lost the line, and a save
// the page keeps to send later was called "Not saved".
asChecks('Check settings: a redraw while saving keeps Save off and the line; a save kept to send later says not sent yet and the parts after it wait @regression', async ({ page, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the browser logs the request that could not go; that is the point
  const url = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const sent = [];
  let release, mode = 'hold';
  const tried = [];
  const hold = new Promise((r) => { release = r; });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, url);
  await page.route(url, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (mode === 'down' && b.table) { tried.push(b.table); return route.abort('internetdisconnected'); }
    sent.push(b);
    if (b.table === 'check_setting') await hold;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'row-test-' + sent.length } }) });
  });
  await open(page);
  await tabClick(page, '#nav button[data-go="admin"]');
  await page.locator('[data-adm-open="checks"]').click();
  const feed = page.locator('[data-ck="feeding"]');
  await feed.locator('[data-ck-save]').click();
  await page.evaluate(() => { go('admin', false); });   // the page draws again mid-save
  await expect(feed.locator('[data-ck-save]')).toBeDisabled();
  await expect(feed.locator('[data-ck-msg]')).toHaveText('Saving…');
  release();
  await expect(feed.locator('[data-ck-msg] [data-saved="good"]')).toHaveText('Saved.');
  await expect(feed.locator('[data-ck-save]')).toBeEnabled();
  expect(sent.filter((b) => b.table === 'check_setting')).toHaveLength(1);
  mode = 'down';
  await feed.locator('[data-ck-times]').fill('2');   // a times rule follows the setting: it must wait for the kept setting
  await feed.locator('[data-ck-save]').click();
  await expect(feed.locator('[data-ck-msg]')).toContainText('Not sent yet, kept here: the setting.');
  await expect(feed.locator('[data-ck-msg] [data-saved="bad"]')).toContainText(/^Not saved: the other parts/);
  await page.waitForTimeout(300);
  expect(tried.filter((t) => t !== 'check_setting')).toEqual([]);   // nothing after the kept part was tried
});
