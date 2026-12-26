'use strict';
/** The rota's rules (cdhub/rota-rules.js). Invented people and rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../cdhub/rota-rules.js');

const RULES = [
  { rule_key: 'rota.week_a_starts', value: '2026-12-21', effective_from: '2026-12-01' },
  { rule_key: 'rota.repeat', value: 'fortnightly', effective_from: '2026-12-01' },
  { rule_key: 'leave.year_start', value: '04-01', effective_from: '2026-01-01' },
  { rule_key: 'leave.allowance_hours.person.p-a', value: '96', effective_from: '2026-12-21' },
  { rule_key: 'leave.allowance_hours.person.p-a', value: '224', effective_from: '2027-04-01' }
];
const ROLES = [
  { person_id: 'p-own', role_code: 'OWNER', started_on: '2020-01-01' },
  { person_id: 'p-mgr', role_code: 'MANAGER', started_on: '2020-01-01' },
  { person_id: 'p-mg2', role_code: 'MANAGER', started_on: '2020-01-01' },
  { person_id: 'p-a', role_code: 'STAFF', started_on: '2020-01-01' },
  { person_id: 'p-b', role_code: 'STAFF', started_on: '2020-01-01' },
  { person_id: 'p-old', role_code: 'STAFF', started_on: '2020-01-01', ended_on: '2026-06-30' }
];
/* Every weekday: A and B on DAY, the owner on OVERNIGHT. Weekends: A on DAY in week A only, B in week B only. */
function pattern() {
  const rows = [];
  for (let d = 1; d <= 5; d++) {
    rows.push({ id: 'd' + d + 'a', shift_code: 'DAY', person_id: 'p-a', dow: String(d), status: 'on' });
    rows.push({ id: 'd' + d + 'b', shift_code: 'DAY', person_id: 'p-b', dow: String(d), status: 'on' });
  }
  for (let d = 1; d <= 7; d++) rows.push({ id: 'n' + d, shift_code: 'OVERNIGHT', person_id: 'p-own', dow: String(d), status: 'on' });
  [6, 7].forEach((d) => {
    rows.push({ id: 'w' + d + 'a', shift_code: 'DAY', person_id: 'p-a', dow: String(d), repeat_week: 'A', status: 'on' });
    rows.push({ id: 'w' + d + 'm', shift_code: 'DAY', person_id: 'p-mgr', dow: String(d), repeat_week: 'A', status: 'on' });
    rows.push({ id: 'w' + d + 'b', shift_code: 'DAY', person_id: 'p-b', dow: String(d), repeat_week: 'B', status: 'on' });
    rows.push({ id: 'w' + d + 'n', shift_code: 'DAY', person_id: 'p-mg2', dow: String(d), repeat_week: 'B', status: 'on' });
  });
  return rows;
}
function ctx(extra) { return Object.assign({ rules: RULES, roles: ROLES, duties: pattern(), leave: [], dogsOn: () => 23 }, extra); }

test('weeks run Monday to Sunday, and A/B counts from the anchor both ways and across the year end', () => {
  assert.equal(R.dow('2026-12-21'), 1);
  assert.equal(R.dow('2026-12-27'), 7);
  assert.equal(R.weekStart('2026-12-27'), '2026-12-21');
  assert.equal(R.weekLetter('2026-12-21', RULES), 'A');
  assert.equal(R.weekLetter('2026-12-27', RULES), 'A');   // Sunday stays in its Monday's week
  assert.equal(R.weekLetter('2026-12-28', RULES), 'B');
  assert.equal(R.weekLetter('2027-01-04', RULES), 'A');   // over the year end
  assert.equal(R.weekLetter('2026-12-14', RULES), 'B');   // backwards
  assert.equal(R.weekLetter('2026-12-07', RULES), 'A');
  assert.equal(R.weekLetter('2026-12-20', RULES), 'B');   // the Sunday before the anchor
});

test('the fortnight pattern puts the right people on weekends, weekly repeats ignore the letter', () => {
  const c = ctx();
  assert.deepEqual(R.onShift('2026-12-26', 'DAY', c).people, ['p-a', 'p-mgr']);   // Saturday, week A
  assert.deepEqual(R.onShift('2027-01-02', 'DAY', c).people, ['p-b', 'p-mg2']);   // Saturday, week B
  const weekly = ctx({ rules: RULES.map((r) => (r.rule_key === 'rota.repeat' ? Object.assign({}, r, { value: 'weekly' }) : r)) });
  assert.equal(R.onShift('2026-12-26', 'DAY', weekly).people.length, 4);
});

test('a single-day row beats the pattern: off removes, on adds', () => {
  const duties = pattern().concat([
    { id: 'x1', shift_code: 'DAY', person_id: 'p-b', on_date: '2026-12-22', status: 'off' },
    { id: 'x2', shift_code: 'DAY', person_id: 'p-mgr', on_date: '2026-12-22', status: 'on' }
  ]);
  assert.deepEqual(R.onShift('2026-12-22', 'DAY', ctx({ duties })).people, ['p-a', 'p-mgr']);
  assert.deepEqual(R.onShift('2026-12-23', 'DAY', ctx({ duties })).people, ['p-a', 'p-b']);
});

test('a corrected row counts only in its newest form', () => {
  const duties = pattern().concat([
    { id: 'x1', shift_code: 'DAY', person_id: 'p-b', on_date: '2026-12-22', status: 'off' },
    { id: 'x1b', shift_code: 'DAY', person_id: 'p-b', on_date: '2026-12-22', status: 'on', corrects_id: 'x1' }
  ]);
  assert.deepEqual(R.onShift('2026-12-22', 'DAY', ctx({ duties })).people, ['p-a', 'p-b']);
});

test('approved leave takes a person off; a request or a decline does not', () => {
  const leave = [
    { id: 'l1', person_id: 'p-b', leave_type: 'holiday', from_date: '2026-12-23', to_date: '2026-12-25', hours: '27', status: 'approved' },
    { id: 'l2', person_id: 'p-a', leave_type: 'holiday', from_date: '2026-12-23', to_date: '2026-12-23', hours: '9', status: 'requested' },
    { id: 'l3', person_id: 'p-a', leave_type: 'holiday', from_date: '2026-12-24', to_date: '2026-12-24', hours: '9', status: 'declined' }
  ];
  const on = R.onShift('2026-12-23', 'DAY', ctx({ leave }));
  assert.deepEqual(on.people, ['p-a']);
  assert.deepEqual(on.away, [{ person_id: 'p-b', leave_type: 'holiday' }]);
  assert.deepEqual(R.onShift('2026-12-24', 'DAY', ctx({ leave })).people, ['p-a']);
});

test('cover warnings: Day 1 of 2, no key holder overnight, too many dogs, and requests waiting', () => {
  const leave = [
    { id: 'l1', person_id: 'p-b', leave_type: 'holiday', from_date: '2026-12-23', to_date: '2026-12-23', hours: '9', status: 'approved' },
    { id: 'l2', person_id: 'p-own', leave_type: 'sick', from_date: '2026-12-21', to_date: '2026-12-21', hours: '12', status: 'approved' },
    { id: 'l3', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-01-11', to_date: '2027-01-11', hours: '9', status: 'requested' }
  ];
  const w = R.warnings('2026-12-21', ctx({ leave }), 3);
  assert.deepEqual(w[0], { kind: 'no_key_holder', date: '2026-12-21', level: 'late', have: 0, need: 1, cause: 'leave', away: 1 });
  const short = w.find((x) => x.kind === 'day_short');
  assert.deepEqual(short, { kind: 'day_short', date: '2026-12-23', level: 'soon', have: 1, need: 2, cause: 'leave', away: 1 });
  assert.equal(w.filter((x) => x.kind === 'requests').length, 1);
  assert.equal(w.some((x) => x.kind === 'ratio'), false);   // 23 dogs needs 2, which day_short already says

  const many = R.warnings('2026-12-21', ctx({ dogsOn: () => 45 }), 1);
  assert.deepEqual(many.find((x) => x.kind === 'ratio'), { kind: 'ratio', date: '2026-12-21', level: 'late', have: 2, need: 3, dogs: 45, cause: '', away: 0 });
  assert.deepEqual(R.warnings('2026-12-21', ctx({ dogsOn: () => 40 }), 1), []);   // 40 dogs, 2 on: exactly 20 each
  assert.equal(R.keyHolder('2026-12-22', ctx()), 'p-own');
});

test('the leave year runs 1 April to 31 March, and a booking across it splits into one row per year', () => {
  assert.deepEqual(R.leaveYear('2026-12-21', RULES), { from: '2026-04-01', to: '2027-03-31' });
  assert.deepEqual(R.leaveYear('2027-03-31', RULES), { from: '2026-04-01', to: '2027-03-31' });
  assert.deepEqual(R.leaveYear('2027-04-01', RULES), { from: '2027-04-01', to: '2028-03-31' });
  assert.deepEqual(R.splitByYear('2027-03-30', '2027-04-02', 36, RULES), [
    { from_date: '2027-03-30', to_date: '2027-03-31', hours: 18 },
    { from_date: '2027-04-01', to_date: '2027-04-02', hours: 18 }
  ]);
  assert.deepEqual(R.splitByYear('2027-03-31', '2027-04-02', 10, RULES).map((p) => p.hours), [3.25, 6.75]);
  assert.deepEqual(R.splitByYear('2026-12-23', '2026-12-25', 27, RULES), [{ from_date: '2026-12-23', to_date: '2026-12-25', hours: 27 }]);
});

test('holiday hours: used, left and waiting reset on 1 April; sick hours count apart', () => {
  const leave = [
    { id: 'h1', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-01-04', to_date: '2027-01-08', hours: '45', status: 'approved' },
    { id: 'h2', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-03-30', to_date: '2027-03-31', hours: '18', status: 'approved' },
    { id: 'h3', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-04-01', to_date: '2027-04-02', hours: '18', status: 'approved' },
    { id: 'h4', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-02-01', to_date: '2027-02-01', hours: '9', status: 'requested' },
    { id: 's1', person_id: 'p-a', leave_type: 'sick', from_date: '2027-01-12', to_date: '2027-01-12', hours: '9', status: 'approved' }
  ];
  assert.deepEqual(R.holiday('p-a', '2027-01-10', leave, RULES), { allowance: 96, used: 63, left: 33, waiting: 9 });
  assert.deepEqual(R.holiday('p-a', '2027-04-10', leave, RULES), { allowance: 224, used: 18, left: 206, waiting: 0 });
  assert.equal(R.hoursUsed('p-a', 'sick', '2027-01-20', leave, RULES), 9);
  assert.equal(R.hoursUsed('p-a', 'sick', '2027-04-20', leave, RULES), 0);
  assert.deepEqual(R.holiday('p-b', '2027-01-10', leave, RULES).allowance, '');   // no row yet: not set, not zero
});

test('approval: owner or manager, never your own, and a manager\'s own request goes to the owner only', () => {
  const c = ctx(), day = '2026-12-21';
  const ask = (who) => ({ person_id: who, leave_type: 'holiday', status: 'requested' });
  assert.equal(R.canApprove('p-own', ask('p-a'), day, c), true);
  assert.equal(R.canApprove('p-mgr', ask('p-a'), day, c), true);
  assert.equal(R.canApprove('p-b', ask('p-a'), day, c), false);    // staff cannot approve
  assert.equal(R.canApprove('p-mgr', ask('p-mgr'), day, c), false); // not your own
  assert.equal(R.canApprove('p-mg2', ask('p-mgr'), day, c), false); // another manager's: owner only
  assert.equal(R.canApprove('p-own', ask('p-mgr'), day, c), true);
  assert.equal(R.canApprove('p-own', ask('p-own'), day, c), true);    // the owner's own, e.g. entered by a manager
  assert.equal(R.canApprove('p-mgr', ask('p-own'), day, c), false);   // a manager cannot approve the owner's
  assert.equal(R.canApprove('p-own', { person_id: 'p-a', leave_type: 'holiday', status: 'approved' }, day, c), false);
  assert.equal(R.canApprove('p-own', { person_id: 'p-a', leave_type: 'sick', status: 'requested' }, day, c), false);
});

test('who may edit, see sickness, and the status a new row starts with', () => {
  const c = ctx(), day = '2026-12-21';
  assert.equal(R.canEdit('p-own', day, c), true);
  assert.equal(R.canEdit('p-mgr', day, c), true);
  assert.equal(R.canEdit('p-a', day, c), false);
  assert.equal(R.canEdit('p-old', day, c), false);   // a leaver holds no role
  assert.equal(R.canSeeSickness('p-mgr', day, c), true);
  assert.equal(R.canSeeSickness('p-a', day, c), false);
  assert.equal(R.newStatus('p-a', { person_id: 'p-a', leave_type: 'holiday' }, day, c), 'requested');
  assert.equal(R.newStatus('p-mgr', { person_id: 'p-mgr', leave_type: 'holiday' }, day, c), 'requested');
  assert.equal(R.newStatus('p-mgr', { person_id: 'p-a', leave_type: 'holiday' }, day, c), 'approved');
  assert.equal(R.newStatus('p-own', { person_id: 'p-own', leave_type: 'holiday' }, day, c), 'approved');
  assert.equal(R.newStatus('p-mgr', { person_id: 'p-mg2', leave_type: 'holiday' }, day, c), 'requested');   // another manager's: owner approves
  assert.equal(R.newStatus('p-mgr', { person_id: 'p-own', leave_type: 'holiday' }, day, c), 'requested');   // the owner's: not a manager's to approve
  assert.equal(R.newStatus('p-own', { person_id: 'p-mgr', leave_type: 'holiday' }, day, c), 'approved');
  assert.equal(R.newStatus('p-a', { person_id: 'p-b', leave_type: 'holiday' }, day, c), '');   // staff cannot record others' leave
  assert.equal(R.newStatus('p-mgr', { person_id: 'p-a', leave_type: 'sick' }, day, c), 'approved');
  assert.equal(R.newStatus('p-a', { person_id: 'p-a', leave_type: 'sick' }, day, c), '');   // staff do not record sickness
});

test('the staff phone sees its own week only, and a sick day reads as off with no reason', () => {
  const leave = [
    { id: 's1', person_id: 'p-a', leave_type: 'sick', from_date: '2026-12-22', to_date: '2026-12-22', hours: '9', status: 'approved', note: 'private' },
    { id: 'h1', person_id: 'p-a', leave_type: 'holiday', from_date: '2027-01-04', to_date: '2027-01-08', hours: '45', status: 'requested' },
    { id: 'o1', person_id: 'p-b', leave_type: 'holiday', from_date: '2026-12-23', to_date: '2026-12-23', hours: '9', status: 'approved' }
  ];
  const w = R.myWeek('p-a', '2026-12-24', ctx({ leave }));
  assert.equal(w.days.length, 7);
  assert.equal(w.days[0].date, '2026-12-21');
  assert.deepEqual(w.days[1], { date: '2026-12-22', letter: 'A', shifts: ['DAY'], off: true });
  assert.deepEqual(w.days[5].shifts, ['DAY']);   // Saturday of week A
  assert.deepEqual(w.requests, [{ from_date: '2027-01-04', to_date: '2027-01-08', hours: '45', status: 'requested' }]);
  const text = JSON.stringify(w);
  assert.equal(/sick|private|p-b/.test(text), false);
});

test('a day-off row with an approved leave row the reader can see keeps the person planned and away; without it they are dropped', () => {
  const duties = [
    { id: 'd1', person_id: 'sc-a', shift_code: 'DAY', dow: '1', status: 'on' },
    { id: 'd2', person_id: 'sc-a', shift_code: 'DAY', on_date: '2026-12-21', status: 'off' }
  ];
  const sick = [{ id: 'l1', person_id: 'sc-a', leave_type: 'sick', from_date: '2026-12-21', to_date: '2026-12-21', hours: '9', status: 'approved' }];
  const seen = R.onShift('2026-12-21', 'DAY', { rules: [], duties, leave: sick });
  assert.deepEqual(seen.planned, ['sc-a']);
  assert.deepEqual(seen.away, [{ person_id: 'sc-a', leave_type: 'sick' }]);
  assert.deepEqual(R.onShift('2026-12-21', 'DAY', { rules: [], duties, leave: [] }).planned, []);
});
