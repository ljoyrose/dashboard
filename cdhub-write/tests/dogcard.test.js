'use strict';
// Dog card saves (draft, 12 Nov 2026): Add weight, Add vaccination, Remove the newest vaccination. Invented dogs only.
const { test } = require('node:test');
const assert = require('node:assert');
const { standardEnv } = require('./harness');

const WEIGHT_H = 'id,subject_id,performed_on,weight_kg,unit,body_condition_score,bcs_scale,source';
const VAX_H = 'id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,batch,batch_use_by,given_on,route,administered_by,practice,titre_result,titre_lab,titre_protective,next_due_on_card,next_due_source,certificate_media_id,source,ruling_needed,note,voided_on,voided_by';
let n = 0;

function env(props, vaxRows, vaxHeader) {
  const e = standardEnv({ props: Object.assign({ TABLE_ON_weighing: 'true', TABLE_ON_vaccination: 'true' }, props || {}) });
  const subj = e.file('BLD-subject.csv');
  const text = 'id,tenant_id,name\r\nsub-test-a,' + e.props.TENANT_ID + ',Test A\r\nsub-test-b,' + e.props.TENANT_ID + ',Test B\r\n';
  if (subj.length) { subj[0].content = text; subj[0].sheet = undefined; } else e.addFile('BLD-subject.csv', text);
  e.addFile('BLD-weight.csv', WEIGHT_H + '\r\n');
  e.addFile('BLD-vaccination.csv', [vaxHeader || VAX_H].concat(vaxRows || []).join('\r\n') + '\r\n');
  return e;
}
function post(e, action, fields, code) {
  n += 1;
  const body = { v: 1, request_id: 'req-dogcard-' + String(n).padStart(4, '0'), code: code || e.codes.staff, action, fields };
  return JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const text = (e, name) => e.file(name)[0].content;

test('weighing: adds one row by header name; off until its switch is on; future dates and silly weights refused', () => {
  const off = env({ TABLE_ON_weighing: '' });
  assert.equal(post(off, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-02', weight_kg: '12.4' }).code, 'TABLE_OFF');
  const e = env();
  const r = post(e, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-02', weight_kg: '12.4', body_condition_score: '5' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const lines = text(e, 'BLD-weight.csv').trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^wt[^,]*,sub-test-a,2026-01-02,12\.4,kg,5,9,"?App, Sam Staff"?$/);
  assert.equal(post(e, 'weighing', { subject_id: 'sub-test-a', performed_on: '2999-01-01', weight_kg: '12' }).code, 'INVALID');
  assert.equal(post(e, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-02', weight_kg: '999' }).code, 'INVALID');
  assert.equal(post(e, 'weighing', { subject_id: 'sub-nobody', performed_on: '2026-01-02', weight_kg: '10' }).code, 'NOT_FOUND');
  const saveOff = env({ SAVE_ENABLED: 'false' });
  assert.equal(post(saveOff, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-02', weight_kg: '10' }).code, 'SAVE_OFF');
});

test('weighing correction writes a new row with corrects_id and leaves the old row unchanged', () => {
  const e = env();
  const weight = e.file('BLD-weight.csv')[0];
  weight.content = WEIGHT_H + ',corrects_id\r\nwtold1,sub-test-a,2026-01-02,12.0,kg,5,9,invented,\r\n';
  weight.sheet = undefined;
  const r = post(e, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-03', weight_kg: '12.4', body_condition_score: '6', corrects_id: 'wtold1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const lines = text(e, 'BLD-weight.csv').trim().split(/\r?\n/);
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^wtold1,sub-test-a,2026-01-02,12\.0,/);
  assert.match(lines[2], /12\.4,kg,6,9,/);
  assert.match(lines[2], /wtold1$/);
  const again = post(e, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-04', weight_kg: '12.5', corrects_id: 'wtold1' });
  assert.equal(again.ok, false);
  assert.equal(again.code, 'INVALID');
  assert.match(again.message, /already has a correction/);
  assert.equal(text(e, 'BLD-weight.csv').trim().split(/\r?\n/).length, 3);
  const missing = env();
  const no = post(missing, 'weighing', { subject_id: 'sub-test-a', performed_on: '2026-01-03', weight_kg: '12.4', corrects_id: 'wtold1' });
  assert.equal(no.code, 'HEADER_MISMATCH');
  assert.match(no.message, /corrects_id/);
  assert.equal(text(missing, 'BLD-weight.csv').trim().split(/\r?\n/).length, 1);
});

test('vaccination: one row per vaccination, so a dog can have several; card link must be https', () => {
  const e = env();
  assert.equal(post(e, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-01-15', product: 'DHP', diseases_covered: 'distemper;adenovirus_ich;parvovirus', practice: 'Pretend Vets', certificate_link: 'https://example.test/card.jpg' }).ok, true);
  assert.equal(post(e, 'vaccination', { subject_id: 'sub-test-a', given_on: '2026-01-15', product: 'L4', diseases_covered: 'leptospirosis' }).ok, true);
  const rows = text(e, 'BLD-vaccination.csv').trim().split(/\r?\n/);
  assert.equal(rows.length, 3);
  assert.ok(rows[1].includes('distemper;adenovirus_ich;parvovirus') && rows[1].includes('https://example.test/card.jpg'));
  assert.equal(post(e, 'vaccination', { subject_id: 'sub-test-a', given_on: '2026-01-15', product: 'L4', certificate_link: 'http://x' }).code, 'INVALID');
  assert.equal(post(e, 'vaccination', { subject_id: 'sub-test-a', given_on: '2026-01-15', product: '=SUM(A1)' }).code, 'INVALID');
});

test('vaccination_void (Archive): owner only, ANY row of the dog, the row stays; staff refused', () => {
  const T = 'ten-x';
  const e = env({}, [
    'vax-old,' + T + ',sub-test-a,vaccination,DHP,DHP,distemper,,,2024-01-01,,,,,,,,,,,,,,',
    'vax-new,' + T + ',sub-test-a,vaccination,L4,L4,leptospirosis,,,2025-01-01,,,,,,,,,,,,,,'
  ]);
  assert.equal(post(e, 'vaccination_void', { subject_id: 'sub-test-a', id: 'vax-old' }).code, 'NOT_ALLOWED');   // staff
  assert.equal(post(e, 'vaccination_void', { subject_id: 'sub-test-b', id: 'vax-old' }, e.codes.owner).code, 'NOT_FOUND');   // another dog
  const r = post(e, 'vaccination_void', { subject_id: 'sub-test-a', id: 'vax-old' }, e.codes.owner);   // not the newest: allowed now
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = text(e, 'BLD-vaccination.csv').trim().split(/\r?\n/);
  assert.equal(rows.length, 3);   // nothing deleted
  assert.match(rows[1], /^vax-old,.*,\d{4}-\d{2}-\d{2}T[^,]+,Olive Owner$/);
  assert.match(rows[2], /,,$/);   // the other row is untouched
});

test('vaccination_delete (Delete forever): owner only; that one row leaves the sheet, the rest byte for byte the same', () => {
  const T = 'ten-x';
  const e = env({}, [
    'vax-a,' + T + ',sub-test-a,vaccination,DHP,DHP,distemper,,,2024-01-01,,,,,,,,,,,,,,',
    'vax-b,' + T + ',sub-test-a,vaccination,"L4, boost",L4,leptospirosis,,,2025-01-01,,,,,,,,,,,,,,',
    'vax-c,' + T + ',sub-test-b,vaccination,KC,KC,bordetella,,,2025-02-01,,,,,,,,,,,,,,'
  ]);
  const before = text(e, 'BLD-vaccination.csv');
  assert.equal(post(e, 'vaccination_delete', { subject_id: 'sub-test-a', id: 'vax-b' }).code, 'NOT_ALLOWED');   // staff
  assert.equal(post(e, 'vaccination_delete', { subject_id: 'sub-test-a', id: 'vax-c' }, e.codes.owner).code, 'NOT_FOUND');   // not this dog's
  assert.equal(text(e, 'BLD-vaccination.csv'), before);
  const r = post(e, 'vaccination_delete', { subject_id: 'sub-test-a', id: 'vax-b' }, e.codes.owner);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.deleted, true);
  const lines = before.split('\r\n');
  assert.equal(text(e, 'BLD-vaccination.csv'), [lines[0], lines[1], lines[3]].join('\r\n') + '\r\n');
  // the last row can go too
  assert.equal(post(e, 'vaccination_delete', { subject_id: 'sub-test-b', id: 'vax-c' }, e.codes.owner).ok, true);
  assert.equal(text(e, 'BLD-vaccination.csv'), [lines[0], lines[1]].join('\r\n') + '\r\n');
});

test('vaccination_void refuses plainly when the sheet has no voided_on / voided_by columns', () => {
  const H = VAX_H.replace(',voided_on,voided_by', '');
  const e = env({}, ['vax-1,t,sub-test-a,vaccination,DHP,DHP,distemper,,,2024-01-01,,,,,,,,,,,,'], H);
  const r = post(e, 'vaccination_void', { subject_id: 'sub-test-a', id: 'vax-1' }, e.codes.owner);
  assert.equal(r.code, 'HEADER_MISMATCH');
  assert.match(r.message, /voided_on, voided_by/);
});

test('dog_details: owner only, behind its own switch; changes the header fields in place and the chip row', () => {
  const e = env({ TABLE_ON_dog_details: 'true' });
  const subj = e.file('BLD-subject.csv')[0];
  subj.content = 'id,tenant_id,name,sex,dob,coat_colour_id,neuter_status\r\nsub-test-a,' + e.props.TENANT_ID + ',Test A,Female,2021-01-01,,entire\r\n';
  e.addFile('BLD-coat_colour.csv', 'id,name\r\ncol-choc,Pretend Chocolate\r\n');
  e.addFile('BLD-microchip.csv', 'id,tenant_id,subject_id,chip_number,source\r\n');
  assert.equal(post(e, 'dog_details', { subject_id: 'sub-test-a', name: 'Test A2' }).code, 'NOT_ALLOWED');   // staff code
  const r = post(e, 'dog_details', { subject_id: 'sub-test-a', name: 'Test A2', sex: 'Female', dob: '2021-02-03', coat_colour_id: 'col-choc', chip_number: '000 000 000 000 001' }, e.codes.owner);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.result.changed, ['name', 'dob', 'coat_colour_id', 'chip_number']);
  assert.match(text(e, 'BLD-subject.csv'), /sub-test-a,[^,]*,Test A2,Female,2021-02-03,col-choc,entire/);
  assert.match(text(e, 'BLD-microchip.csv'), /,sub-test-a,000000000000001,/);
  assert.equal(post(e, 'dog_details', { subject_id: 'sub-test-a', chip_number: '000000000000002' }, e.codes.owner).ok, true);
  assert.equal(text(e, 'BLD-microchip.csv').trim().split(/\r?\n/).length, 2);   // replaced, not a second row
  assert.equal(post(e, 'dog_details', { subject_id: 'sub-test-a', sex: 'X', coat_colour_id: 'col-none', chip_number: '12' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'dog_details', { subject_id: 'sub-test-a', name: 'Test A2' }, e.codes.owner).code, 'NOTHING_CHANGED');
  const off = env();
  assert.equal(post(off, 'dog_details', { subject_id: 'sub-test-a', name: 'X' }, off.codes.owner).code, 'TABLE_OFF');
});

// subject_create (13 Nov 2026): add one dog. Invented dogs and invented rows only.
function createEnv(props) {
  const e = env(Object.assign({ TABLE_ON_subject_create: 'true' }, props || {}));
  const T = e.props.TENANT_ID;
  e.file('BLD-subject.csv')[0].content = 'id,tenant_id,name,sex,dob,size_band,coat_type,kind,neuter_status,source,species,breed,coat_colour_id,coat_pattern_id,nose_pigment_id,birth_litter_id,photo\r\n' +
    'sub-test-a,' + T + ',Test A,Female,2021-01-01,,,Adult,entire,seed,Dog,Pretend Breed,,,,,\r\n' +
    'sub-test-p,' + T + ',Test P,Male,2026-01-01,,,Pup,entire,seed,Dog,Pretend Breed,,,,,\r\n';
  e.addFile('BLD-species.csv', 'id,code,common_name,young_word,adult_female_word,adult_male_word,active\r\nsp-dog,dog,Dog,puppy,bitch,stud,yes\r\n');
  e.addFile('BLD-coat_colour.csv', 'id,name\r\ncol-choc,Pretend Chocolate\r\n');
  e.addFile('BLD-litter.csv', 'id,tenant_id,dam_subject_id,born_on\r\nltr-1,' + T + ',sub-test-a,2026-03-01\r\n');
  e.addFile('BLD-microchip.csv', 'id,tenant_id,subject_id,chip_number,source\r\n');
  const st = e.file('BLD-subject_status.csv');
  const sth = 'id,tenant_id,subject_id,state,from_date,to_date,reason\r\nsst-a,' + T + ',sub-test-a,Active,,,\r\n';
  if (st.length) { st[0].content = sth; st[0].sheet = undefined; } else e.addFile('BLD-subject_status.csv', sth);
  return e;
}

test('subject_create: owner only, behind its own switch; one dog row, one Active status row, optional chip row', () => {
  const off = createEnv({ TABLE_ON_subject_create: '' });
  assert.equal(post(off, 'subject_create', { name: 'New One', sex: 'Female', species: 'dog', kind: 'Adult' }, off.codes.owner).code, 'TABLE_OFF');
  const e = createEnv();
  assert.equal(post(e, 'subject_create', { name: 'New One', sex: 'Female', species: 'dog', kind: 'Adult' }).code, 'NOT_ALLOWED');   // staff code
  const r = post(e, 'subject_create', { name: 'New One', sex: 'female', species: 'Dog', kind: 'adult', breed: 'Pretend Breed', coat_colour_id: 'col-choc', chip_number: '000 000 000 000 009', host: 'Breed Better' }, e.codes.owner);
  assert.equal(r.ok, true, JSON.stringify(r));
  // Q4 (15 Nov 2026): a new dog's id is sub- and random letters, never built from its name
  assert.equal(r.result.status, 'saved');
  const id = r.result.id;
  assert.match(id, /^sub-[a-z2-9]{8}$/);
  assert.ok(!id.includes('new') && !id.includes('one'));
  const row = text(e, 'BLD-subject.csv').trim().split(/\r?\n/)[3];
  assert.ok(row.startsWith(id + ','));
  assert.match(row, /^sub-[a-z2-9]{8},[^,]+,New One,Female,,,,Adult,entire,"?added in Breed Better by OWNER, \d{4}-\d{2}-\d{2}"?,Dog,Pretend Breed,col-choc,,,,$/);
  assert.match(text(e, 'BLD-subject_status.csv'), new RegExp(',' + id + ',Active,')); assert.match(text(e, 'BLD-subject_status.csv'), /,Active,\d{4}-\d{2}-\d{2},,/);
  assert.ok(text(e, 'BLD-microchip.csv').includes(',' + id + ',000000000000009,'));
  // the same name with no date of birth is the same dog again; a second New One with a dob gets its own id
  assert.equal(post(e, 'subject_create', { name: 'new one', sex: 'Female', species: 'dog', kind: 'Adult' }, e.codes.owner).code, 'DUPLICATE');
  const r2 = post(e, 'subject_create', { name: 'New One', sex: 'Male', species: 'dog', kind: 'Adult', dob: '2024-02-02' }, e.codes.owner);
  assert.match(r2.result.id, /^sub-[a-z2-9]{8}$/);
  assert.notEqual(r2.result.id, id);
  // with no host sent, the dog row names the app, not an old product name; the chip row's source does too
  const row2 = text(e, 'BLD-subject.csv').trim().split(/\r?\n/).find((l) => l.startsWith(r2.result.id + ','));
  assert.match(row2, /,"?added in App by OWNER, \d{4}-\d{2}-\d{2}"?,/);
  assert.match(text(e, 'BLD-microchip.csv'), /,000000000000009,"?App, /);
  assert.equal(post(e, 'subject_create', { name: 'Other', sex: 'Male', species: 'dog', kind: 'Adult', chip_number: '000000000000009' }, e.codes.owner).code, 'DUPLICATE');
});

test('subject_create: sex, kind, species and every id come from rows; a pup needs a date of birth', () => {
  const e = createEnv();
  const bad = post(e, 'subject_create', { name: 'X', sex: 'Other', species: 'cat', kind: 'Senior', coat_colour_id: 'col-none', birth_litter_id: 'ltr-none', chip_number: '12' }, e.codes.owner);
  assert.equal(bad.code, 'INVALID');
  assert.deepEqual(Object.keys(bad.fields).sort(), ['birth_litter_id', 'chip_number', 'coat_colour_id', 'dob', 'kind', 'sex', 'species']);
  assert.equal(post(e, 'subject_create', { name: 'Pup One', sex: 'Male', species: 'dog', kind: 'Pup', birth_litter_id: 'ltr-1' }, e.codes.owner).fields.dob, 'A puppy needs a date of birth.');
  assert.equal(post(e, 'subject_create', { name: 'Pup One', sex: 'stud', species: 'dog', kind: 'Pup', birth_litter_id: 'ltr-1', dob: '2026-03-01' }, e.codes.owner).ok, true);   // the species row's word is allowed too
  assert.equal(post(e, 'subject_create', { name: 'Late', sex: 'Male', species: 'dog', kind: 'Adult', dob: '2999-01-01' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'subject_create', { name: '=SUM(A1)', sex: 'Male', species: 'dog', kind: 'Adult' }, e.codes.owner).code, 'INVALID');
});

test('subject_create: a sold dog with the same name and dob is not a duplicate', () => {
  const e = createEnv();
  e.file('BLD-subject_status.csv')[0].content += 'sst-a2,' + e.props.TENANT_ID + ',sub-test-a,Sold,2025-01-01,,\r\n';
  assert.equal(post(e, 'subject_create', { name: 'Test A', sex: 'Female', species: 'dog', kind: 'Adult', dob: '2021-01-01' }, e.codes.owner).ok, true);
});

// subject_link (13 Nov 2026, DOGCARD): BFFs / Fren. links between two dogs. Invented dogs and rows only.
const LINK_H = 'id,tenant_id,subject_id,other_subject_id,kind,from_date,to_date,source,note,set_at,set_by';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';
function linkEnv(props) {
  const e = env(Object.assign({ TABLE_ON_subject_link: 'true' }, props || {}));
  e.addFile('BLD-subject_link.csv', LINK_H + '\r\n');
  const t = e.props.TENANT_ID;
  const rules = [RULE_H, `brl-1,${t},link_kind.bff,BFFs,2026-01-01,test,,,,`, `brl-2,${t},link_kind.not_with,Fren.,2026-01-01,test,,,,`,
    `brl-3,${t},link_kind.old,Old,2026-01-01,test,,,,2026-02-01`].join('\r\n') + '\r\n';
  const f = e.file('BLD-breeding_rule.csv');
  if (f.length) { f[0].content = rules; f[0].sheet = undefined; } else e.addFile('BLD-breeding_rule.csv', rules);
  return e;
}
const linkRows = (e) => text(e, 'BLD-subject_link.csv').trim().split(/\r?\n/).slice(1);

test('subject_link: owner only, behind its own switch; one row, kind from link_kind rows in force', () => {
  const off = linkEnv({ TABLE_ON_subject_link: '' });
  assert.equal(post(off, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff' }, off.codes.owner).code, 'TABLE_OFF');
  const e = linkEnv();
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff' }).code, 'NOT_ALLOWED');
  const r = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-13' }, e.codes.owner);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.result.id, /^slk/);
  const rows = linkRows(e);
  assert.equal(rows.length, 1);
  assert.match(rows[0], /^slk[^,]*,[^,]+,sub-test-a,sub-test-b,bff,2026-11-13,,/);
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'old' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'best' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-a', kind: 'bff' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-nobody', kind: 'bff' }, e.codes.owner).code, 'NOT_FOUND');
});

test('subject_link: the same pair and kind either way round is a DUPLICATE while open', () => {
  const e = linkEnv();
  const first = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-01' }, e.codes.owner);
  const dup = post(e, 'subject_link', { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a', kind: 'bff' }, e.codes.owner);
  assert.equal(dup.code, 'DUPLICATE');
  assert.equal(linkRows(e).length, 1);
  assert.ok(first.ok);
});

// 1.5.89 (the owner's bug, 17 Dec 2026): a pair was saved as both BFFs and Fren.
test('@regression subject_link: BFFs and Fren. for the same pair are refused LINK_CONFLICT while the other is open, either way round; after it ends, fine', () => {
  const e = linkEnv();
  const bff = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-01' }, e.codes.owner);
  assert.equal(bff.ok, true);
  const c1 = post(e, 'subject_link', { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a', kind: 'not_with', from_date: '2026-11-05' }, e.codes.owner);
  assert.equal(c1.code, 'LINK_CONFLICT');
  assert.equal(c1.conflicts_with, bff.result.id);
  assert.equal(c1.kind, 'bff');
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'not_with', from_date: '2026-11-05' }, e.codes.owner).code, 'LINK_CONFLICT');
  assert.equal(linkRows(e).length, 1);
  assert.equal(post(e, 'subject_link_end', { id: bff.result.id, to_date: '2026-11-04' }, e.codes.owner).ok, true);
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a', kind: 'not_with', from_date: '2026-11-05' }, e.codes.owner).ok, true);
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-06' }, e.codes.owner).code, 'LINK_CONFLICT');
});

test('@regression subject_link: BFFs and Fren. for the same pair are refused LINK_CONFLICT either way round while open; fine once ended', () => {
  const e = linkEnv();
  const first = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-01' }, e.codes.owner);
  const c = post(e, 'subject_link', { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a', kind: 'not_with', from_date: '2026-11-05' }, e.codes.owner);
  assert.equal(c.code, 'LINK_CONFLICT');
  assert.equal(c.conflicts_with, first.result.id);
  assert.equal(c.kind, 'bff');
  assert.equal(linkRows(e).length, 1);
  assert.equal(post(e, 'subject_link_end', { id: first.result.id, to_date: '2026-11-10' }, e.codes.owner).ok, true);
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'not_with', from_date: '2026-11-11' }, e.codes.owner).ok, true);
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-b', other_subject_id: 'sub-test-a', kind: 'bff', from_date: '2026-11-12' }, e.codes.owner).code, 'LINK_CONFLICT');
});

test('subject_link_end: owner only; fills to_date, never before the start, never twice; nothing deleted', () => {
  const e = linkEnv();
  const id = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-10' }, e.codes.owner).result.id;
  assert.equal(post(e, 'subject_link_end', { id }).code, 'NOT_ALLOWED');
  assert.equal(post(e, 'subject_link_end', { id, to_date: '2026-11-09' }, e.codes.owner).code, 'INVALID');
  assert.equal(post(e, 'subject_link_end', { id: 'slk-nope' }, e.codes.owner).code, 'NOT_FOUND');
  const r = post(e, 'subject_link_end', { id, to_date: '2026-11-12' }, e.codes.owner);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(linkRows(e)[0], /,bff,2026-11-10,2026-11-12,/);
  assert.equal(post(e, 'subject_link_end', { id }, e.codes.owner).code, 'NOT_ALLOWED');
  assert.equal(linkRows(e).length, 1);
  // after it ends, the pair can be linked again from a later date
  assert.equal(post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-13' }, e.codes.owner).ok, true);
});

test('new row ids (Q4, 15 Nov 2026): table prefix and 8 random letters, never a date or a name; 5,000 in a row are all different', () => {
  const e = standardEnv({});
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const id = e.ctx.newId_('rdg', new Date(Date.UTC(2026, 9, 15, 22, 30)));
    assert.match(id, /^rdg-[a-z2-9]{8}$/);
    assert.ok(!/2026|1015|2230/.test(id), id);
    seen.add(id);
  }
  assert.equal(seen.size, 5000);
  // the subject id ignores the name and steps round an id already in the file
  const one = e.ctx.dogcardSubjectId_({});
  assert.match(one, /^sub-[a-z2-9]{8}$/);
});

test('no script file saves the old app name as a source tag or names the owner', () => {
  const fs = require('fs'); const path = require('path'); const dir = path.join(__dirname, '..', 'apps-script');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
  assert.deepEqual(files.filter(([, s]) => /'CD Hub\b/.test(s)).map(([f]) => f), []);
  // public repo: the owner's first name is kept out of the code and this test (built from char codes, whole word, any case)
  const owner = new RegExp('\\b' + String.fromCharCode(76, 105, 115, 97) + '\\b', 'i');
  assert.deepEqual(files.filter(([, s]) => owner.test(s)).map(([f]) => f), []);
});

test('@regression subject_link_end: who ended the link, when and why are logged in the approvals log', () => {
  const e = linkEnv();
  const id = post(e, 'subject_link', { subject_id: 'sub-test-a', other_subject_id: 'sub-test-b', kind: 'bff', from_date: '2026-11-01' }, e.codes.owner).result.id;
  const end = post(e, 'subject_link_end', { id, to_date: '2026-11-04', reason: 'Moved apart' }, e.codes.owner);
  assert.equal(end.ok, true, JSON.stringify(end));
  assert.equal(end.result.logged, true);
  const [h, ...r] = e.ctx.csvParse_(e.file('BLD-_pending.csv')[0].content).filter((x) => !(x.length === 1 && x[0] === ''));
  const ev = r.map((v) => Object.fromEntries(h.map((k, i) => [k, v[i] || '']))).filter((x) => x.event === 'ended');
  assert.deepEqual(ev.map((x) => [x.kind, x.row_id, x.note]), [['subject_link', id, 'Moved apart']]);
  assert.ok(ev[0].by && ev[0].at);
  assert.equal(post(e, 'subject_link_end', { id, reason: '=SUM(A1)' }, e.codes.owner).ok, false);   // a reason is checked like any text
});
