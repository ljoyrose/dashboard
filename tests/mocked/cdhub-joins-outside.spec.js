// Joins and dates: outside parents, Drive document ids, role words, month/year use-by. Invented rows only.
const { test, expect } = require('../support/test');

async function signIn(page) {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
}

test('outside parents, Drive document ids and role words resolve; a missing dog is still reported', async ({ page }) => {
  await signIn(page);
  const r = await page.evaluate(() => {
    const keep = Object.assign({}, T);
    Object.keys(T).forEach((k) => delete T[k]);
    T['BLD-subject.csv'] = [{ id: 'sub-a', name: 'Dog A', sire_id: 'sub-out-sire', dam_id: 'sub-out-dam' }];
    T['BLD-files.csv'] = [{ id: 'fil-1', drive_file_id: 'driveFileIdKnown0000000000001' }];
    T['BLD-person.csv'] = [{ id: 'per-1' }];
    T['BLD-fit_to_breed.csv'] = [
      { id: 'ftb-1', subject_id: 'sub-a', document_id: 'AbCdEfGhIjKlMnOpQrStUvWxYz012' },
      { id: 'ftb-2', subject_id: 'sub-a', document_id: 'driveFileIdKnown0000000000001' },
      { id: 'ftb-3', subject_id: 'sub-a', document_id: 'fil-1' },
      { id: 'ftb-4', subject_id: 'sub-a', document_id: 'doc-x' }];
    T['BLD-audit_log.csv'] = [{ id: 'aud-1', person_id: 'owner' }, { id: 'aud-2', person_id: 'per-1' }, { id: 'aud-3', person_id: 'per-gone' }];
    T['BLD-vaccination.csv'] = [{ id: 'vac-1', subject_id: 'sub-nowhere' }];
    const rc = refAudit();
    Object.keys(T).forEach((k) => delete T[k]); Object.assign(T, keep);
    return rc;
  });
  const bad = r.bad.join(' ');
  expect(r.outside).toBe(2);
  expect(bad).not.toContain('sub-out');
  expect(bad).not.toContain('AbCdEf');
  expect(bad).not.toContain('owner');
  expect(bad).toContain('doc-x');
  expect(bad).toContain('per-gone');
  expect(bad).toContain('sub-nowhere');
  expect(r.n).toBe(3);
});

test('a document_id column with no files table counts only values that are not Drive ids', async ({ page }) => {
  await signIn(page);
  const r = await page.evaluate(() => {
    const keep = Object.assign({}, T);
    Object.keys(T).forEach((k) => delete T[k]);
    T['BLD-subject.csv'] = [{ id: 'sub-a' }];
    T['BLD-fit_to_breed.csv'] = [{ id: 'ftb-1', subject_id: 'sub-a', document_id: 'AbCdEfGhIjKlMnOpQrStUvWxYz012' }];
    const only = refAudit();
    T['BLD-fit_to_breed.csv'].push({ id: 'ftb-2', subject_id: 'sub-a', document_id: 'doc-x' });
    const mixed = refAudit();
    Object.keys(T).forEach((k) => delete T[k]); Object.assign(T, keep);
    return { only, mixed };
  });
  expect(r.only.bad).toEqual([]);
  expect(r.mixed.n).toBe(1);
});

test('a batch use-by as MM/YYYY or MM/YY passes the date check and reads as month and year', async ({ page }) => {
  await signIn(page);
  const r = await page.evaluate(() => {
    const keep = Object.assign({}, T);
    Object.keys(T).forEach((k) => delete T[k]);
    T['BLD-dispense.csv'] = [{ id: 'dsp-1', given_on: '2026-03-02', batch_use_by: '08/2026' }, { id: 'dsp-2', given_on: '2026-03-02', batch_use_by: '7/24' }];
    const ok = dateAudit();
    T['BLD-dispense.csv'].push({ id: 'dsp-3', given_on: '02/03/2026', batch_use_by: '13/2026' });
    const bad = dateAudit();
    Object.keys(T).forEach((k) => delete T[k]); Object.assign(T, keep);
    return { ok: ok.bad, bad: bad.bad, a: useByMonth('08/2026'), b: useByMonth('7/24'), c: useByMonth('2026-08'), d: useByMonth('2026-08-01'), w: useByWords('08/2026') };
  });
  expect(r.ok).toEqual([]);
  expect(r.bad.join(' ')).toContain('dispense.given_on');
  expect(r.bad.join(' ')).toContain('dispense.batch_use_by');
  expect([r.a, r.b, r.c, r.d]).toEqual(['2026-08', '2024-07', '2026-08', '']);
  expect(r.w).toMatch(/^Aug 2026$/);
});
