// CD Hub dog card Documents (the owner 17 Nov 2026): files linked from the dog show under More, labelled by BLD-doc_type rows,
// newest first, each opening in Drive. Photos stay in the gallery. Invented rows only. Dates as "2 Mar 2026".
const { test, expect, HUBS } = require('../fixtures/job34/load');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const ID = (n) => '1FAKEDOCFILEIDFORTESTS0000000000' + n;
const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,size_band', ['sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire,']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const FILES = csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
  `fil-1,t,upload,${ID('a')},,application/pdf,pedigree.pdf,1,2024-05-01,,Pretend,staff-a,2026-11-17`,
  `fil-2,t,upload,${ID('b')},,application/pdf,hips.pdf,1,2026-02-10,,Pretend,staff-a,2026-11-17`,
  `fil-3,t,photo,${ID('c')},,image/jpeg,dog.jpg,1,,,Pretend,staff-a,2026-11-17`,
]);
const LINKS = csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on', [
  'lnk-1,t,subjects,sub-x1,pedigree,files,fil-1,2026-01-01,,Pretend,staff-a,2026-11-17',
  'lnk-2,t,subjects,sub-x1,ofa-hips,files,fil-2,2026-01-01,,Pretend,staff-a,2026-11-17',
  'lnk-3,t,subjects,sub-x1,gallery,files,fil-3,2026-01-01,,Pretend,staff-a,2026-11-17',
]);
const RULE_ON = csv('id,tenant_id,rule_key,value,effective_from,effective_to', ['brl-1,t,link_kind.document,Document,2026-01-01,']);
const DOCTYPE = csv('id,tenant_id,code,label,owner_kind', ['dt-1,t,pedigree,Pedigree,subject', 'dt-2,t,ofa-hips,OFA Hips certificate,subject']);

function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

test.describe('CD Hub dog card documents', () => {
  test('documents list under More, newest first, labelled and opening in Drive; photos are not listed', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT);
    put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-files.csv', FILES);
    put(w, 'BLD-links.csv', LINKS);
    put(w, 'BLD-doc_type.csv', DOCTYPE);
    await HUBS.cdhub.open(page, guard);

    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await expect(card).toHaveCount(1);
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await expect(docs.locator('summary')).toHaveText('2 documents');
    await docs.locator('summary').click();
    await expect(docs.locator('[data-k="doc"]')).toHaveText(['10 Feb 2026OFA Hips certificate', '1 May 2024Pedigree']);
    await expect(docs.locator('a[data-doc="pedigree"]')).toHaveAttribute('href', `https://drive.google.com/file/d/${ID('a')}/view`);
    await expect(docs.locator('a[data-doc="gallery"]')).toHaveCount(0);
  });

  // the owner 29 Nov 2026: "take image as well as upload ... for all items needing verification": a pedigree or a health
  // certificate could only be read here, never added.
  test('a document can be added on the dog card: choose the type, then Take photo or Choose photo or PDF; it joins the dog with the type as its role @regression @live', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-files.csv', FILES); put(w, 'BLD-links.csv', LINKS); put(w, 'BLD-doc_type.csv', DOCTYPE);
    put(w, 'BLD-breeding_rule.csv', RULE_ON);
    await HUBS.cdhub.open(page, guard);
    const SINK = 'https://script.google.com/macros/s/PRETEND-SINK/exec';
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const sent = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.action === 'file_add' ? 'fil-new' : 'lnk-new' } }) });
    });
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await docs.locator('summary').click();
    const pick = docs.locator('select[data-doc-type]');
    await expect(pick.locator('option')).toHaveText(['Choose the type', 'Pedigree', 'OFA Hips certificate']);
    await pick.selectOption('ofa-hips');
    const offer = docs.locator('[data-doc-add-host] [data-ev-photo]');
    await expect(offer).toContainText('Add OFA Hips certificate');
    await expect(offer.getByRole('button', { name: 'Take photo' })).toBeVisible();
    await expect(offer.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
    expect(await offer.locator('input[type=file]').getAttribute('accept')).toContain('application/pdf');
    await offer.locator('input[type=file]').setInputFiles({ name: 'hips-2026.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await expect(offer).toContainText('Kept with the dog');
    expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add']);
    expect(sent[0].fields).toMatchObject({ kind: 'upload', mime: 'application/pdf', name: 'ofa-hips.pdf' });
    // one role for every document; the type sits in the link's source, so the list can read it back
    expect(sent[1].fields).toMatchObject({ from_table: 'subjects', from_id: 'sub-x1', role: 'document', source: 'doc_type:ofa-hips', to_table: 'files', to_id: 'fil-new' });
  });

  // the owner 29 Nov 2026: who may add and which files come from Settings rows, never fixed in code; any number of
  // documents per type; an iPhone HEIC must save even where the browser cannot draw it.
  test('adding documents follows the Settings rows: file types and size, who may add; a HEIC is kept as it is; two of the same type both save @regression', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-files.csv', FILES); put(w, 'BLD-links.csv', LINKS); put(w, 'BLD-doc_type.csv', DOCTYPE);
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,effective_to', [
      'brl-1,t,link_kind.document,Document,2026-01-01,', 'brl-2,t,link_kind.document.who_may,OWNER,2026-01-01,',
      'brl-3,t,file.types,image/jpeg|image/heic,2026-01-01,', 'brl-4,t,file.max_bytes,10485760,2026-01-01,']));
    await HUBS.cdhub.open(page, guard);
    const SINK = 'https://script.google.com/macros/s/PRETEND-SINK/exec';
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const sent = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.action === 'file_add' ? 'fil-' + sent.length : 'lnk-' + sent.length } }) });
    });
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await docs.locator('summary').click();
    const pick = docs.locator('select[data-doc-type]');
    await pick.selectOption('pedigree');
    let offer = docs.locator('[data-doc-add-host] [data-ev-photo]');
    const accept = await offer.locator('input[type=file]').getAttribute('accept');
    expect(accept).toContain('image/heic'); expect(accept).not.toContain('application/pdf');   // from file.types
    await offer.locator('input[type=file]').setInputFiles({ name: 'pedigree.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await expect(offer).toContainText('not allowed (Settings: file types)');
    expect(sent).toHaveLength(0);
    // an iPhone photo this browser cannot draw: kept as it is, as HEIC
    await offer.locator('input[type=file]').setInputFiles({ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('not-really-heic-pretend-bytes') });
    await expect(offer).toContainText('Kept with the dog');
    expect(sent[0].fields).toMatchObject({ kind: 'photo', mime: 'image/heic', name: 'pedigree.heic' });
    // a second document of the same type is a new file and a new link
    await pick.selectOption('');
    await pick.selectOption('pedigree');
    offer = docs.locator('[data-doc-add-host] [data-ev-photo]');
    await offer.locator('input[type=file]').setInputFiles({ name: 'IMG_0002.HEIC', mimeType: 'image/heic', buffer: Buffer.from('second-pretend-heic') });
    await expect(offer).toContainText('Kept with the dog');
    expect(sent.filter((b) => b.action === 'link_add').map((b) => [b.fields.role, b.fields.source])).toEqual([['document', 'doc_type:pedigree'], ['document', 'doc_type:pedigree']]);
  });

  // the owner 29 Nov 2026 (06:24): Word and Excel files are allowed in file.types; Choose file takes them as they are
  test('a Word document allowed in Settings is chosen and kept as it is; the camera stays photos only', async ({ page, guard }) => {
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-files.csv', FILES); put(w, 'BLD-links.csv', LINKS); put(w, 'BLD-doc_type.csv', DOCTYPE);
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,effective_to', [
      'brl-1,t,link_kind.document,Document,2026-01-01,', `brl-3,t,file.types,image/jpeg|application/pdf|${DOCX},2026-01-01,`, 'brl-4,t,file.max_bytes,10485760,2026-01-01,']));
    await HUBS.cdhub.open(page, guard);
    const SINK = 'https://script.google.com/macros/s/PRETEND-SINK/exec';
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const sent = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.action === 'file_add' ? 'fil-w' : 'lnk-w' } }) });
    });
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await docs.locator('summary').click();
    await docs.locator('select[data-doc-type]').selectOption('pedigree');
    const offer = docs.locator('[data-doc-add-host] [data-ev-photo]');
    await expect(offer.getByRole('button', { name: 'Choose photo or file' })).toBeVisible();
    await expect(offer.getByRole('button', { name: 'Take photo' })).toBeVisible();   // the live camera: a photo only
    const accept = await offer.locator('input[type=file]').getAttribute('accept');
    expect(accept).toContain(DOCX); expect(accept).toContain('.docx');
    await offer.locator('input[type=file]').setInputFiles({ name: 'pedigree.docx', mimeType: DOCX, buffer: Buffer.from('PK pretend docx bytes') });
    await expect(offer).toContainText('Kept with the dog');
    expect(sent[0].fields).toMatchObject({ kind: 'upload', mime: DOCX, name: 'pedigree.docx' });
    expect(sent[0].fields.data_base64).toBe(Buffer.from('PK pretend docx bytes').toString('base64'));
  });

  test('when Settings say only staff may add documents, the owner page says so and offers no picker', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-doc_type.csv', DOCTYPE);
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,effective_to', ['brl-1,t,link_kind.document,Document,2026-01-01,', 'brl-2,t,link_kind.document.who_may,STAFF,2026-01-01,']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await docs.locator('summary').click();
    await expect(docs.locator('[data-doc-add-off]')).toContainText('not allowed for you');
    await expect(docs.locator('select[data-doc-type]')).toHaveCount(0);
  });

  test('a document added with the one role lists under its type; with no link_kind.document row the card says adding is not switched on', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-files.csv', FILES); put(w, 'BLD-doc_type.csv', DOCTYPE);
    put(w, 'BLD-links.csv', LINKS + 'lnk-9,t,subjects,sub-x1,document,files,fil-1,2026-01-01,,doc_type:ofa-hips,staff-a,2026-11-29\r\n');
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await card.locator('[data-k="more"] > summary').click();
    const docs = card.locator('[data-k="docs"]');
    await docs.locator('summary').click();
    await expect(docs.locator('a[data-doc="ofa-hips"]')).toHaveCount(2);      // the old per-type link and the new one-role link
    await expect(docs.locator('[data-doc-add-off]')).toContainText('not switched on yet');
    await expect(docs.locator('select[data-doc-type]')).toHaveCount(0);
  });
});
