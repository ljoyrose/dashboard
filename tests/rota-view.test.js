'use strict';
/** People > Rota page (cdhub/rota-view.js): what it shows and what each form saves. Invented people and rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../cdhub/rota-view.js');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const REG = [
  { code_id: 'sc-own001', who: 'Owner A', role: 'OWNER', from_date: '2026-01-01', to_date: '' },
  { code_id: 'sc-mgr001', who: 'Manager B', role: 'STAFF', from_date: '2026-01-01', to_date: '' },
  { code_id: 'sc-stf001', who: 'Staff C', role: 'STAFF', from_date: '2026-01-01', to_date: '' },
  { code_id: 'sc-old001', who: 'Leaver D', role: 'STAFF', from_date: '2025-01-01', to_date: '2026-06-30' },
  { code_id: 'sc-gst001', who: 'Visitor E', role: 'GUEST', from_date: '2026-01-01', to_date: '' }
];
const RULES = [
  { rule_key: 'rota.managers', value: 'person:sc-mgr001', effective_from: '2026-12-01' },
  { rule_key: 'rota.week_a_starts', value: '2026-12-21', effective_from: '2026-12-01' },
  { rule_key: 'rota.repeat', value: 'fortnightly', effective_from: '2026-12-01' },
  { rule_key: 'leave.allowance_hours.person.sc-stf001', value: '96', effective_from: '2026-12-21' }
];
function view(extra) {
  const T = Object.assign({ 'BLD-code_register.csv': REG, 'BLD-breeding_rule.csv': RULES, 'BLD-duty_assignment.csv': [], 'BLD-leave.csv': [] }, extra);
  return { T, today: '2026-12-22', esc, has: () => true, dogs: () => 23, save: () => Promise.resolve({ id: 'x' }), redraw: () => {} };
}

test('people are the live staff and owner codes, never leavers or visitors', () => {
  assert.deepEqual(V.people(view()).map((p) => p.id), ['sc-mgr001', 'sc-own001', 'sc-stf001']);
});

test('a ready rota shows the Mon-Sun week, the A/B letter and no setup card', () => {
  V._state.week = '';
  const html = V.page(view());
  assert.equal(V.setupGaps(view()).length, 0);
  assert.doesNotMatch(html, /data-rota-setup/);
  assert.match(html, /Mon 21 Dec \u2013 Sun 27 Dec/);
  assert.match(html, /Week A/);
  assert.match(html, /Overnight \(key holder\)/);
  assert.doesNotMatch(html, /\d{2}:\d{2}/, 'no shift times are shown');
});

test('set-up gaps are listed in plain words', () => {
  const v = view({ 'BLD-breeding_rule.csv': [] });
  v.has = () => false;
  const gaps = V.setupGaps(v);
  // a weekly rota (the default) needs no week A
  assert.equal(gaps.length, 2);
  assert.match(gaps[0], /Set up the rota tables/);
  assert.match(gaps[1], /rota\.managers/);
  assert.match(V.page(v), /data-rota-setup/);
});

test('a fortnightly rota also asks which Monday is week A', () => {
  const v = view({ 'BLD-breeding_rule.csv': [{ rule_key: 'rota.repeat', value: 'fortnightly', effective_from: '2026-01-01' }] });
  v.has = () => false;
  assert.ok(V.setupGaps(v).some((g) => /rota\.week_a_starts/.test(g)));
});

test('the week shows who is on, who is away, and warns when Day or Overnight is short', () => {
  V._state.week = '';
  const duties = [
    { id: 'd1', shift_code: 'DAY', person_id: 'sc-stf001', dow: '2', status: 'on' },
    { id: 'd2', shift_code: 'DAY', person_id: 'sc-mgr001', dow: '2', status: 'on' },
    { id: 'd3', shift_code: 'OVERNIGHT', person_id: 'sc-own001', dow: '2', status: 'on' }
  ];
  const leave = [{ id: 'l1', person_id: 'sc-stf001', leave_type: 'holiday', from_date: '2026-12-22', to_date: '2026-12-22', hours: '9', status: 'approved' }];
  const html = V.page(view({ 'BLD-duty_assignment.csv': duties, 'BLD-leave.csv': leave }));
  assert.match(html, /<th scope="row">Tue 22 Dec<\/th><td>Manager B \u00b7 <span class="mut">Staff C away<\/span><\/td><td>Owner A<\/td>/);
  assert.match(html, /Tue 22 Dec: Day: 1 of 2 on \(someone is away\)/);
  assert.match(html, /Wed 23 Dec: No one on Overnight \(key holder\)/);
  assert.match(html, /87 h left this leave year/);
});

test('a holiday request waits with Approve and Decline; sick rows never ask', () => {
  const leave = [
    { id: 'l1', person_id: 'sc-stf001', leave_type: 'holiday', from_date: '2027-01-04', to_date: '2027-01-08', hours: '45', status: 'requested' },
    { id: 'l2', person_id: 'sc-mgr001', leave_type: 'sick', from_date: '2026-12-22', to_date: '2026-12-22', hours: '9', status: 'approved' }
  ];
  const html = V.page(view({ 'BLD-leave.csv': leave }));
  assert.match(html, /<strong>Asked<\/strong> \u00b7 Staff C/);
  assert.match(html, /data-rota-answer="approved" data-id="l1"/);
  assert.match(html, /<strong>Sick<\/strong> \u00b7 Manager B/);
  assert.equal((html.match(/data-rota-answer="approved"/g) || []).length, 1);
});

function form(values) { const elements = {}; Object.keys(values).forEach((k) => { elements[k] = { value: values[k] }; }); return { elements }; }

test('each form saves exactly the fields the save script takes, or says what is missing', () => {
  assert.deepEqual(V.formFields('pattern', form({ person_id: 'sc-stf001', shift_code: 'DAY', dow: '6', repeat_week: 'A' })),
    { shift_code: 'DAY', person_id: 'sc-stf001', dow: '6', repeat_week: 'A', status: 'on' });
  assert.deepEqual(V.formFields('day', form({ person_id: 'sc-stf001', shift_code: 'OVERNIGHT', on_date: '2026-12-24', status: 'off' })),
    { shift_code: 'OVERNIGHT', person_id: 'sc-stf001', on_date: '2026-12-24', status: 'off' });
  assert.deepEqual(V.formFields('leave', form({ person_id: 'sc-stf001', leave_type: 'sick', from_date: '2026-12-24', to_date: '', hours: '4.5', note: '' })),
    { person_id: 'sc-stf001', leave_type: 'sick', from_date: '2026-12-24', to_date: '2026-12-24', hours: '4.5', note: '', status: 'approved' });
  assert.equal(V.formFields('pattern', form({ person_id: '' })), 'Choose a person.');
  assert.equal(V.formFields('leave', form({ person_id: 'sc-stf001', from_date: '2026-12-24', to_date: '2026-12-20', hours: '9' })), 'The last day cannot be before the first.');
  assert.equal(V.formFields('leave', form({ person_id: 'sc-stf001', from_date: '2026-12-24', hours: '0' })), 'Give the hours.');
});

test('with no staff codes yet there is no form, so no empty Person box', () => {
  const html = V.page(view({ 'BLD-code_register.csv': [] }));
  assert.match(html, /data-rota-nopeople/);
  assert.doesNotMatch(html, /data-rota-form=/);
  assert.match(V.page(view()), /data-rota-form="leave"/);
});

test('sickness also gives one-day off rows for each planned shift, so the staff phone shows Off', () => {
  const duties = [
    { id: 'd1', shift_code: 'DAY', person_id: 'sc-stf001', dow: '1', status: 'on' },
    { id: 'd2', shift_code: 'OVERNIGHT', person_id: 'sc-stf001', dow: '2', status: 'on' },
    { id: 'd3', shift_code: 'DAY', person_id: 'sc-mgr001', dow: '1', status: 'on' }
  ];
  const rows = V.sickOffRows('sc-stf001', '2026-12-21', '2026-12-23', { rules: [], duties, leave: [] });
  assert.deepEqual(rows, [
    { shift_code: 'DAY', person_id: 'sc-stf001', on_date: '2026-12-21', status: 'off' },
    { shift_code: 'OVERNIGHT', person_id: 'sc-stf001', on_date: '2026-12-22', status: 'off' }
  ]);
});

test('the hub grid names a sick person as sick on their planned shift', () => {
  V._state.week = '';
  const T = {
    'BLD-duty_assignment.csv': [
      { id: 'd1', shift_code: 'DAY', person_id: 'sc-stf001', dow: '2', status: 'on' },
      { id: 'd2', shift_code: 'DAY', person_id: 'sc-stf001', on_date: '2026-12-22', status: 'off' }
    ],
    'BLD-leave.csv': [{ id: 'l1', person_id: 'sc-stf001', leave_type: 'sick', from_date: '2026-12-22', to_date: '2026-12-22', hours: '9', status: 'approved' }]
  };
  const html = V.page(view(T));
  assert.match(html, /<th scope="row">Tue 22 Dec<\/th><td><span class="mut">Staff C sick<\/span><\/td>/);
});
