// Live-sized INVENTED fixtures for profiling CD Hub Compliance. No real names or ids.
// node gen.js <outdir>   -> writes BLD-*.csv files
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2] || path.join(__dirname, 'fixtures');
fs.mkdirSync(OUT, { recursive: true });
const COLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'cols.json'), 'utf8'));
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DAY = 86400000, TODAY = Date.parse('2026-12-17T12:00:00Z');
const day = (n) => new Date(TODAY - n * DAY).toISOString().slice(0, 10);
const at = (n, h, m = 0) => new Date(Date.parse(day(n) + 'T00:00:00Z') + (h * 60 + m) * 60000).toISOString();
const q = (v) => { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function put(name, header, rows) {
  const txt = [header.join(',')].concat(rows.map((r) => header.map((h) => q(r[h])).join(','))).join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(OUT, name), txt);
  return txt.length;
}
const T = 'ten-x';
// ---- dogs, rooms
const NAMES = 'Ash Birch Cedar Dune Elm Fern Glen Hazel Iris Juniper Kale Larch Moss Nettle Oak Pine Quill Reed Sage Thyme Umber Vale Willow Yew Zinnia'.split(' ');
const dogs = [];
for (let i = 0; i < 50; i++) dogs.push({ id: 'sub-x' + i, tenant_id: T, name: 'Pretend ' + NAMES[i % 25] + (i >= 25 ? ' II' : ''), sex: i % 2 ? 'M' : 'F', dob: i < 40 ? day(400 + i * 40) : day(40 + i), size_band: 'medium', coat_type: 'fleece', kind: i < 40 ? 'Adult' : 'Pup', neuter_status: 'entire', source: 'invented', species: 'dog', breed: 'Sample Breed', coat_colour_id: 'col-1', coat_pattern_id: 'pat-1', nose_pigment_id: 'pig-1', birth_litter_id: i >= 40 ? 'lit-x' + (i % 3) : '' });
const areas = [];
for (let i = 0; i < 40; i++) areas.push({ id: 'area-x' + i, tenant_id: T, code: 'Room ' + (i + 1), grouping: i < 30 ? 'kennels' : (i < 36 ? 'cabins' : 'other'), group_sort: 1 + Math.floor(i / 10), area_value: 8 + (i % 6), m2_confirmed: 'yes', m2_note: 'invented', use: i < 36 ? 'dogs' : 'store', kind: 'room' });
const sizes = {};
sizes['BLD-subject.csv'] = put('BLD-subject.csv', ['id', 'tenant_id', 'name', 'sex', 'dob', 'size_band', 'coat_type', 'kind', 'neuter_status', 'source', 'species', 'breed', 'coat_colour_id', 'coat_pattern_id', 'nose_pigment_id', 'birth_litter_id', 'rx_moxi_date', 'rx_moxi_expiry', 'rx_moxi_file_url', 'photo'], dogs);
sizes['BLD-area.csv'] = put('BLD-area.csv', ['id', 'tenant_id', 'code', 'grouping', 'group_sort', 'area_value', 'm2_confirmed', 'm2_note', 'use', 'kind'], areas);
put('BLD-subject_status.csv', ['subject_id', 'state', 'from_date'], dogs.map((d) => ({ subject_id: d.id, state: 'active', from_date: day(500) })));
const occ = [];
dogs.forEach((d, i) => { occ.push({ id: 'occ-a' + i, tenant_id: T, subject_id: d.id, area_id: 'area-x' + (i % 36), moved_in: day(200), classification: 'Resident' });
  for (let k = 0; k < 3; k++) occ.push({ id: 'occ-b' + i + '-' + k, tenant_id: T, subject_id: d.id, area_id: 'area-x' + ((i + k + 1) % 36), moved_in: day(150 - k * 40) }); });
put('BLD-occupancy.csv', COLS['BLD-occupancy.csv'], occ);
put('BLD-microchip.csv', ['id', 'subject_id', 'chip_number', 'source'], dogs.map((d, i) => ({ id: 'mc-x' + i, subject_id: d.id, chip_number: '9000000000' + String(10000 + i), source: 'invented' })));
const wt = []; dogs.forEach((d, i) => { for (let k = 0; k < 12; k++) wt.push({ id: 'wt-' + i + '-' + k, subject_id: d.id, performed_on: day(k * 28 + (i % 7)), weight_kg: (12 + rnd() * 6).toFixed(1), unit: 'kg', body_condition_score: 5, bcs_scale: 9, source: 'invented' }); });
put('BLD-weight.csv', ['id', 'subject_id', 'performed_on', 'weight_kg', 'unit', 'body_condition_score', 'bcs_scale', 'source'], wt);
const vac = []; dogs.forEach((d, i) => { for (let k = 0; k < 3; k++) vac.push({ id: 'vax-' + i + '-' + k, subject_id: d.id, given_on: day(30 + k * 365 + i), product: 'Pretend Vax ' + (k + 1), practice: 'Sample Vets', diseases_covered: 'D|H|P|L', next_due_on_card: day(30 + k * 365 + i - 365) }); });
put('BLD-vaccination.csv', ['id', 'subject_id', 'given_on', 'product', 'practice', 'diseases_covered', 'next_due_on_card', 'voided_on'], vac);
const dsp = []; for (let k = 0; k < 800; k++) { const d = pick(dogs); dsp.push({ id: 'dsp-' + k, subject_id: d.id, given_on: day(Math.floor(rnd() * 120)), product: pick(['Pretend Wormer', 'Pretend Flea', 'Pretend Drops']), dose_volume: '1 tab', route: 'oral', reason: 'routine', given_by: 'Staff A', outcome: 'given' }); }
put('BLD-dispense.csv', ['id', 'subject_id', 'given_on', 'given_at', 'product', 'presentation', 'dose_volume', 'route', 'reason', 'source', 'given_by', 'note', 'outcome', 'corrects_id', 'end_reason'], dsp);
// litters, matings
const lit = []; for (let i = 0; i < 15; i++) lit.push({ id: 'lit-x' + i, dam_subject_id: dogs[(i * 2) % 40].id, sire_subject_id: dogs[(i * 2 + 1) % 40].id, dob: day(40 + i * 90), born_on: day(40 + i * 90) });
put('BLD-litter.csv', ['id', 'dam_subject_id', 'sire_subject_id', 'dob', 'born_on'], lit);
put('BLD-mating.csv', ['id', 'dam_subject_id', 'sire_subject_id', 'mated_on'], lit.map((l, i) => ({ id: 'mat-x' + i, dam_subject_id: l.dam_subject_id, sire_subject_id: l.sire_subject_id, mated_on: day(103 + i * 90) })));
// temperatures: 3000 rows, 40 rooms x 2 slots x ~38 days
const ar = []; let n = 0;
for (let dd = 0; dd < 38 && ar.length < 3000; dd++) for (const a of areas) for (const h of [8, 18]) { if (ar.length >= 3000) break;
  ar.push({ id: 'rdg-' + (n++), tenant_id: T, area_id: a.id, reading_type: 'temperature', min_c: (10 + rnd() * 5).toFixed(2), max_c: (18 + rnd() * 8).toFixed(2), precision_dp: 2, period_start: day(dd), taken_at: at(dd, h, Math.floor(rnd() * 50)), taken_by: 'Staff A', read_method: 'typed', thermometer_id: '' }); }
sizes['BLD-area_reading.csv'] = put('BLD-area_reading.csv', COLS['BLD-area_reading.csv'].filter(Boolean), ar);
put('BLD-temperature_band.csv', ['id', 'tenant_id', 'label', 'min_c', 'max_c', 'from_date'], [{ id: 'tb-1', tenant_id: T, label: 'Adult', min_c: 10, max_c: 26, from_date: day(900) }]);
// jobs: 40 check types, 5000 check_log rows
const KEYS = ['clean_room', 'feed_am', 'feed_pm', 'water', 'groom', 'nails', 'ears', 'teeth', 'weight_condition', 'exercise', 'bedding', 'toys', 'enrichment', 'health_check', 'eyes', 'coat', 'wormer', 'flea', 'vet_check', 'socialisation',
  'disinfect', 'bins', 'yard', 'laundry', 'fridge_temp', 'fire_check', 'first_aid', 'van_clean', 'pest_check', 'locks', 'heating', 'lights', 'fence', 'drains', 'pup_handling', 'pup_weigh', 'whelp_box', 'isolation_clean', 'visitor_log', 'incident'];
const types = KEYS.map((k, i) => ({ id: 'cty-' + i, tenant_id: T, type_key: k, label: 'Pretend ' + k.replace(/_/g, ' '), target: i < 4 ? 'area' : (i < 20 ? 'dog' : (i < 34 ? 'none' : (i < 37 ? 'litter' : 'none'))), asks_outcome: 'true', frequency: '', active: 'true', effective_from: day(400), source: 'invented', every_days: [1, 1, 1, 1, 7, 28, 14, 7, 28, 1, 7, 7, 1, 7, 14, 14, 90, 30, 365, 1][i % 20], group: pick(['Daily', 'Weekly', 'Care Check', 'Site']), sop: pick(['Cleaning', 'Feeding', 'Care Check', 'Site safety']), site_scope: i >= 20 && i < 34 ? 'one_line' : '' }));
types.push({ id: 'cty-it1', tenant_id: T, type_key: 'pat_test', label: 'Pretend appliance test', target: 'item', item_kind: 'appliance', active: 'true', effective_from: day(400), every_days: 365, group: 'Site', source: 'invented' });
types.push({ id: 'cty-it2', tenant_id: T, type_key: 'extinguisher', label: 'Pretend extinguisher check', target: 'item', item_kind: 'extinguisher', active: 'true', effective_from: day(400), every_days: 30, group: 'Site', source: 'invented' });
put('BLD-check_type.csv', COLS['BLD-check_type.csv'], types);
const clg = [];
for (let k = 0; k < 5000; k++) { const t = types[Math.floor(rnd() * 40)], dd = Math.floor(rnd() * 90);
  clg.push({ id: 'clg-' + k, tenant_id: T, check_type_id: t.id, area_id: t.target === 'area' ? pick(areas).id : '', subject_id: t.target === 'dog' ? pick(dogs).id : '', litter_id: t.target === 'litter' ? 'lit-x' + (k % 3) : '', item: '', amount: t.type_key === 'weight_condition' ? (12 + rnd() * 5).toFixed(1) : '', outcome: rnd() < 0.95 ? 'ok' : 'concern', happened_at: at(dd, 7 + Math.floor(rnd() * 12)), note: rnd() < 0.1 ? 'Invented note text for profiling' : '', taken_at: at(dd, 7 + Math.floor(rnd() * 12)), taken_by: 'Staff ' + pick(['A', 'B', 'C']), how_recorded: 'tapped' }); }
sizes['BLD-check_log.csv'] = put('BLD-check_log.csv', COLS['BLD-check_log.csv'], clg);
// items, links, files
const kinds = ['appliance', 'extinguisher', 'thermometer', 'first_aid_kit', 'heater', 'lamp', 'crate', 'bowl', 'lead', 'scale'];
put('BLD-item_kinds.csv', ['id', 'tenant_id', 'kind_key', 'label', 'source', 'set_by', 'set_on'], kinds.map((k, i) => ({ id: 'ik-' + i, tenant_id: T, kind_key: k, label: 'Pretend ' + k, source: 'invented' })));
const items = []; for (let i = 0; i < 300; i++) items.push({ id: 'itm-' + i, tenant_id: T, item_no: 'I' + (1000 + i), name: 'Pretend item ' + i, kind_key: kinds[i % 10], make: 'Sample', model: 'M' + (i % 7), serial_no: 'SN' + (50000 + i), made_on: day(800), expires_on: i % 5 ? '' : day(-100 + i), note: '', created_at: at(300, 9), created_by: 'Owner' });
put('BLD-items.csv', COLS['BLD-items.csv'], items);
for (let k = 0; k < 400; k++) { const it = pick(items.filter((x) => x.kind_key === 'appliance' || x.kind_key === 'extinguisher'));
  clg.length; }
const lnk = [], fil = [];
for (let i = 0; i < 300; i++) fil.push({ id: 'fil-' + i, tenant_id: T, kind: 'photo', drive_file_id: 'drv-file-' + i, url: '', mime: 'image/jpeg', name: 'pretend-' + i + '.jpg', size_bytes: 120000, taken_on: day(i % 90), source: 'invented', set_by: 'Staff A', set_on: day(i % 90), created_at: at(i % 90, 10), updated_at: at(i % 90, 10) });
for (let i = 0; i < 300; i++) lnk.push({ id: 'lnk-p' + i, tenant_id: T, from_table: i % 3 ? 'check_log' : 'area_reading', from_id: i % 3 ? 'clg-' + i * 13 : 'rdg-' + i * 7, role: 'evidence', to_table: 'files', to_id: 'fil-' + i, from_date: day(i % 90), source: 'invented' });
for (let i = 0; i < 300; i++) lnk.push({ id: 'lnk-i' + i, tenant_id: T, from_table: 'items', from_id: 'itm-' + i, role: 'placed_in', to_table: 'area', to_id: 'area-x' + (i % 40), from_date: day(300), source: 'invented' });
for (let i = 0; i < 50; i++) lnk.push({ id: 'lnk-g' + i, tenant_id: T, from_table: 'subject', from_id: dogs[i].id, role: 'member_of', to_table: 'group', to_id: 'grp-' + (i % 4), from_date: day(300), source: 'invented' });
put('BLD-links.csv', ['id', 'tenant_id', 'from_table', 'from_id', 'role', 'to_table', 'to_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'], lnk);
put('BLD-files.csv', ['id', 'tenant_id', 'kind', 'drive_file_id', 'url', 'mime', 'name', 'size_bytes', 'taken_on', 'sha256', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'], fil);
// item tests: 400 more check_log rows on items (appended)
for (let k = 0; k < 400; k++) { const it = items[(k * 7) % 300]; if (it.kind_key !== 'appliance' && it.kind_key !== 'extinguisher') continue;
  clg.push({ id: 'clg-i' + k, tenant_id: T, check_type_id: it.kind_key === 'appliance' ? 'cty-it1' : 'cty-it2', item_id: it.id, outcome: 'ok', happened_at: at(k % 200, 10), taken_at: at(k % 200, 10), taken_by: 'Staff A', how_recorded: 'tapped' }); }
sizes['BLD-check_log.csv'] = put('BLD-check_log.csv', COLS['BLD-check_log.csv'], clg);
const cf = []; types.slice(0, 15).forEach((t, i) => { cf.push({ id: 'cf-' + i, tenant_id: T, type_key: t.type_key, field_key: 'q1', label: 'Pretend question', kind: 'choice', choices: 'Yes|No', required: 'false', sort: 1, active: 'true', effective_from: day(400) }); });
put('BLD-check_field.csv', COLS['BLD-check_field.csv'] || ['id', 'tenant_id', 'type_key', 'field_key', 'label', 'kind', 'choices', 'required', 'sort', 'active', 'effective_from'], cf);
const cv = []; for (let k = 0; k < 600; k++) cv.push({ id: 'cv-' + k, tenant_id: T, check_log_id: 'clg-' + k * 8, check_field_id: 'cf-' + (k % 15), field_key: 'q1', value: 'Yes' });
put('BLD-check_value.csv', ['id', 'tenant_id', 'check_log_id', 'check_field_id', 'field_key', 'value'], cv);
// rules, requirements, credentials, findings, inspections
const rules = [['min_dam_age_months', 12], ['litter_gap_months', 12], ['max_litters', 4], ['compliance.due_soon_days', 30], ['job.temps_keep_photo', 'yes']].map((r, i) => ({ id: 'r-' + i, tenant_id: T, rule_key: r[0], value: r[1], effective_from: day(500), source: 'invented' }));
put('BLD-breeding_rule.csv', COLS['BLD-breeding_rule.csv'], rules);
const req = []; areas.forEach((a, i) => req.push({ id: 'req-' + i, tenant_id: T, need_type: 'reading.temperature', target_table: 'area', target_id: a.id, from_date: day(400), source: 'invented' }));
for (let i = 0; i < 20; i++) req.push({ id: 'req-c' + i, tenant_id: T, need_type: 'capacity', target_table: 'area', target_id: areas[i].id, from_date: day(400), source: 'invented' });
put('BLD-requirement.csv', COLS['BLD-requirement.csv'], req);
const cred = []; for (let i = 0; i < 20; i++) cred.push({ id: 'crd-' + i, tenant_id: T, label: 'Pretend certificate ' + i, area_id: i % 2 ? areas[i].id : '', sop: 'Site safety', crucial: i % 4 ? 'no' : 'yes', issuer: 'Sample Issuer', source: 'invented' });
put('BLD-credential.csv', ['id', 'tenant_id', 'label', 'area_id', 'sop', 'crucial', 'issuer', 'source'], cred);
const cv2 = []; cred.forEach((c, i) => { cv2.push({ id: 'cv-a' + i, tenant_id: T, credential_id: c.id, from_date: day(700), to_date: day(335), source: 'invented' }); cv2.push({ id: 'cv-b' + i, tenant_id: T, credential_id: c.id, from_date: day(335), to_date: day(30 - i * 5), source: 'invented' }); });
put('BLD-credential_version.csv', COLS['BLD-credential_version.csv'] || ['id', 'tenant_id', 'credential_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'], cv2);
put('BLD-inspection.csv', COLS['BLD-inspection.csv'], Array.from({ length: 10 }, (_, i) => ({ id: 'ins-' + i, tenant_id: T, kind: 'licence', authority: 'Sample Council', inspection_date: day(60 + i * 120), outcome_summary: 'Invented summary', visibility: 'owner', source: 'invented' })));
put('BLD-finding.csv', COLS['BLD-finding.csv'], Array.from({ length: 30 }, (_, i) => ({ id: 'fnd-' + i, tenant_id: T, inspection_id: 'ins-' + (i % 10), authority: 'Sample Council', raised_on: day(60 + (i % 10) * 120), wording_as_given: 'Invented finding wording ' + i, finding_kind: 'advice', due_on: day(i * 10 - 100), closed_on: i % 3 ? day(20) : '' })));
put('BLD-WORK.csv', ['id', 'title', 'status', 'due_on'], Array.from({ length: 60 }, (_, i) => ({ id: 'w-' + i, title: 'Pretend task ' + i, status: i % 4 ? 'done' : 'open', due_on: day(i) })));
put('BLD-coat_colour.csv', ['id', 'name'], [{ id: 'col-1', name: 'Pretend colour' }]);
put('BLD-coat_pattern.csv', ['id', 'name'], [{ id: 'pat-1', name: 'Pretend pattern' }]);
put('BLD-nose_pigment.csv', ['id', 'name'], [{ id: 'pig-1', name: 'Pretend pigment' }]);
put('BLD-tenant.csv', ['id', 'name'], [{ id: T, name: 'Pretend Kennel' }]);
put('BLD-locale.csv', ['id', 'key', 'value'], []);
console.log(JSON.stringify(sizes));
