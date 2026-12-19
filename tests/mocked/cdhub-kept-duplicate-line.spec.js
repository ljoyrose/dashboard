// A kept entry answered "already in the records" (DUPLICATE: another entry with the same content is saved) is dropped from
// the outbox. Its line said "Not sent yet" and kept saying it. The owner's rule: a status matches what the save script
// said, so the line shows what a direct save answered DUPLICATE shows, the 22 Nov owner wording "Saved (already in the
// records)": the content is in the records. Never "Not sent yet" (19 Dec 2026).
// Invented entry; the outbox answer is fed straight in.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('a kept entry answered already in the records says so on its line, not Not sent yet @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const text = await page.evaluate(() => {
    hubPut(HUB_BOX, [{ id: 'rq-dup-1', at: new Date().toISOString(), body: { table: 'presence', action: 'add', fields: { subject_id: 'sub-test-dog-1' } } }]);
    const line = document.createElement('span');
    line.setAttribute('data-rid', 'rq-dup-1'); line.textContent = 'Not sent yet';
    document.body.appendChild(line);
    hubSettle0('rq-dup-1', { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved (pr-9).' });
    return { line: line.textContent, rid: line.hasAttribute('data-rid'), box: hubList(HUB_BOX).length };
  });
  expect(text.line).toBe('Saved (already in the records)');   // as a direct save shows it (22 Nov 2026 owner wording)
  expect(text.rid).toBe(false);
  expect(text.box).toBe(0);
});
