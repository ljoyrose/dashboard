// Photo turn refused (17 Dec 2026, save audit): a turn the save script refuses never stays on screen looking saved.
// The picture goes back to the turn in force and Save hides; the message says why. Invented rows only (Dog A).
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

async function open(page, guard, answer) {
  const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    sent.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
  });
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-a,t,Dog A,Male,2021-03-02,Stud,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEturnPhoto01,,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on', [
    'm1,t,subjects,sub-a,files,fil-1,main,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.main,Main photo,2026-01-01,Pretend,,,,', 'k2,t,photo.rotate.fil-1,90,2026-01-01,Pretend,,,,']));
  w.file('DRIVEturnPhoto01', 'DRIVEturnPhoto01.png', '', { mimeType: 'image/png' });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const card = page.locator('.dc[data-dog="sub-a"]'), img = card.locator('img.dogphoto');
  await expect(img).toHaveAttribute('data-rot', '90');
  await card.locator('[data-photo-open]').click();
  await card.locator('[data-turn="1"]').click();
  await expect(img).toHaveAttribute('data-rot', '180');
  return { sent, card, img, save: card.locator('[data-turn-save]') };
}

test('photo turn: a refused Save puts the picture back to the turn in force and says Not saved @regression @live', async ({ page, guard }) => {
  const { sent, card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  await test.step('live: a refused turn goes back to the saved turn, with Not saved next to the buttons', async () => {
    await save.click();
    await expect(card.locator('[data-photo-msg]')).toHaveText('Not saved: The value is not allowed.');
    await expect(img).toHaveAttribute('data-rot', '90');
    await expect(save).toBeHidden();
  });
  expect(sent).toHaveLength(1);
});

test('photo turn: already turned today puts the picture back and says Not turned @regression', async ({ page, guard }) => {
  const { card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'Please check the highlighted fields.', fields: { effective_from: 'This rule already has a version from 2026-11-16.' } });
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: already turned today. Try again tomorrow.');
  await expect(img).toHaveAttribute('data-rot', '90');
  await expect(save).toBeHidden();
});
