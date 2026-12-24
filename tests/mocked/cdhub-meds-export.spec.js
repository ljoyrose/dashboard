// Medicines export panel (2 Dec 2026; the owner's approved mockup, boards 1 and 2). Opened from a dog's Medicines (preset to
// that dog) and from Compliance > Medicines register (preset to all dogs). PDF report (printed by the browser), CSV and an
// inspector pack (ZIP). Nothing is written. Invented dogs and rows only (Dog A, Dog B, Staff 1); pretend Drive.
const fs = require('fs');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { tabClick, compOpen } = require('../support/tabs');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const londonToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function world(w) {
  const day = londonToday();
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-microchip.csv', csv('id,subject_id,chip_number', ['mc-1,sub-a,900000000000001']));
  put(w, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,reason,source,note,end_reason,request_id,corrects_id,change_reason,saved_by', [
    `dsp-1,t,sub-a,${day},Pretend wormer,1 tab,oral,B1,2027-05-31,Staff 1,,dashboard,,,,,,Staff 1`,
    `dsp-2,t,sub-a,${day},=CMD tablet,1 tab,oral,,,Staff 1,,dashboard,,,,,,Staff 1`,
    `dsp-3,t,sub-a,${day},Pretend wormer,1 tab,oral,B1,2027-05-31,Owner,,dashboard,,Entered on the wrong dog,,dsp-1,,Owner`,
    `dsp-4,t,sub-b,${day},Pretend drops,2 ml,ear,,,Staff 1,,dashboard,,,,,,Staff 1`]));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    `fil-p,t,photo,DRIVEmedphoto001,,image/png,label.png,90,${day},,camera,owner,${day}`,
    `fil-l,t,upload,DRIVEvetletter01,,application/pdf,vet-letter.pdf,900,${day},,upload,owner,${day}`]));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    `l1,t,dispense,dsp-2,files,fil-p,evidence,,,${day},,proof,owner,${day},`,
    `l2,t,dispense,dsp-2,files,fil-l,evidence,,,${day},,proof,owner,${day},`]));
}
async function open(page, guard) {
  world(guard.world);
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVEmedphoto001\?alt=media/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVEvetletter01\?alt=media/, (r) => r.fulfill({ status: 500, contentType: 'text/plain', body: 'pretend failure' }));
  await HUBS.cdhub.open(page, guard);
}
async function fromDogCard(page) {
  await page.evaluate(() => go('dogs/sub-a'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  await card.locator('.med-bar [data-med-act="export"]').click();
  const p = page.locator('.mxp[data-k="meds-export"]');
  await expect(p.getByRole('heading', { name: 'Export medicines' })).toBeVisible();
  return p;
}
/* A small ZIP reader for the test: the central directory, then each entry's bytes (store only). */
function unzip(buf) {
  const b = Buffer.from(buf), eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = b.readUInt16LE(eocd + 10); let p = b.readUInt32LE(eocd + 16); const out = {};
  for (let i = 0; i < n; i++) {
    const size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString('utf8'), lnl = b.readUInt16LE(off + 26), lel = b.readUInt16LE(off + 28);
    out[name] = b.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + size);
    p += 46 + nl + el + cl;
  }
  return out;
}

test('the dog card Export opens the panel for that dog; the register Export is for all dogs; quick ranges show their real dates @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, guard);
  const p = await fromDogCard(page);
  await expect(p.locator('input[name="mxp-who"][value="dog"]')).toBeChecked();
  await expect(p.locator('.mxp-opt', { hasText: 'This animal (Dog A)' })).toBeVisible();
  await expect(p.locator('[data-k="mxp-sum"]')).toContainText('Dog A,');
  await expect(p.locator('[data-k="mxp-sum"]')).toContainText('2 doses, 1 removed');
  // the quick ranges: the dates follow, and "last 3 months" names its first day
  const today = londonToday(), y = +today.slice(0, 4), m = +today.slice(5, 7);
  let m3 = m - 2, y3 = y; if (m3 < 1) { m3 += 12; y3 -= 1; }
  const from3 = y3 + '-' + String(m3).padStart(2, '0') + '-01';
  await expect(p.locator('[data-mxp-range="last_3_months"]')).toHaveText('1 ' + MON[m3 - 1] + ' – today');
  await expect(p.locator('[data-mxp-range="last_3_months"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('[data-mxp-from]')).toHaveValue(from3);
  await p.locator('[data-mxp-range="this_month"]').click();
  await expect(p.locator('[data-mxp-from]')).toHaveValue(today.slice(0, 8) + '01');
  await expect(p.locator('[data-mxp-to]')).toHaveValue(today);
  await p.locator('[data-mxp-range="this_year"]').click();
  await expect(p.locator('[data-mxp-from]')).toHaveValue(y + '-01-01');
  await p.locator('[data-mxp-range="all"]').click();
  await expect(p.locator('[data-mxp-from]')).toHaveValue('');
  // phone: every control is a 44px target and nothing scrolls sideways
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, .mxp-opt, .mxp-chk, input[type=date]')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim()));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-mxp-close]').click();
  await expect(p).toHaveCount(0);
  // Compliance > Medicines register
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compMeds']) await compOpen(page, id);   // its sections sit on Compliance tabs
  await page.locator('#compMeds [data-med-export]').click();
  const q = page.locator('.mxp[data-k="meds-export"]');
  await expect(q.locator('input[name="mxp-who"][value="all"]')).toBeChecked();
  await expect(q.locator('[data-k="mxp-sum"]')).toContainText('All animals,');   // no species on these records: the neutral word
  await expect(q.locator('[data-k="mxp-sum"]')).toContainText('3 doses');
});

test('CSV download: the removed dose says removed, a formula-looking cell is made safe, and the file starts with a BOM @live', async ({ page, guard }) => {
  await open(page, guard);
  const p = await fromDogCard(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), p.locator('[data-mxp-do="csv"]').click()]);
  const today = londonToday();
  let m3 = +today.slice(5, 7) - 2, y3 = +today.slice(0, 4); if (m3 < 1) { m3 += 12; y3 -= 1; }
  expect(dl.suggestedFilename()).toBe(`medicines_Dog-A_${y3}-${String(m3).padStart(2, '0')}-01_${today}.csv`);
  const buf = fs.readFileSync(await dl.path());
  expect([buf[0], buf[1], buf[2]]).toEqual([0xEF, 0xBB, 0xBF]);
  const text = buf.toString('utf8').slice(1);
  expect(text.split('\r\n')[0]).toMatch(/^Status,Late,Date,Dog,/);
  expect(text).toMatch(new RegExp(`^removed,,${today},Dog A,900000000000001,Pretend wormer,1 tab,oral,B1,2027-05-31,Staff 1,Entered on the wrong dog,Owner,`, 'm'));
  expect(text).toContain(`given,,${today},Dog A,900000000000001,'=CMD tablet,`);
  expect(text).toContain('photos/' + today + '_Dog-A_CMD-tablet.jpg');
  expect(text).not.toContain('Dog B');
  await expect(p.locator('[data-mxp-msg]')).toHaveText('Downloaded 2 doses as CSV.');
});

test('the inspector pack holds the report, CSV, about.txt and a photo; an attachment that cannot be fetched is named and the pack still downloads @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 500/);   // the pretend Drive refuses the vet letter on purpose
  await open(page, guard);
  const p = await fromDogCard(page);
  await expect(p.locator('[data-k="mxp-size"]')).toContainText('Estimated size:');
  const [dl] = await Promise.all([page.waitForEvent('download'), p.locator('[data-mxp-do="zip"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/^medicines_Dog-A_\d{4}-\d{2}-01_\d{4}-\d{2}-\d{2}\.zip$/);
  const z = unzip(fs.readFileSync(await dl.path()));
  const today = londonToday();
  expect(Object.keys(z).sort()).toEqual(['about.txt', 'medicines-report.html', 'medicines.csv', 'photos/' + today + '_Dog-A_CMD-tablet.jpg']);
  expect(z['photos/' + today + '_Dog-A_CMD-tablet.jpg'].slice(0, 3)).toEqual(Buffer.from([0xFF, 0xD8, 0xFF]));   // a JPEG thumbnail
  const about = z['about.txt'].toString('utf8');
  expect(about).toMatch(/^Medicines export\r\n/);
  expect(about).toContain('Made by: Owner');
  expect(about).toContain('open medicines-report.html in a browser and print it to PDF');
  expect(about).toContain('not included: vet-letter.pdf (Drive answered 500)');
  const report = z['medicines-report.html'].toString('utf8');
  expect(report).toContain('<img class="ph" src="photos/' + today + '_Dog-A_CMD-tablet.jpg"');
  expect(report).not.toContain('window.print');
  expect(report).toContain('in the ZIP as attachments/' + today + '_Dog-A_CMD-tablet.pdf');
  await expect(p.locator('[data-mxp-msg]')).toContainText('1 not included (named in about.txt)');
});

test('the PDF report prints a removed dose as REMOVED, struck through, never as given @regression', async ({ page, guard, context }) => {
  await context.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await open(page, guard);
  const p = await fromDogCard(page);
  await p.locator('input[name="mxp-ph"][value="none"]').check();
  const [pop] = await Promise.all([context.waitForEvent('page'), p.locator('[data-mxp-do="pdf"]').click()]);
  await expect(pop).toHaveURL(/cdhub\/meds-print\.html/);
  await expect(pop.locator('h1')).toHaveText('Medicines record');
  const removed = pop.locator('tr[data-id="dsp-1"]');
  await expect(removed).toHaveAttribute('data-status', 'removed');
  await expect(removed).toHaveClass(/struck/);
  await expect(removed).toContainText('REMOVED');
  await expect(removed).toContainText('by Owner: Entered on the wrong dog');
  expect(await removed.locator('td').nth(2).locator('s').first().textContent()).toBe('Pretend wormer');
  expect(await pop.locator('tr[data-status="given"]').count()).toBe(1);   // only the =CMD tablet dose is given
  await expect(pop.locator('tr[data-id="dsp-3"]')).toHaveCount(0);       // the Remove row is not a dose of its own
  await expect(pop.locator('.tiles')).toContainText('1doses given');
  await expect(pop.locator('.top')).toContainText('microchip 900000000000001');
  await expect(pop.locator('.foot')).toContainText('Nothing on this record has been deleted');
  await expect.poll(() => pop.evaluate(() => window.__printed || 0)).toBeGreaterThan(0);
  expect(await pop.evaluate(() => parseFloat(getComputedStyle(document.querySelector('td')).fontSize))).toBeGreaterThanOrEqual(16);   // 12pt
});

test('Medicines export and import name the animals in the species words: a cat site says Cats and a cat @live', async ({ page, guard }) => {
  world(guard.world);
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,species', ['sub-a,t,Dog A,Female,2021-01-01,Adult,entire,cat', 'sub-b,t,Dog B,Male,2021-01-01,Adult,entire,cat']));
  put(guard.world, 'BLD-species.csv', csv('id,code,common_name,young_word,group_of_young_word,adult_female_word,adult_male_word', ['sp-zz,cat,Cat,kitten,litter,queen,tom']));
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compMeds']) await compOpen(page, id);   // its sections sit on Compliance tabs
  await page.locator('#compMeds [data-med-export]').click();
  const q = page.locator('.mxp[data-k="meds-export"]');
  await expect(q.locator('legend').filter({ hasText: 'Cats' })).toHaveCount(1);
  await expect(q.locator('[data-k="mxp-sum"]')).toContainText('All cats,');
  await q.locator('input[name="mxp-who"][value="dog"]').check();
  await expect(q.locator('[data-mxp-dog] option').first()).toHaveText('Choose a cat');
  await expect(q).not.toContainText(/\bdogs?\b/i);
});
