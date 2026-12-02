'use strict';
// The dog card's jobs model (BLDDogJobs, the owner approved the grouped card 2 Dec 2026). Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const DJ = require('../../cdhub/dog-jobs.js');

const TODAY = '2026-12-02';
const types = [
  { type_key: 'brush_bath_clip', label: 'Brush, bath, clip', group: 'Grooming' },
  { type_key: 'full_groom', label: 'Full groom', group: 'Grooming', includes: 'mini_groom|ear_strip' },
  { type_key: 'mini_groom', label: 'Mini groom', group: 'Grooming' },
  { type_key: 'ear_strip', label: 'Ear strip', group: 'Grooming' },
  { type_key: 'weight_condition', label: 'Weight and condition', asks_amount: 'TRUE', amount_unit: 'kg' },
  { type_key: 'medicine', label: 'Medicine given', group: 'Parasites and medicine', asks_item: 'true', asks_amount: 'true' },
  { type_key: 'season', label: 'In season' },
  { type_key: 'dog_note', label: 'Dog note' }];
const job = (k, label, status, every, extra) => Object.assign({ type_key: k, label, status, every_days: every, last_done: '', next_due: '', days_late: 0 }, extra || {});
const jobs = [
  job('brush_bath_clip', 'Brush, bath, clip', 'late', 42, { days_late: 12, next_due: '2026-11-20', last_done: '2026-10-09' }),
  job('ear_strip', 'Ear strip', 'today', 42, { next_due: TODAY }),
  job('full_groom', 'Full groom', 'ok', 84, { next_due: '2027-02-04' }),
  job('weight_condition', 'Weight and condition', 'never', 30),
  job('medicine', 'Medicine given', 'as_needed', null),
  job('season', 'In season', 'as_needed', null),
  job('dog_note', 'Dog note', 'as_needed', null)];
const summary = { lines: [{ key: 'roundpresence', label: 'Present', group: '', today: true, done: 29, of: 30, strip: [] }], asNeeded: [] };

test('groups by check_type.group; a job with none goes under Other jobs, last; a daily job with none under Daily checks @regression', () => {
  const m = DJ.model({ summary, jobs, types, today: TODAY });
  assert.deepEqual(m.daily.map((g) => g.name), ['Daily checks']);
  assert.deepEqual(m.repeat.map((g) => g.name), ['Grooming', 'Parasites and medicine', 'Other jobs']);
  const g = m.repeat[0];
  assert.deepEqual([g.late, g.due], [1, 1]);
  assert.deepEqual(g.rows.map((r) => r.label), ['Brush, bath, clip', 'Ear strip', 'Full groom']);   // late, due, then by next date
  assert.equal(g.rows[2].text, 'next 4 Feb 2027 · covers mini groom, ear strip');
  assert.equal(g.rows[0].text, 'Late by 12 days');
  const other = m.repeat[2];
  assert.deepEqual(other.rows.map((r) => [r.label, r.text, r.done]), [['Weight and condition', 'Never recorded', true]]);
});

test('an as-needed job: listed when it has a group or was done for this dog, never a dog note; medicine has no Done @regression', () => {
  const m = DJ.model({ summary, jobs, types, today: TODAY });
  const all = m.repeat.flatMap((g) => g.rows.map((r) => r.label));
  assert.ok(all.includes('Medicine given'));
  assert.ok(!all.includes('In season'));
  assert.ok(!all.includes('Dog note'));
  const med = m.flat.asNeeded.find((r) => r.label === 'Medicine given');
  assert.deepEqual([med.text, med.done], ['as needed · none recorded', false]);
  const m2 = DJ.model({ summary: Object.assign({}, summary, { asNeeded: [{ key: 'season', label: 'In season', group: '', last: '2026-08-04' }] }), jobs, types, today: TODAY });
  const s = m2.flat.asNeeded.find((r) => r.label === 'In season');
  assert.deepEqual([s.text, s.done, s.hasDays], ['as needed · last 4 Aug', true, true]);
});

test('one by one: needs doing late first, then due; up to date by next date @regression', () => {
  const m = DJ.model({ summary, jobs, types, today: TODAY });
  assert.deepEqual(m.flat.needs.map((r) => r.label), ['Brush, bath, clip', 'Weight and condition', 'Ear strip']);
  assert.deepEqual(m.flat.ok.map((r) => r.label), ['Full groom']);
  const html = DJ.html(m, { esc: String, dog: 'dog-a', today: TODAY, state: { view: 'one' } });
  assert.match(html, /data-dj-shown="one"/);
  assert.doesNotMatch(html, /dj-grp/);
  assert.match(html, /aria-label="Add kg: Weight and condition">Add kg</);
});

test('a hook can add its own HTML under one daily line; nothing, or a hook that throws, adds nothing @regression', () => {
  const m = DJ.model({ summary, jobs, types, today: TODAY });
  const extra = (dog, key) => (key === 'roundpresence' ? '<button type="button" data-x="' + dog + '">Check this dog</button>' : '');
  const h = DJ.html(m, { esc: String, dog: 'dog-a', today: TODAY, state: {}, extra });
  assert.match(h, /<div class="dj-extra" data-dj-extra="roundpresence"><button type="button" data-x="dog-a">Check this dog<\/button><\/div>/);
  assert.equal((h.match(/class="dj-extra"/g) || []).length, 1);
  const bad = DJ.html(m, { esc: String, dog: 'dog-a', today: TODAY, state: {}, extra: () => { throw new Error('x'); } });
  assert.doesNotMatch(bad, /dj-extra/);
  assert.match(bad, /data-dj-daily="roundpresence"/);
});
