// The detail header (4 Dec 2026): the subject as the heading, what is shown under it, Back in the same row; field labels in
// sentence case; dates in words. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DH = require('../detail-head.js');

test('label: a column name in sentence case', () => {
  assert.equal(DH.label('tested_on'), 'Tested on');
  assert.equal(DH.label('GRADE'), 'Grade');
  assert.equal(DH.label('  handling_finding '), 'Handling finding');
  assert.equal(DH.label(''), '');
});

test('dateText: "23 Feb 2023", nothing for no date', () => {
  assert.equal(DH.dateText('2023-02-23'), '23 Feb 2023');
  assert.equal(DH.dateText('2026-12-04T10:00:00Z'), '4 Dec 2026');
  assert.equal(DH.dateText(''), '');
  assert.equal(DH.dateText('not a date'), '');
});

test('html: Back, photo, the subject as the heading and what is shown, escaped', () => {
  const h = DH.html({ title: 'Dog <A>', sub: 'Elbows X-ray · edit result', back: { attrs: { 'data-x-back': '1' } }, photoId: 'drv-1', expectPhoto: true });
  assert.match(h, /^<div class="dhead" data-subject-head data-expect-photo>/);
  assert.match(h, /<button type="button" class="btn dhead-back" data-x-back="1">Back<\/button>/);
  assert.match(h, /<img class="dogphoto off" alt="" data-photo-id="drv-1"/);
  assert.match(h, /<h3 class="dhead-name" data-subject>Dog &lt;A&gt;<\/h3><p class="dhead-sub">Elbows X-ray · edit result<\/p>/);
  assert.doesNotMatch(DH.html({ title: 'Dog A' }), /dhead-pic|dhead-sub|data-expect-photo/);
});
