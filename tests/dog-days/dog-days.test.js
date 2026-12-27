'use strict';
// One dog's daily records on its card (1 Dec 2026): one line per job, counted once from the loaded rows. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../../cdhub/job-calendar.js');

const TODAY = '2026-12-01';
const types = [{ id: 'ct-p', type_key: 'round.presence', label: 'Present', effective_from: '2020-01-01' },
  { id: 'ct-h', type_key: 'health_check_all', label: 'Health check', effective_from: '2020-01-01', every_days: '1' }];   // Present: blank, as live
function day(iso, n) { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
function sixYears(skip) {
  const logs = [];
  for (let i = 0; i < 365 * 6; i++) {
    const d = day(TODAY, -i);
    const covered = skip && skip[d] ? 'dog-b' : 'dog-a|dog-b';
    logs.push({ id: 'p' + i, check_type_id: 'ct-p', outcome: 'recorded', covered_ids: covered, happened_at: d + 'T08:00:00Z', taken_by: 'Staff A' });
    logs.push({ id: 'h' + i, check_type_id: 'ct-h', outcome: 'ok', covered_ids: 'dog-a|dog-b', happened_at: d + 'T09:00:00Z', taken_by: 'Staff B' });
  }
  return logs;
}
const v = (logs) => ({ types, logs, today: TODAY, esc: (s) => String(s), dmy: (s) => s });

test('six years of daily rows give one line per job, with today, the last 30 days and the last miss @regression', () => {
  const missed = day(TODAY, -12);
  const s = J.dogSummary(v(sixYears({ [missed]: 1 })), 'dog-a');
  assert.equal(s.lines.length, 2);
  const p = s.lines.find((l) => l.key === 'roundpresence');
  assert.deepEqual([p.label, p.today, p.done, p.of, p.lastMissed], ['Present', true, 29, 30, missed]);
  const h = s.lines.find((l) => l.label === 'Health check');
  assert.deepEqual([h.today, h.done, h.of, h.lastMissed], [true, 30, 30, '']);
});

test('not here and concern become notes, newest first, five at most', () => {
  const logs = sixYears().slice(0, 40);
  for (let i = 0; i < 7; i++) logs.push({ id: 'x' + i, check_type_id: 'ct-p', outcome: 'recorded', covered_ids: 'dog-b', exceptions: 'dog-a:not_here', happened_at: day(TODAY, -(30 + i)) + 'T08:00:00Z' });
  const s = J.dogSummary(v(logs), 'dog-a');
  assert.equal(s.notes.length, 5);
  assert.equal(s.moreNotes, true);
  assert.equal(s.notes[0].word, 'not here');
  assert.equal(s.notes[0].iso, day(TODAY, -30));
});

test('the calendar shows the month asked for, a day with a record opens who and when', () => {
  const html = J.dogCalHtml(v(sixYears()), 'dog-a', 'roundpresence', '2026-11', '2026-11-05');
  assert.match(html, /data-dday-ym="2026-11"/);
  assert.match(html, /data-dday-day="2026-11-05"/);
  assert.match(html, /data-dday-detail="2026-11-05"[\s\S]*Staff A · 8:00 AM/);
  assert.match(html, /<option selected>2026<\/option>/);
});

test('counting six years for two dogs is done once, not per card', () => {
  const vv = v(sixYears());
  const t0 = Date.now();
  J.dogSummary(vv, 'dog-a');
  const first = Date.now() - t0;
  const t1 = Date.now();
  for (let i = 0; i < 50; i++) J.dogSummary(vv, 'dog-b');
  assert.ok(Date.now() - t1 < Math.max(200, first * 10), 'later cards reuse the count');
});

test('a job done every 2 days or more is not a daily line on the card (it showed as missed most days) @regression', () => {
  const t2 = types.concat([{ id: 'ct-chip', type_key: 'microchip_check', label: 'Microchip checked', effective_from: '2020-01-01', every_days: '365' },
    { id: 'ct-g', type_key: 'bedding', label: 'Bedding', effective_from: '2020-01-01', every_days: '' }]);
  const logs = sixYears().slice(0, 60);
  logs.push({ id: 'c1', check_type_id: 'ct-chip', subject_id: 'dog-a', outcome: 'ok', happened_at: day(TODAY, -100) + 'T09:00:00Z' });
  logs.push({ id: 'g1', check_type_id: 'ct-g', subject_id: 'dog-a', outcome: 'ok', happened_at: day(TODAY, -2) + 'T09:00:00Z' });
  const s = J.dogSummary({ types: t2, logs, today: TODAY, esc: (x) => String(x), dmy: (x) => x }, 'dog-a');
  assert.deepEqual(s.lines.map((l) => l.label).sort(), ['Health check', 'Present']);   // a blank every_days is as needed (2 Dec 2026)
  assert.deepEqual(s.asNeeded.map((l) => [l.label, l.last]), [['Bedding', day(TODAY, -2)]]);
});

// 2 Dec 2026: a health check that found a concern was still done; a dog marked not here was off site, not missed; a dog
// note (dog_note, outcome recorded, no every_days) is a note, not a daily job.
test('a concern day counts as done, a not here day is not a miss, a real miss still shows @regression', () => {
  const missed = day(TODAY, -12), concern = day(TODAY, -3), away = day(TODAY, -5);
  const logs = sixYears({ [missed]: 1 }).map((l) => {
    if (l.check_type_id === 'ct-h' && l.happened_at.slice(0, 10) === concern) return Object.assign({}, l, { exceptions: 'dog-a:concern:sore paw' });
    if (l.check_type_id === 'ct-p' && l.happened_at.slice(0, 10) === away) return Object.assign({}, l, { covered_ids: 'dog-b', exceptions: 'dog-a:not_here:at the vet' });
    return l;
  });
  const s = J.dogSummary(v(logs), 'dog-a');
  const h = s.lines.find((l) => l.label === 'Health check');
  assert.deepEqual([h.done, h.of, h.lastMissed], [30, 30, '']);
  const p = s.lines.find((l) => l.label === 'Present');
  assert.deepEqual([p.done, p.of, p.away, p.lastMissed], [28, 29, 1, missed]);
  assert.deepEqual(s.notes.map((n) => n.word).sort(), ['concern', 'not here']);
  const hc = J.dogCalHtml(v(logs), 'dog-a', 'healthcheckall', concern.slice(0, 7), '');
  assert.match(hc, new RegExp('class="jd done concern[^"]*" data-dday-day="' + concern + '"'));
  const pc = J.dogCalHtml(v(logs), 'dog-a', 'roundpresence', away.slice(0, 7), '');
  assert.match(pc, new RegExp('class="jd away[^"]*" data-dday-day="' + away + '"'));
});

test('a dog note is not a daily job line @regression', () => {
  const tt = types.concat([{ id: 'ct-n', type_key: 'dog_note', label: 'Dog note', effective_from: '2020-01-01', every_days: '' }]);
  const logs = sixYears().slice(0, 60).concat([{ id: 'n1', check_type_id: 'ct-n', subject_id: 'dog-a', outcome: 'recorded', note: 'ate well', how_recorded: 'typed', happened_at: day(TODAY, -2) + 'T10:00:00Z' }]);
  const s = J.dogSummary({ types: tt, logs, today: TODAY, esc: String, dmy: (x) => x }, 'dog-a');
  assert.deepEqual(s.lines.map((l) => l.label).sort(), ['Health check', 'Present']);
});

// 2 Dec 2026: a blank every_days is an as needed job (flea and worm treatment, full shave, medicine). One record showed a
// daily line "Flea, worm and tapeworm treatment today not yet · 1/1 last 30 days". Present (round.presence) has a blank
// every_days too and is daily: the round writes it.
test('an as needed job (blank every_days) is listed apart with its last date, not as a daily line; Present and an every 1 job are unchanged @regression', () => {
  const tt = types.concat([
    { id: 'ct-par', type_key: 'parasites', label: 'Flea, worm and tapeworm treatment', effective_from: '2020-01-01', every_days: '' },
    { id: 'ct-sh', type_key: 'full_shave', label: 'Full shave', effective_from: '2020-01-01', every_days: '' }]);
  const logs = sixYears().slice(0, 60).concat([
    { id: 'pa1', check_type_id: 'ct-par', subject_id: 'dog-a', outcome: 'ok', happened_at: day(TODAY, -3) + 'T10:00:00Z' },
    { id: 'sh1', check_type_id: 'ct-sh', subject_id: 'dog-a', outcome: 'concern', note: 'matted coat', happened_at: day(TODAY, -4) + 'T10:00:00Z' }]);
  const s = J.dogSummary({ types: tt, logs, today: TODAY, esc: String, dmy: (x) => x }, 'dog-a');
  assert.deepEqual(s.lines.map((l) => l.label).sort(), ['Health check', 'Present']);
  assert.deepEqual(s.lines.map((l) => l.key).sort(), ['healthcheckall', 'roundpresence']);
  assert.deepEqual(s.asNeeded, [{ key: 'parasites', label: 'Flea, worm and tapeworm treatment', group: '', last: day(TODAY, -3) },
    { key: 'fullshave', label: 'Full shave', group: '', last: day(TODAY, -4) }]);
  const p = s.lines.find((l) => l.key === 'roundpresence'), h = s.lines.find((l) => l.key === 'healthcheckall');
  assert.deepEqual([p.today, p.done, p.of, h.today, h.done, h.of], [true, 30, 30, true, 30, 30]);
  assert.deepEqual(s.notes.map((n) => [n.key, n.word, n.text]), [['fullshave', 'concern', 'matted coat']]);   // still under Recent notes
});

// 2 Dec 2026, the owner approved the grouped dog card: each daily job shows a 14-day strip (oldest first, today last), its
// latest concern in the last 30 days with how many concern days this year, and the job's group from check_type.group.
test('a daily line carries a 14-day strip, its latest concern and its group @regression', () => {
  const missed = day(TODAY, -2), away = day(TODAY, -6), c1 = day(TODAY, -4), c0 = day(TODAY, -200);
  const tt = [{ id: 'ct-p', type_key: 'round.presence', label: 'Present', effective_from: '2020-01-01', group: 'Daily checks' },
    { id: 'ct-h', type_key: 'health_check_all', label: 'Health check', effective_from: '2020-01-01', every_days: '1', group: ' Daily checks ' }];
  const logs = sixYears({ [missed]: 1 }).map((l) => {
    const d = l.happened_at.slice(0, 10);
    if (l.check_type_id === 'ct-h' && d === c1) return Object.assign({}, l, { exceptions: 'dog-a:concern:sore paw' });
    if (l.check_type_id === 'ct-h' && d === c0) return Object.assign({}, l, { exceptions: 'dog-a:concern:old cut' });
    if (l.check_type_id === 'ct-p' && d === away) return Object.assign({}, l, { covered_ids: 'dog-b', exceptions: 'dog-a:not_here:at the vet' });
    if (d === TODAY) return null;   // not done yet today
    return l;
  }).filter(Boolean);
  const s = J.dogSummary({ types: tt, logs, today: TODAY, esc: String, dmy: (x) => x }, 'dog-a');
  const p = s.lines.find((l) => l.key === 'roundpresence'), h = s.lines.find((l) => l.key === 'healthcheckall');
  assert.equal(p.strip.length, 14);
  assert.equal(p.strip[0].iso, day(TODAY, -13));
  assert.equal(p.strip[13].iso, TODAY);
  assert.equal(p.strip.find((x) => x.iso === away).st, 'away');
  assert.equal(p.strip.find((x) => x.iso === missed).st, 'missed');
  assert.equal(p.strip[13].st, 'due');
  assert.equal(h.strip.find((x) => x.iso === c1).concern, true);
  assert.equal(h.strip.find((x) => x.iso === c1).st, 'done');
  assert.deepEqual(h.concern, { iso: c1, text: 'sore paw' });
  assert.equal(h.concernsYear, c0.slice(0, 4) === TODAY.slice(0, 4) ? 2 : 1);
  assert.equal(p.concern, null);
  assert.equal(p.group, 'Daily checks');
  assert.equal(h.group, 'Daily checks');
});

test('a concern older than 30 days is not the card line, but still counts for the year @regression', () => {
  const old = day(TODAY, -40);
  const logs = sixYears().map((l) => (l.check_type_id === 'ct-h' && l.happened_at.slice(0, 10) === old ? Object.assign({}, l, { exceptions: 'dog-a:concern:limp' }) : l));
  const h = J.dogSummary(v(logs), 'dog-a').lines.find((l) => l.key === 'healthcheckall');
  assert.equal(h.concern, null);
  assert.equal(h.concernsYear, old.slice(0, 4) === TODAY.slice(0, 4) ? 1 : 0);
});

test('the year view shows each month up to now, with done, not here and missed counted, and a month opens it @regression', () => {
  const missed = '2026-03-10', away = '2026-03-12';
  const logs = sixYears({ [missed]: 1 }).map((l) => (l.check_type_id === 'ct-p' && l.happened_at.slice(0, 10) === away ? Object.assign({}, l, { covered_ids: 'dog-b', exceptions: 'dog-a:not_here:at the vet' }) : l));
  const html = J.dogYearHtml(v(logs), 'dog-a', 'roundpresence', '2026');
  assert.match(html, /data-dday-year-view="2026"/);
  assert.equal((html.match(/data-dday-yr="/g) || []).length, 12);   // Jan to Dec (today is 1 Dec)
  assert.match(html, /March 2026: 29 done, 1 not here, 1 missed/);
  assert.match(html, /data-dday-month="2026-03"/);
  assert.match(html, /<option selected>2026<\/option>/);
  assert.equal(J.dogYearHtml(v(logs), 'dog-a', 'nojob', '2026'), '');
  assert.match(J.dogYearHtml(v(logs), 'dog-a', 'roundpresence', '1999'), /data-dday-year-view="2026"/);   // out of range: this year
});
