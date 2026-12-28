// The owner 17 Dec 2026, on the CD Hub Round: "when you tell it take photo then its not saved in the phone gallery its
// literally not saved anywhere else - it says saved". A photo read for a reading was kept only if Keep photo was tapped,
// while the line said Saved. Now: a photo taken or chosen for a reading is always kept with it (photo outbox, file_add,
// link_add evidence); the photo has its own words, and "✓ Photo saved" only once link_add has answered; selecting it opens
// the photo beside its reading, with Remove photo (Undo) and Save copy to device.
// Invented rooms; drawn thermometer screens, never real photos; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

function bmp(g, W, H) {
  const row = Math.ceil(W * 3 / 4) * 4, buf = Buffer.alloc(54 + row * H);
  buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g[(H - 1 - y) * W + x], o = 54 + y * row + x * 3; buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; }
  return buf;
}
async function thermoPicture() {
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = common({ max: '13.2', min: '11.3', now: '12.4', seed: 5 });
  return bmp(s.g, s.W, s.H);
}

/* hold: link_add answers only when the test lets it go, so the words before the answer can be checked */
async function open(page, guard, opts = {}) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'link_add' && opts.hold) { await gate; if (opts.failHeld && sent.filter((x) => x.action === 'link_add').length === 1) { await route.abort('failed'); return; } }
    if (b.action === 'link_add' && opts.failLink && sent.filter((x) => x.action === 'link_add').length <= opts.failLink) { await route.abort('failed'); return; }
    if (b.action === 'link_add' && opts.dupUndo && sent.filter((x) => x.action === 'link_add').length > 1) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'That link is already there.' }) });
      return;
    }
    if (b.action === 'file_add' && opts.holdFile && !sent.some((x, i) => x.action === 'file_add' && i < sent.length - 1)) await gate;
    const id = b.action === 'file_add' ? 'fil-' + sent.filter((x) => x.action === 'file_add').length : b.action === 'link_add' ? 'lnk-' + sent.length : b.action === 'link_end' ? 'lnk-1' : 'ar-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; }, [RULE]);
  await page.evaluate(() => go('round', false));
  await unfold(page.locator('.tmin[data-slot="am"]').first());
  await expect(page.locator('.tmin[data-slot="am"]').first()).toBeVisible();
  return { sent, release };
}
async function readAndSave(page) {
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2.');
  await box.getByRole('button', { name: 'Save' }).click();
  return area;
}

test('@regression a photo read for a reading is kept and linked with no Keep tap @live', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await expect(ctl).toContainText('\u2713 Photo saved');
  await expect(page.getByRole('button', { name: 'Keep photo' })).toHaveCount(0);
  expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  expect(sent[1].fields.data_base64.length).toBeGreaterThan(1000);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
});

test('@regression the photo status never says saved before link_add has answered', async ({ page, guard }) => {
  const { sent, release } = await open(page, guard, { hold: true });
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  await expect(ctl).toContainText('Photo saving\u2026');
  await expect(ctl).not.toContainText(/saved/);
  await expect(page.locator(`.tmsg[data-area="${area}"][data-slot="am"] [data-saved="good"]`)).toBeVisible();
  release();
  await expect(ctl).toContainText('\u2713 Photo saved');
});

test('@regression Photo saved opens the photo beside its reading, with Open in Drive and Save copy to device', async ({ page, guard }) => {
  await open(page, guard);
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await ctl.getByRole('button', { name: /Photo saved/ }).click();
  const ov = page.getByRole('dialog', { name: 'Photo kept with the reading' });
  await expect(ov.locator('[data-pe-what]')).toContainText(' · AM · ');   // AM / PM, the same words as Today and the round
  await expect(ov.locator('[data-pe-what]')).not.toContainText(/Morning|Afternoon|Evening/);
  await expect(ov.locator('[data-pe-what]')).toContainText('11.3–13.2 °C');
  await expect(ov.locator('img[data-pe-img]')).toBeVisible();
  await expect(ov.getByRole('button', { name: 'Save copy to device' })).toBeVisible();
  await ov.getByRole('button', { name: 'Close' }).click();
  await expect(ov).toHaveCount(0);
});

// Bugbot on #1501: a read photo was held in memory until the reading's save was confirmed, so a save kept on the device
// (no signal) or a reload lost it. It goes into the photo outbox the moment it is read.
test('@regression a read photo is in the photo outbox before Save, so a save kept on the device cannot lose it', async ({ page, guard }) => {
  await open(page, guard);
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2.');
  expect(await page.evaluate((a) => PQ.filter((j) => j.area === a && j.slot === 'am' && !j.fromId).length, area)).toBe(1);
  await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('Photo waiting to send (kept on this device)');
});

// A link may end the day before it starts (never in force), so a photo removed on the day it was kept
// shows on no day; Undo adds it again, and a DUPLICATE answer is a failure, never a success.
test('@regression Remove photo ends the link the day before it was kept, and Undo puts it back; a DUPLICATE Undo is not put back', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await ctl.getByRole('button', { name: /Photo saved/ }).click();
  const ov = page.getByRole('dialog', { name: 'Photo kept with the reading' });
  await ov.getByRole('button', { name: 'Remove photo' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('Photo removed from the reading.');
  expect(sent.find((b) => b.action === 'link_end').fields).toMatchObject({ to_date: '2026-11-10', reason: 'Photo removed from the reading' });
  await expect(ctl.locator('.rphoto')).toHaveAccessibleName('Add photo');
  await ov.getByRole('button', { name: 'Undo' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('\u2713 Photo put back.');
  expect(sent.filter((b) => b.action === 'link_add').pop().fields).toMatchObject({ from_id: 'ar-1', role: 'evidence', to_id: 'fil-1', from_date: '2026-11-11' });
  await expect(ctl).toContainText('\u2713 Photo saved');
});

test('@regression an Undo answered DUPLICATE says Not put back, never saved', async ({ page, guard }) => {
  await open(page, guard, { dupUndo: true });
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await ctl.getByRole('button', { name: /Photo saved/ }).click();
  const ov = page.getByRole('dialog', { name: 'Photo kept with the reading' });
  await ov.getByRole('button', { name: 'Remove photo' }).click();
  await ov.getByRole('button', { name: 'Undo' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('Not put back: That link is already there.');
  await expect(ctl.locator('.rphoto')).toHaveAccessibleName('Add photo');
});

// Bugbot on #1501: a second picture chosen before the reading saved joined the reading too (two evidence photos for one
// reading), and a reading saved while the picture was still being read left an Add photo offer for a second one.
test('@regression a second picture before the reading is saved replaces the one waiting: one photo, one link', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2.');
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo2.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect.poll(() => page.evaluate((a) => PQ.filter((j) => j.area === a && j.slot === 'am').length, area)).toBe(1);
  const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
  await min.fill('11.3'); await min.blur(); await max.fill('13.2'); await max.blur();   // the reading saved by typing
  await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(1);
});

test('@regression a reading saved while its picture is still being read leaves no second Add photo offer', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  let free; const slow = new Promise((r) => { free = r; });
  await page.route(/staff\/modules\/temperature\/reader\.js/, async (route) => { await slow; await route.continue(); });
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
  await min.fill('11.3'); await min.blur(); await max.fill('13.2'); await max.blur();
  await expect(page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`)).toContainText('Add photo');   // the save's offer
  free();
  await expect(page.locator(`[data-round-photo^="${area}|am"]`)).toHaveCount(0);   // the read picture is the photo: the offer goes
  await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(1);
});

// Bugbot on #1501: the read that finished last won, so a slower earlier picture could replace the newer retake.
test('@regression a slower earlier picture never replaces the newer one chosen after it', async ({ page, guard }) => {
  await open(page, guard);
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2.');
  await page.evaluate(() => {   // the first of the next two pictures takes 1.5 s to open
    const E = window.BLDTempEvidence, orig = E.readFile; window.__ph = {};
    E.readFile = function (f, R, cb) { orig.call(E, f, R, function (res) { window.__ph[f.name] = res.photo; setTimeout(function () { cb(res); }, f.name === 'slow.bmp' ? 1500 : 0); }); };
  });
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'slow.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'fast.bmp', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await page.waitForTimeout(2500);
  const r = await page.evaluate((a) => { const js = PQ.filter((j) => j.area === a && j.slot === 'am'); return { n: js.length, fast: js[0] && js[0].file.data_base64 === window.__ph['fast.bmp'] }; }, area);
  expect(r).toEqual({ n: 1, fast: true });
});

// Bugbot on #1501: a retake chosen after the reading had saved, while the first picture was still waiting to send, was
// queued beside it, so one reading got two evidence photos.
test('@regression a retake after the reading saved, before the first picture is sent, replaces it: one photo, one link', async ({ page, guard }) => {
  const { sent, release } = await open(page, guard, { holdFile: true });
  const area = await readAndSave(page);
  await expect.poll(() => sent.filter((b) => b.action === 'file_add').length).toBe(1);   // the first picture is still sending
  await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);   // not awaited: the outbox is busy sending the first
  await expect.poll(() => page.evaluate((a) => PQ.filter((j) => j.area === a && j.slot === 'am').length, area)).toBe(1);
  release();
  await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(1);
});

// Bugbot on #1502: a retake after the first picture was uploaded, but before it was linked, was linked beside it.
test('@regression a retake after the first picture is uploaded but not yet linked replaces it: one link', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);   // the first link_add finds no signal
  const { sent } = await open(page, guard, { failLink: 1 });
  const area = await readAndSave(page);
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await expect(ctl).toContainText('Photo waiting to send');   // uploaded, the link not sent yet
  await expect.poll(() => page.evaluate((a) => PQ.filter((j) => j.area === a && j.fileId).length, area)).toBe(1);
  await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);
  await expect(ctl).toContainText('\u2713 Photo saved');
  const links = sent.filter((b) => b.action === 'link_add');
  expect(links[0].fields.to_id).toBe('fil-1');   // the first try, which found no signal
  expect(links.slice(1).map((b) => b.fields.to_id)).toEqual(['fil-2']);   // only the retake is linked
  expect(await page.evaluate((a) => PQ.filter((j) => j.area === a).length, area)).toBe(0);
});

// Bugbot on #1502 (High): a retake while the first picture's link was already on its way took the first out of the
// outbox list; when that link landed, splice(-1) removed the LAST job (the retake) instead. Nothing is dropped now:
// a picture still sending is set aside, never lost, and the retake is linked.
test('@regression a retake while the first link is on its way never drops the retake', async ({ page, guard }) => {
  const { sent, release } = await open(page, guard, { hold: true });
  const area = await readAndSave(page);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);   // the first link is on its way
  await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);
  release();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.to_id)).toEqual(['fil-1', 'fil-2']);
  await expect.poll(() => page.evaluate((a) => PQ.filter((j) => j.area === a).length, area)).toBe(0);   // both done, none left behind
});

// Bugbot on #1502: a picture set aside while its link was on its way was marked aside as 1, not a time, so if that link
// then failed the outbox never listed it and Undo could not bring it back.
test('@regression a picture set aside while its link failed is listed in the outbox and can be put back', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);
  const { sent, release } = await open(page, guard, { hold: true, failHeld: true });
  const area = await readAndSave(page);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);
  release();
  await expect.poll(() => page.evaluate(() => hubAsideShown(1).length)).toBe(1);   // listed as kept aside, with its time
});

// Bugbot on #1502: if the outbox was closed while that link was on its way, and the link then failed, the set-aside
// picture's time was no newer than the close, so it stayed hidden.
test('@regression a set-aside picture whose link fails after the outbox was closed is listed again', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);
  const { sent, release } = await open(page, guard, { hold: true, failHeld: true });
  const area = await readAndSave(page);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);
  await page.waitForTimeout(20);
  await page.evaluate(() => hubAsideClose());   // closed while the link is still on its way
  release();
  await expect.poll(() => page.evaluate(() => hubAsideShown(1).length)).toBe(1);   // the photo outbox's own list
});
