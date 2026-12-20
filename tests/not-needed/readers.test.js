'use strict';
// Not needed on the hub's readers (19 Dec 2026, overseer): a not_needed row, or its Undo (outcome needed), is never the
// job's last record, and is never a dose given in the medicines register. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../../cdhub/jobs-view.js');
const Meds = require('../../cdhub/meds-register.js');

test('@regression the hub Jobs view never takes a not needed row, or its Undo, as the last record of the job', () => {
  const types = [{ id: 'cty-x', type_key: 'brush', label: 'Brush', target: 'none', active: 'true', effective_from: '2026-01-01', every_days: '1' }];
  const logs = [
    { id: 'a', check_type_id: 'cty-x', outcome: 'ok', happened_at: '2026-12-14T10:00:00Z' },
    { id: 'b', check_type_id: 'cty-x', outcome: 'not_needed', happened_at: '2026-12-15T10:00:00Z' },
    { id: 'c', check_type_id: 'cty-x', outcome: 'needed', note_for_id: 'b', happened_at: '2026-12-16T10:00:00Z' }
  ];
  const rows = V.summary({ types, logs, today: '2026-12-16', areas: [], dogs: [], litters: [] });
  assert.equal(rows[0].last_done, '2026-12-14');
});

test('@regression a parasite treatment marked not needed (or its Undo) is never listed as a dose given', () => {
  const types = [{ id: 'cty-par', type_key: 'parasites', label: 'Parasites' }];
  const logs = [
    { id: 'g', check_type_id: 'cty-par', subject_id: 'd-a', item: 'Product A', outcome: 'ok', happened_at: '2026-12-10T09:00:00Z' },
    { id: 'n', check_type_id: 'cty-par', subject_id: 'd-a', item: 'Product B', outcome: 'not_needed', happened_at: '2026-12-11T09:00:00Z' },
    { id: 'u', check_type_id: 'cty-par', subject_id: 'd-a', item: 'Product B', outcome: 'needed', note_for_id: 'n', happened_at: '2026-12-11T09:05:00Z' }
  ];
  assert.deepEqual(Meds.fromChecks(logs, types, '2026-12-16').map((r) => r.id), ['g']);
});

// Bugbot on #1470: a standing not needed (not undone) covers the job, but is never its last date and never a done.
test('@regression a standing not needed day is never the last date of a job, and never counted as done on the hub Jobs view', () => {
  const types = [{ id: 'cty-x', type_key: 'brush', label: 'Brush', target: 'none', active: 'true', effective_from: '2026-01-01', every_days: '7' }];
  const logs = [
    { id: 'a', check_type_id: 'cty-x', outcome: 'ok', happened_at: '2026-12-01T10:00:00Z' },
    { id: 'b', check_type_id: 'cty-x', outcome: 'not_needed', happened_at: '2026-12-15T10:00:00Z' }
  ];
  const r = V.summary({ types, logs, today: '2026-12-16', areas: [], dogs: [], litters: [] })[0];
  assert.equal(r.last_done, '2026-12-01');   // the last real done
  assert.equal(r.late, 0);                    // covered: not late
  assert.equal(r.ok, 0);                      // and not counted as done
});

// Bugbot on #1470: a job covered by a not needed is recorded (covered), so it is never listed as still needing a record.
test('@regression an as-needed job marked not needed is never listed as still needing a record on the hub Jobs view', () => {
  const types = [{ id: 'cty-y', type_key: 'trim', label: 'Trim', target: 'none', active: 'true', effective_from: '2026-01-01', every_days: '' }];
  const logs = [{ id: 'n', check_type_id: 'cty-y', outcome: 'not_needed', happened_at: '2026-12-15T10:00:00Z' }];
  const r = V.summary({ types, logs, today: '2026-12-16', areas: [], dogs: [], litters: [] })[0];
  assert.equal(r.as_needed, 0);   // never counted as done
  assert.equal(V.needsRecord(r), false);
  const pick = V.pickList({ types, logs, today: '2026-12-16', areas: [], dogs: [], litters: [] }, types[0]);
  assert.equal(pick[0].due, false);   // the whole-site line is covered, not open
});

// Bugbot on #1470: in the hub record list, a target covered only by a not needed is labelled "not needed", never "done".
test('@regression the hub record list labels a target covered only by a not needed as not needed, never as done', () => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const types = [{ id: 'cty-w', type_key: 'weigh', label: 'Weigh', target: 'litter', active: 'true', effective_from: '2026-01-01', every_days: '7' }];
  const litters = [{ id: 'lit-1', name: 'Litter 1', dob: '2026-11-01' }, { id: 'lit-2', name: 'Litter 2', dob: '2026-11-01' }];
  const logs = [{ id: 'n', check_type_id: 'cty-w', litter_id: 'lit-2', outcome: 'not_needed', happened_at: '2026-12-15T10:00:00Z' }];
  const v = { types, logs, today: '2026-12-16', areas: [], dogs: [], litters, esc, dmy: (d) => d };
  const html = V.recordHtml(v, V.summary(v)[0]);
  const how = (html.match(/data-sop-how>[^<]*/g) || []).map((x) => x.replace('data-sop-how>', ''));
  assert.deepEqual(how, ['not needed']);
});

// Bugbot on #1470 (7d513e60): the label follows the newest cover of the place, not the rows keyed to it. A note does not
// cover (still "not needed"); a later real cover through an including job does (never "not needed").
test('@regression the hub record list label follows the newest cover: a note keeps not needed, a later including job is a real cover', () => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const types = [{ id: 'cty-w', type_key: 'weigh', label: 'Weigh', target: 'litter', active: 'true', effective_from: '2026-01-01', every_days: '7' },
    { id: 'cty-f', type_key: 'full', label: 'Full check', target: 'litter', active: 'true', effective_from: '2026-01-01', every_days: '7', includes: 'weigh' }];
  const litters = [{ id: 'lit-1', name: 'Litter 1', dob: '2026-11-01' }, { id: 'lit-2', name: 'Litter 2', dob: '2026-11-01' }];
  const nn = { id: 'n', check_type_id: 'cty-w', litter_id: 'lit-2', outcome: 'not_needed', happened_at: '2026-12-14T10:00:00Z' };
  const how = (logs) => {
    const v = { built: logs.map((l) => l.id).join(','), types, logs, today: '2026-12-16', areas: [], dogs: [], litters, esc, dmy: (d) => d };   // built: the view keeps its answers per data version
    const row = V.summary(v).filter((r) => r.key === 'weigh')[0];
    return (V.recordHtml(v, row).match(/data-sop-how>[^<]*/g) || []).map((x) => x.replace('data-sop-how>', ''));
  };
  assert.deepEqual(how([nn, { id: 'x', check_type_id: 'cty-w', litter_id: 'lit-2', outcome: 'note', note_for_id: 'n', note: 'Too young', happened_at: '2026-12-15T10:00:00Z' }]), ['not needed']);
  assert.notDeepEqual(how([nn, { id: 'f', check_type_id: 'cty-f', litter_id: 'lit-2', outcome: 'ok', happened_at: '2026-12-15T10:00:00Z' }]), ['not needed']);
});
