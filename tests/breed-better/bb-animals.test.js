'use strict';
// Animals inside Breed Better (the owner, 4 Dec 2026): Add works the same in the hub and standalone. With no save route the
// form is still offered and says "Saving is not set up yet." once; Pick lists animals held and not enrolled. Invented rows.
const test = require('node:test');
const assert = require('node:assert');
const View = require('../../breed-better/hub-view.js');

const esc = (s) => String(s).replace(/[&<>"]/g, '');
function T() {
  return {
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', species_id: 'sp-x' }],
    'BLD-score_band.csv': [{ id: 'g', scheme_id: 's1', kind: 'gate', label: 'G' }],
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'is:ok', gate_outcome: 'pass' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'a1' }],
    'BLD-subject.csv': [{ id: 'a1', name: 'Alpha', sex: 'F', kind: 'Adult' }, { id: 'a2', name: 'Beta', sex: 'M', kind: 'Adult' }, { id: 'a3', name: 'Gone', sex: 'M' }],
    'BLD-subject_status.csv': [{ subject_id: 'a2', state: 'Active', from_date: '2026-01-01' }, { subject_id: 'a3', state: 'Sold', from_date: '2026-02-01' }],
    'BLD-species.csv': [{ id: 'sp-x', common_name: 'Example' }]
  };
}

test('standalone (no host save routes): Add is offered, and the form says Saving is not set up yet with Save off @regression', () => {
  View.setTab('dogs'); View.openAdd(null);
  const v = { T: T(), today: '2026-12-04', esc };
  assert.match(View.page(v), /data-bb-add-open="1">Add</);
  View.openAdd('new');
  const html = View.page(v);
  assert.match(html, /Add an example/);
  assert.match(html, /data-ad-save="1" disabled>Save<\/button> <span class="bb-pts">Saving is not set up yet\.<\/span>/);
  assert.match(html, /In the score from<input id="adFrom" type="date" data-ad-f="from" value="2026-12-04"/);
  View.openAdd(null);
});

test('Pick lists animals held, not enrolled and not gone; the species is the scheme one; with the host routes Save is on', () => {
  const t = T(), c = View.compute({ T: t, today: '2026-12-04', esc });
  const host = { T: t, today: '2026-12-04', esc, canWrite: () => true, enrol: () => Promise.resolve(), createSubject: () => Promise.resolve({ id: 'n1' }) };
  const ad = View.addAdapter(host, c);
  assert.deepEqual(ad.listCandidates().map((x) => x.name), ['Beta']);
  assert.deepEqual(ad.species().map((x) => [x.id, x.name]), [['sp-x', 'Example']]);
  assert.deepEqual(ad.kinds(), ['Adult']);
  assert.equal(ad.canWrite(), true);
  assert.equal(View.addAdapter({ T: t, today: '2026-12-04', esc, canWrite: () => true, enrol: () => 0 }, c).canWrite(), false);   // no create route
});
