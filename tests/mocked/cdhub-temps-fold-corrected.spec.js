// Room temperatures: a reading replaced by a correction (corrects_id) no longer shows in its slot or in the problem
// lists, and two rows with the same time keep file order (the later row wins). Invented rows only.
const { test, expect } = require('../support/test');

test('Room temperatures drop a corrected reading from its slot and the swap list, and the later of two same-time rows wins @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof foldAreaReadings === 'function' && typeof LOAD !== 'undefined' && LOAD.state === 'ok');
  const got = await page.evaluate(() => {
    const row = (o) => Object.assign({ tenant_id: 't', reading_type: 'temperature', min_c: '', max_c: '', spot_c: '', room_empty: '', thermometer_id: '', corrects_id: '' }, o);
    ROUND = {};
    foldAreaReadings([
      // a swapped morning reading, corrected to the afternoon with sound values
      row({ id: 'rdg-zz-a1', area_id: 'area-zz', min_c: '25', max_c: '12', period_start: '2030-01-05 00:00', taken_at: '2030-01-05 15:00' }),
      row({ id: 'rdg-zz-a2', area_id: 'area-zz', min_c: '12', max_c: '25', period_start: '2030-01-05 12:00', taken_at: '2030-01-05 15:00', corrects_id: 'rdg-zz-a1' }),
      // two rows with the same time for one slot: the later row in the file wins
      row({ id: 'rdg-zz-b1', area_id: 'area-zy', min_c: '11', max_c: '14', period_start: '2030-01-05 00:00', taken_at: '2030-01-05 09:00' }),
      row({ id: 'rdg-zz-b2', area_id: 'area-zy', min_c: '12', max_c: '15', period_start: '2030-01-05 00:00', taken_at: '2030-01-05 09:00' }),
    ]);
    const a = ROUND[roundKey('2030-01-05', 'area-zz')] || {}, b = ROUND[roundKey('2030-01-05', 'area-zy')] || {};
    return { am: a.t_am ? a.t_am.id : '', pm: a.t_pm ? a.t_pm.id : '', swaps: CD.tempSwaps.map((x) => x.id), tie: b.t_am ? b.t_am.id : '' };
  });
  expect(got.am).toBe('');                 // the replaced morning reading is gone from its slot
  expect(got.pm).toBe('rdg-zz-a2');
  expect(got.swaps).not.toContain('rdg-zz-a1');
  expect(got.tie).toBe('rdg-zz-b2');
});

test('Room temperatures still fold when an old cached area-temp-line.js has no inForce @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof foldAreaReadings === 'function' && typeof LOAD !== 'undefined' && LOAD.state === 'ok');
  const got = await page.evaluate(() => {
    const keep = BLDAreaTempLine.inForce; delete BLDAreaTempLine.inForce;
    try {
      ROUND = {};
      foldAreaReadings([{ id: 'rdg-zz-c1', area_id: 'area-zx', reading_type: 'temperature', min_c: '11', max_c: '14', period_start: '2030-01-06 12:00', taken_at: '2030-01-06 15:00' }]);
      const a = ROUND[roundKey('2030-01-06', 'area-zx')] || {};
      return a.t_pm ? a.t_pm.id : '';
    } catch (e) { return 'threw: ' + e.message; } finally { BLDAreaTempLine.inForce = keep; }
  });
  expect(got).toBe('rdg-zz-c1');
});
