'use strict';
/** Socialisation and enrichment: notes, the plan, and import/export. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../cdhub/soc-plan.js');
const Photo = require('../cdhub/staff/lib/evidence-photo.js');

const TODAY = '2026-04-20';
const TYPES = [
  { id: 'cty-soc', type_key: 'socialisation', label: 'Socialisation', active: 'true', effective_from: '2020-01-01' },
  { id: 'cty-enr', type_key: 'enrichment', label: 'Enrichment', active: 'true', effective_from: '2020-01-01' },
  { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play', active: 'true', effective_from: '2020-01-01' },
  { id: 'cty-toy', type_key: 'toys', label: 'Toys', active: 'true', effective_from: '2020-01-01' }
];
const LITTERS = [{ id: 'lit-1', name: 'Litter of Dam A', dob: '2026-03-01' }];
const DOGS = [{ id: 'pup-1', name: 'Pup A', litter_id: 'lit-1', dob: '2026-03-01' }, { id: 'pup-2', name: 'Pup B', litter_id: 'lit-1', dob: '2026-03-01' }];

function ctx(extra) {
  return Object.assign({ today: TODAY, litters: LITTERS, dogs: DOGS, pups: DOGS, types: TYPES, logs: [], rules: [], files: [], links: [] }, extra);
}

test('an existing plain note stays a note, and chips are only what was chosen', () => {
  const plain = 'Done on the day, handling and a short crate time';
  assert.deepEqual(S.parseNote(plain), { goals: [], text: plain, reaction: '' });
  assert.equal(S.encodeNote([], '', ''), '');
  assert.equal(S.encodeNote(['SG1', 'SG3'], 'Gentle handling', ''), 'SG1 SG3 | Gentle handling');
  assert.deepEqual(S.parseNote('SG1 SG3 | Gentle handling'), { goals: ['SG1', 'SG3'], text: 'Gentle handling', reaction: '' });
  assert.equal(S.encodeNote(['SG1', 'nope', 'SG1'], '  hi\n', 'Confident'), 'SG1 | hi | reaction: confident');
  assert.equal(S.parseNote('SG1 | hi | reaction: confident').reaction, 'confident');
  const html = S.optionalHtml((s) => String(s), 'socialisation');
  assert.match(html, /What we did \(optional\)/);
  assert.match(html, /data-soc-goal="SG1"/);
  assert.match(html, />Physical skills</);
  assert.doesNotMatch(html, />SG\d</);
  assert.equal(html.indexOf('value='), -1);
  assert.equal(S.optionalHtml((s) => s, 'feeding'), '');
});

test('a photo is offered for socialisation and enrichment even when the row says none', () => {
  assert.equal(Photo.evidenceMode({ type_key: 'socialisation', evidence: 'none' }), 'optional');
  assert.equal(Photo.evidenceMode({ type_key: 'enrichment', evidence: '' }), 'optional');
  assert.equal(Photo.evidenceMode({ type_key: 'bowls', evidence: 'none' }), '');
  assert.equal(Photo.evidenceMode({ type_key: 'socialisation', evidence: 'required' }), 'required');
});

test('the suggested plan follows the Welsh ages and each week fits in one setting', () => {
  const weeks = S.planWeeks([], TODAY);
  function line(from, code) { return weeks.some((w) => w.items.some((it) => it.from === from && it.goals.indexOf(code) >= 0 && it.source === 'welsh')); }
  assert.equal(line(14, 'SG3'), true);
  assert.equal(line(21, 'SG1'), true);
  assert.equal(line(42, 'EG2'), true);
  weeks.forEach((w) => {
    assert.ok(w.value.length <= 500, 'week ' + w.week + ' is ' + w.value.length);
    assert.deepEqual(S.parseWeekValue(w.value).map((it) => it.activity), w.items.map((it) => it.activity));
  });
  const saved = S.planWeeks([{ rule_key: 'soc.plan.w2', value: '14-20|SG3|Only the noise|added', effective_from: '2026-01-01' }], TODAY);
  assert.deepEqual(saved[2].items.map((it) => it.activity), ['Only the noise']);
  assert.equal(saved[3].saved, false);
});

test('age is days and weeks from the birth date, and a passed goal with no record is overdue', () => {
  assert.deepEqual(S.ageOn('2026-03-01', '2026-03-01'), { days: 0, weeks: 0 });
  assert.deepEqual(S.ageOn('2026-03-01', '2026-04-12'), { days: 42, weeks: 6 });
  assert.equal(S.ageOn('', '2026-04-12'), null);
  const gap = S.gapFor(LITTERS[0], DOGS, [], TYPES, [], TODAY);
  const noise = gap.lines.filter((l) => l.from === 14 && l.goals.indexOf('SG3') >= 0)[0];
  const people = gap.lines.filter((l) => l.from === 21 && l.source === 'welsh')[0];
  const exercise = gap.lines.filter((l) => l.goals.indexOf('EG2') >= 0)[0];
  assert.equal(noise.state, 'overdue');
  assert.equal(people.state, 'overdue');
  assert.equal(exercise.state, 'overdue');
  const noted = [{ id: 'c1', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-03-16T12:00:00.000Z', note: 'SG3 | Hoover in the next room' }];
  const again = S.gapFor(LITTERS[0], DOGS, noted, TYPES, [], TODAY);
  assert.equal(again.lines.filter((l) => l.from === 14 && l.goals.indexOf('SG3') >= 0)[0].state, 'done');
  assert.equal(again.lines.filter((l) => l.from === 21 && l.goals.indexOf('SG3') >= 0)[0].state, 'overdue');
  const ex = [{ id: 'e1', check_type_id: 'cty-ex', outcome: 'ok', happened_at: '2026-04-14T09:00:00.000Z', note: '' }];
  assert.equal(S.gapFor(LITTERS[0], DOGS, ex, TYPES, [], TODAY).lines.filter((l) => l.goals.indexOf('EG2') >= 0)[0].state, 'done');
  const home = S.homeLines(ctx({ logs: [] }));
  assert.equal(home[0].tone, '');
  assert.match(home[0].title, /overdue/);
  const young = S.gapFor({ id: 'lit-2', name: 'New', dob: '2026-04-18' }, [], [], TYPES, [], TODAY);
  assert.equal(young.lines.filter((l) => l.from === 14)[0].state, 'later');
});

test('import skips a row already on file and never sends a name of its own', () => {
  const csv = S.templateCsv() + '2026-04-01,Litter of Dam A,,Pup A,,Gentle handling,SG1,Brush and voices,cautious\r\n2026-04-02,Litter of Dam A,,, ,Crate time,SG3,,\r\n';
  const first = S.previewImport(csv, ctx());
  assert.equal(first.bad.length, 0);
  assert.equal(first.ready.length, 2);
  assert.equal(first.skip.length, 0);
  const row = first.ready[0].fields;
  assert.equal(row.check_type_id, 'cty-soc');
  assert.equal(row.litter_id, 'lit-1');
  assert.equal(row.subject_id, 'pup-1');
  assert.equal(row.item, '[activity] Gentle handling');
  assert.equal(row.how_recorded, 'import');
  assert.equal(row.outcome, 'ok');
  assert.equal(row.note, 'SG1 | Brush and voices | reaction: cautious');
  assert.equal(row.taken_by, undefined);
  assert.equal(row.set_by, undefined);
  assert.equal(row.confirm_unusual, 'yes');
  const saved = Object.assign({ id: 'saved-1', taken_by: 'A Person', taken_at: row.happened_at }, row);
  const second = S.previewImport(csv, ctx({ logs: [saved] }));
  assert.equal(second.ready.length, 1);
  assert.equal(second.skip.length, 1);
  assert.equal(second.skip[0].why, 'Already on file.');
  const third = S.previewImport(csv, ctx({ logs: [saved, Object.assign({}, second.ready[0].fields, { id: 'saved-2' })] }));
  assert.equal(third.ready.length, 0);
  assert.equal(third.skip.length, 2);
});

test('import refuses a future date, a bad reaction, an unknown litter and a formula', () => {
  const csv = 'date,litter,activity,goal,note,reaction\r\n' +
    '2026-04-21,Litter of Dam A,Later,SG1,,\r\n' +
    '2026-04-01,Litter of Dam A,Handling,SG1,,terrified\r\n' +
    '2026-04-01,No such litter,Handling,SG1,,\r\n' +
    '2026-04-01,Litter of Dam A,=cmd,SG1,,\r\n' +
    '2026-04-01,Litter of Dam A,Both,SG1 EG1,,\r\n';
  const res = S.previewImport(csv, ctx());
  assert.equal(res.ready.length, 0);
  assert.equal(res.bad.length, 5);
  assert.match(res.bad[0].why, /future/);
  assert.match(res.bad[1].why, /Reaction/);
  assert.match(res.bad[2].why, /No match/);
  assert.match(res.bad[3].why, /=/);
  assert.match(res.bad[4].why, /not both/);
});

test('export lists the litter and the dog, keeps a plain note, and neutralises a formula', () => {
  const logs = [
    { id: 'd1', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-03-20T12:00:00.000Z', note: 'Done on the day', taken_by: 'A Person', how_recorded: 'tapped' },
    { id: 'a1', check_type_id: 'cty-soc', litter_id: 'lit-1', subject_id: 'pup-1', outcome: 'ok', happened_at: '2026-03-22T12:00:00.000Z', item: '[activity] =Gentle handling', note: 'SG1 | reaction: confident', taken_by: 'A Person', how_recorded: 'typed' },
    { id: 'o1', check_type_id: 'cty-soc', litter_id: 'lit-9', outcome: 'ok', happened_at: '2026-03-22T12:00:00.000Z', note: 'Other litter' }
  ];
  const text = S.exportCsv(ctx({ logs: logs }), { litter_id: 'lit-1' });
  assert.match(text, /^date,litter,litter_id,puppy,puppy_id,activity,goal,note,reaction,photo_url,video_url,filename,age_days,age_weeks,who,how\r\n/);
  assert.match(text, /Done on the day/);
  assert.match(text, /A Person/);
  assert.match(text, /' =Gentle handling|'=Gentle handling/);
  assert.doesNotMatch(text, /Other litter/);
  assert.match(text, /,19,2,/);   // 1 Mar to 20 Mar is 19 days, week 2
  const dog = S.exportCsv(ctx({ logs: logs }), { subject_id: 'pup-1' });
  assert.match(dog, /pup-1/);
  assert.doesNotMatch(dog, /Done on the day/);
  const rows = S.exportRows(ctx({ logs: logs }), { litter_id: 'lit-1' });
  const act = rows.filter((r) => r.puppy_id === 'pup-1')[0];
  assert.equal(act.goal, 'SG1');
  assert.equal(act.reaction, 'confident');
  assert.equal(act.note, '');
});

test('the inspector pack quotes the programme and does not invent a note or a photo', () => {
  const logs = [
    { id: 'd1', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-03-20T12:00:00.000Z', note: 'SG1 | Brush', taken_by: 'A Person', how_recorded: 'tapped' },
    { id: 't1', check_type_id: 'cty-toy', outcome: 'ok', happened_at: '2026-03-21T08:00:00.000Z', note: '', how_recorded: 'tapped' }
  ];
  const files = [{ id: 'file-1', name: 'pups.jpg', mime: 'image/jpeg', drive_file_id: 'drive-photo-1' }];
  const links = [{ from_table: 'check_log', from_id: 'd1', role: 'evidence', to_table: 'files', to_id: 'file-1', from_date: '2026-03-20' }];
  const model = S.packModel(LITTERS[0], DOGS, ctx({ logs: logs, files: files, links: links }));
  assert.equal(model.daily.length, 1);
  assert.equal(model.daily[0].note.text, 'Brush');
  assert.equal(model.toys.length, 1);
  assert.equal(model.photos.length, 1);
  const html = S.packHtml(model);
  assert.match(html, /handled by vets/);
  assert.match(html, /Brush/);
  assert.match(html, /pups.jpg/);
  assert.doesNotMatch(html, /confident|cautious|worried/);
  const home = S.goHome(DOGS[0], LITTERS[0], ctx({ logs: logs }));
  assert.ok(home.goals.SG1);
  assert.equal(home.goals.SG4, undefined);
  assert.match(S.goHomeHtml(home), /No record/);
});

test('a reaction with no goal chips is kept, and a different note is a new row', () => {
  assert.deepEqual(S.parseNote('Brush | reaction: cautious'), { goals: [], text: 'Brush', reaction: 'cautious' });
  const csv = 'date,litter,activity,goal,note,reaction\r\n' +
    '2026-04-01,Litter of Dam A,Handling,,Morning brush,cautious\r\n' +
    '2026-04-01,Litter of Dam A,Handling,,Afternoon brush,cautious\r\n';
  const first = S.previewImport(csv, ctx());
  assert.equal(first.ready.length, 2);
  assert.equal(first.ready[0].fields.note, 'Morning brush | reaction: cautious');
  const saved = Object.assign({ id: 'n1' }, first.ready[0].fields);
  const again = S.previewImport(csv, ctx({ logs: [saved] }));
  assert.equal(again.skip.length, 1);
  assert.equal(again.ready.length, 1);
  assert.match(again.ready[0].fields.note, /Afternoon brush/);
});

test('a goal named on a later note counts, and a line done in its week stays done', () => {
  const logs = [
    { id: 'd1', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-03-16T12:00:00.000Z', note: 'Done on the day' },
    { id: 'n1', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'note', note_for_id: 'd1', happened_at: '2026-03-16T18:00:00.000Z', note: 'SG3 | Hoover' },
    { id: 'd2', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-03-29T12:00:00.000Z', note: 'SG3 | Crate' }
  ];
  const gap = S.gapFor(LITTERS[0], DOGS, logs, TYPES, [], TODAY);
  assert.equal(gap.lines.filter((l) => l.from === 14 && l.goals.indexOf('SG3') >= 0)[0].state, 'done');
  const week4 = gap.lines.filter((l) => l.from === 28 && l.goals.indexOf('SG3') >= 0)[0];
  assert.equal(week4.state, 'done');
  const ex = [{ id: 'e2', check_type_id: 'cty-ex', outcome: 'ok', happened_at: '2026-04-20T09:00:00.000Z' }];
  assert.equal(S.gapFor(LITTERS[0], DOGS, ex, TYPES, [], TODAY).lines.filter((l) => l.goals.indexOf('EG2') >= 0)[0].state, 'late');
});

test('a puppy activity needs its own litter, and the litter export includes site exercise', () => {
  assert.match(S.activityFields({ types: TYPES, kind: 'puppy', activity: 'Crate', date: TODAY, today: TODAY }).error, /birth group/);
  const mismatch = S.activityFields({
    types: TYPES, kind: 'puppy', activity: 'Crate', date: TODAY, today: TODAY,
    litter_id: 'lit-1', subject_id: 'pup-x', dogs: [{ id: 'pup-x', name: 'Other', litter_id: 'lit-9' }]
  });
  assert.match(mismatch.error, /not in this birth group/);
  const adult = S.activityFields({
    types: TYPES, kind: 'puppy', activity: 'Crate', date: TODAY, today: TODAY,
    litter_id: 'lit-1', subject_id: 'dog-m', dogs: [{ id: 'dog-m', name: 'Marble', litter_id: '' }]
  });
  assert.match(adult.error, /not in this birth group/);
  const otherDog = { id: 'e9', check_type_id: 'cty-ex', subject_id: 'dog-m', outcome: 'ok', happened_at: '2026-04-14T09:00:00.000Z', how_recorded: 'tapped' };
  assert.doesNotMatch(S.exportCsv(ctx({ logs: [otherDog], dogs: DOGS.concat([{ id: 'dog-m', name: 'Marble', litter_id: '' }]) }), { litter_id: 'lit-1' }), /exercise_all/);
  const text = S.exportCsv(ctx({ logs: [{ id: 'e1', check_type_id: 'cty-ex', outcome: 'ok', happened_at: '2026-04-14T09:00:00.000Z', note: '', how_recorded: 'site_tap' }] }), { litter_id: 'lit-1' });
  assert.match(text, /exercise_all/);
  const early = { id: 'e0', check_type_id: 'cty-ex', outcome: 'ok', happened_at: '2026-02-01T09:00:00.000Z', how_recorded: 'site_tap' };
  assert.doesNotMatch(S.exportCsv(ctx({ logs: [early] }), { litter_id: 'lit-1' }), /exercise_all/);
});

test('a record just after midnight London time keeps the London day', () => {
  const rows = S.exportRows(ctx({ logs: [{ id: 'z', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-06-15T23:30:00.000Z', note: 'Night' }] }), { litter_id: 'lit-1' });
  assert.equal(rows[0].date, '2026-06-16');
});

test('a photo date comes from the file or its name, and is never guessed', () => {
  assert.equal(S.dateFromName('pups-2026-03-16.jpg').date, '2026-03-16');
  assert.equal(S.dateFromName('IMG_20260316_120000.jpg').date, '2026-03-16');
  assert.equal(S.dateFromName('16-03-2026-play.jpg').date, '2026-03-16');
  assert.equal(S.dateFromName('03-16-2026-play.jpg').date, '2026-03-16');
  assert.equal(S.dateFromName('01-02-2026-play.jpg').ambiguous, true);
  assert.equal(S.dateFromName('01-02-2026-play.jpg').date, '');
  assert.equal(S.dateFromName('no-date.jpg').date, '');
  var exif = [0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x1B, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  '2026:03:16 10:00:00'.split('').forEach((c) => exif.push(c.charCodeAt(0)));
  assert.equal(S.dateFromExif(exif), '2026-03-16');
  assert.equal(S.dateFromExif([0xFF, 0xD8, 0xFF, 0xD9]), '');
  const draft = S.judgeDraft({ name: 'no-date.jpg', note: '', date: '' }, ctx());
  assert.equal(draft.state, 'bad');
  assert.match(draft.why, /date/i);
  assert.equal(draft.fields, undefined);
});

test('a sheet can attach a photo or video link, and a second run skips it', () => {
  const header = 'date,litter,activity,goal,note,reaction,photo_url,video_url,filename\r\n';
  const row = '2026-04-01,Litter of Dam A,Handling,SG1,Brush,cautious,https://drive.google.com/file/d/abc123/view,https://share.puppyclassroom.com/v/clip1,brush.jpg\r\n';
  const bad = S.previewImport(header + '2026-04-01,Litter of Dam A,Handling,SG1,Brush,,http://example.com/a.jpg,,\r\n', ctx());
  assert.match(bad.bad[0].why, /https/);
  const first = S.previewImport(header + row, ctx());
  assert.equal(first.ready.length, 1);
  assert.equal(first.ready[0].media.length, 2);
  assert.equal(S.driveId(first.ready[0].media[0].url), 'abc123');
  const saved = Object.assign({ id: 'row-1' }, first.ready[0].fields);
  const files = [{ id: 'file-9', url: 'https://drive.google.com/file/d/abc123/view', name: 'brush.jpg' }, { id: 'file-8', url: 'https://share.puppyclassroom.com/v/clip1', name: 'video' }];
  const links = [
    { from_id: 'row-1', to_id: 'file-9', role: 'evidence' },
    { from_id: 'row-1', to_id: 'file-8', role: 'evidence' }
  ];
  const again = S.previewImport(header + row, ctx({ logs: [saved], files: files, links: links }));
  assert.equal(again.ready.length, 0);
  assert.equal(again.skip.length, 1);
  const extra = S.previewImport(header + row.replace('clip1', 'clip2'), ctx({ logs: [saved], files: files, links: links }));
  assert.equal(extra.ready.length, 1);
  assert.equal(extra.ready[0].linkOnly, true);
  const namedLink = S.previewImport(header + row, ctx({ filesByName: {} }));
  assert.equal(namedLink.ready.length, 1);
  const missingFile = S.previewImport(header + '2026-04-01,Litter of Dam A,Handling,SG1,Brush,, , ,missing.jpg\r\n', ctx({ filesByName: {} }));
  assert.match(missingFile.bad[0].why, /No added file/);
  const out = S.exportCsv(ctx({ logs: [saved], files: files, links: links }), { litter_id: 'lit-1' });
  assert.match(out, /https:\/\/drive\.google\.com\/file\/d\/abc123\/view/);
  assert.match(out, /clip1/);
});

test('a puppy photo stays socialisation, and an adult photo can use an enrichment goal', () => {
  const pup = S.judgeDraft({ date: '2026-04-01', subject_id: 'pup-1', note: 'Brush', goals: [] }, ctx());
  assert.equal(pup.state, 'ready');
  assert.equal(pup.fields.check_type_id, 'cty-soc');
  assert.equal(pup.fields.litter_id, 'lit-1');
  assert.equal(pup.fields.how_recorded, 'import');
  const adult = S.judgeDraft({ date: '2026-04-01', subject_id: 'dog-m', note: 'Puzzle feeder', goals: ['EG1'] }, ctx({ dogs: DOGS.concat([{ id: 'dog-m', name: 'Marble', litter_id: '' }]) }));
  assert.equal(adult.state, 'ready');
  assert.equal(adult.fields.check_type_id, 'cty-enr');
  assert.equal(adult.fields.litter_id, undefined);
  const bornHere = S.judgeDraft({ date: '2026-04-01', subject_id: 'dog-m', note: 'Puzzle feeder', goals: ['EG1'] }, ctx({ dogs: [{ id: 'dog-m', name: 'Marble', litter_id: 'lit-1', puppy: false }] }));
  assert.equal(bornHere.state, 'ready');
  assert.equal(bornHere.fields.check_type_id, 'cty-enr');
  assert.equal(bornHere.fields.litter_id, undefined);
  const sheet = 'date,litter,activity,goal,note\r\n2026-04-12,Litter of Dam A,Yard time,EG2,Yard time\r\n';
  const eg = S.previewImport(sheet, ctx());
  assert.equal(eg.ready[0].fields.check_type_id, 'cty-soc');
  assert.equal(eg.ready[0].fields.litter_id, 'lit-1');
  const savedEg = Object.assign({ id: 'eg-1' }, eg.ready[0].fields);
  const rerun = S.previewImport(sheet, ctx({ logs: [savedEg] }));
  assert.equal(rerun.ready.length, 0);
  assert.equal(rerun.skip.length, 1);
  const adultSheet = 'date,puppy,activity,goal,note\r\n2026-04-01,Marble,Puzzle feeder,EG1,Puzzle feeder\r\n';
  const named = S.previewImport(adultSheet, ctx({ dogs: [{ id: 'dog-m', name: 'Marble', litter_id: 'lit-1', puppy: false }] }));
  assert.equal(named.bad.length, 0);
  assert.equal(named.ready[0].fields.check_type_id, 'cty-enr');
  assert.equal(named.ready[0].fields.subject_id, 'dog-m');
  assert.equal(named.ready[0].fields.litter_id, undefined);
  const folder = S.judgeDraft({ date: '2026-04-01', subject_id: 'dog-m', litter_id: 'lit-1', note: 'Puzzle feeder', goals: ['EG1'] }, ctx({ dogs: [{ id: 'dog-m', name: 'Marble', litter_id: 'lit-1', puppy: false }] }));
  assert.equal(folder.state, 'ready');
  assert.equal(folder.fields.check_type_id, 'cty-enr');
  assert.equal(folder.fields.litter_id, undefined);
  const againPhoto = S.judgeDraft({
    date: '2026-04-01', subject_id: 'dog-m', note: 'Puzzle feeder', goals: ['EG1'], name: 'IMG_0001.jpg', local: true
  }, ctx({
    dogs: [{ id: 'dog-m', name: 'Marble', litter_id: 'lit-1', puppy: false }],
    logs: [Object.assign({ id: 'en-1' }, bornHere.fields)],
    files: [{ id: 'old', name: 'IMG_0001.jpg' }, { id: 'mine', name: 'IMG_0001.jpg' }],
    links: [{ from_id: 'other', to_id: 'old', role: 'evidence' }, { from_id: 'en-1', to_id: 'mine', role: 'evidence' }]
  }));
  assert.equal(againPhoto.state, 'skip');
  const yard = S.judgeDraft({ date: '2026-04-12', litter_id: 'lit-1', note: 'Yard time', goals: ['EG2'] }, ctx());
  assert.equal(yard.state, 'ready');
  assert.equal(yard.fields.check_type_id, 'cty-soc');
  assert.equal(yard.fields.litter_id, 'lit-1');
  const video = S.exportCsv(ctx({
    logs: [{ id: 'row-v', check_type_id: 'cty-soc', litter_id: 'lit-1', outcome: 'ok', happened_at: '2026-04-12T12:00:00.000Z', item: '[activity] Yard', note: 'EG2 | Yard time' }],
    files: [{ id: 'file-v', url: 'https://drive.google.com/file/d/vid1/view', name: 'play.mp4' }],
    links: [{ from_id: 'row-v', to_id: 'file-v', role: 'evidence' }]
  }), { litter_id: 'lit-1' });
  const line = video.split('\r\n').filter((l) => l.indexOf('vid1') >= 0)[0].split(',');
  assert.equal(line[9], '');
  assert.equal(line[10], 'https://drive.google.com/file/d/vid1/view');
  assert.equal(line[11], 'play.mp4');
});

test('Drive folders suggest one dog, and a photo with no description is not ready', () => {
  const dogs = DOGS.concat([{ id: 'dog-m', name: 'Marble', litter_id: '' }]);
  assert.equal(S.suggestFromFolder('Marble_Social', dogs).id, 'dog-m');
  assert.equal(S.suggestFromFolder('Marble_Social', [{ id: 'dog-m', name: 'Marble', litter_id: 'lit-1', puppy: false }]).litter_id, '');
  assert.equal(S.suggestFromFolder('Puppies_Social', dogs).id, '');
  assert.equal(S.suggestFromFolder('Twins_Social', [{ id: 'a', name: 'Twins' }, { id: 'b', name: 'Twins' }]).id, '');
  const drafts = S.draftsFromDrive([
    { id: 'p1', name: 'no-date.jpg', mime: 'image/jpeg', folder: 'Puppies_Social' },
    { id: 'p2', name: 'IMG_20260316.jpg', mime: 'image/jpeg', folder: 'Marble_Social', capture: '' }
  ], ctx({ dogs: dogs }));
  assert.equal(drafts[0].date, '');
  assert.equal(drafts[0].subject_id, '');
  assert.equal(drafts[0].note, '');
  assert.equal(drafts[1].date, '2026-03-16');
  assert.equal(drafts[1].subject_id, 'dog-m');
  const judged = S.judgeDraft(drafts[1], ctx({ dogs: dogs }));
  assert.equal(judged.state, 'bad');
  assert.match(judged.why, /what this shows/i);
  assert.match(S.limitWords(1500000), /1\.3 MB/);
  assert.match(S.sizeProblem(2000000, 0), /1\.3 MB/);
});

test('logging an activity builds one new row and leaves the tick fields alone', () => {
  const built = S.activityFields({ types: TYPES, kind: 'puppy', activity: 'Crate time', goals: ['SG3'], note: 'Ten minutes', date: TODAY, today: TODAY, now: '2026-04-20T15:00:00.000Z', litter_id: 'lit-1' });
  assert.equal(built.fields.item, '[activity] Crate time');
  assert.equal(built.fields.how_recorded, 'typed');
  assert.equal(built.fields.litter_id, 'lit-1');
  assert.equal(built.fields.taken_by, undefined);
  assert.equal(built.fields.note, 'SG3 | Ten minutes');
  assert.match(S.activityFields({ types: TYPES, kind: 'puppy', activity: '', date: TODAY, today: TODAY }).error, /Nothing was saved/);
});

/* Review fixes on the lazy-load follow-up (16 Dec 2026) */
test('a plan activity is not the job\'s last tick on Compliance @regression', () => {
  const V = require('../cdhub/jobs-view.js');
  const types = [{ id: 'cty-soc', type_key: 'socialisation', label: 'Socialisation', target: 'none', active: 'true', effective_from: '2026-01-01', every_days: '1' }];
  const logs = [
    { id: 'a', check_type_id: 'cty-soc', outcome: 'ok', happened_at: '2026-12-14T10:00:00Z' },
    { id: 'b', check_type_id: 'cty-soc', item: '[activity] Car ride', outcome: 'ok', happened_at: '2026-12-16T10:00:00Z' }
  ];
  const rows = V.summary({ types, logs, today: '2026-12-16', areas: [], dogs: [], litters: [] });
  assert.equal(rows[0].last_done, '2026-12-14');
});

test('the optional box adds to a note already typed for the job, never replaces it @regression', () => {
  const box = {
    querySelector: (q) => (q === '[data-soc-note]' ? { value: 'Car ride' } : null),
    querySelectorAll: () => [{ getAttribute: () => 'SG1' }]
  };
  const root = { querySelector: (q) => (q === '[data-soc-box]' ? box : null) };
  assert.equal(S.readBox(root, 'Ate well'), 'SG1 | Car ride \u00b7 Ate well');
  assert.equal(S.readBox(root, ''), 'SG1 | Car ride');
  assert.equal(S.readBox({ querySelector: () => null }, 'Ate well'), '');   // no box: the caller keeps its own note
});
