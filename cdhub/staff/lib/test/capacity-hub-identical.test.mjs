// The hub's licence and compliance audit must read exactly as before when no species words are passed. Every capacity
// answer over the invented cdhub-27 rows and a grid of invented mixes is hashed; the hash was taken from the file before
// the words argument existed. With words, only the general count words change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const C = createRequire(import.meta.url)('../capacity.js');
const DIR = new URL('../../../../tests/fixtures/cdhub-27/', import.meta.url);
const csv = (f) => { const [h, ...rows] = readFileSync(new URL(f, DIR), 'utf8').trim().split(/\r?\n/).map((l) => l.split(',')); return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] || '']))); };

function everyAnswer(words) {
  const cap = csv('BLD-area_capacity.csv'), areas = csv('BLD-area.csv'), subj = csv('BLD-subject.csv'), occ = csv('BLD-occupancy.csv'), rules = csv('BLD-breeding_rule.csv');
  const ids = [...new Set(cap.map((r) => r.area_id))].concat(['ar-none']);
  const day = '2026-06-01', space = C.spaceRules(rules, day), out = [];
  const real = (aid) => occ.filter((o) => o.area_id === aid && !o.moved_out).map((o) => { const s = subj.find((x) => x.id === o.subject_id) || {}; return { id: s.id, size: s.size_band }; });
  const mixes = [[], ['small'], ['medium', 'medium', 'medium'], ['large', 'small'], ['', 'medium'], ['small', 'small', 'small', 'small', 'small'], ['large', 'large', 'large']]
    .map((m) => m.map((size, i) => ({ id: 'x' + i, size })));
  mixes.push([{ id: 'dam', size: 'medium' }, { id: 'p1', size: 'small', damId: 'dam' }, { id: 'p2', size: '', damId: 'dam' }]);
  ids.forEach((aid) => {
    const a = areas.find((x) => x.id === aid) || {};
    [real(aid)].concat(mixes).forEach((dogs) => ['free', 'limited', ''].forEach((access) => {
      const o = { areaId: aid, access, capacity: cap, dogs, date: day, words };
      out.push(C.check(o), C.check(Object.assign({}, o, { m2: a.area_value, space })));
      out.push(C.freePlaces(Object.assign({}, o, { add: { id: 'new', size: 'medium' } })));
      out.push(C.spaceNeed({ m2: a.area_value, unit: a.area_unit_id, space, access, dogs, words }));
    }));
  });
  out.push(C.audit(ids.map((aid) => ({ areaId: aid, access: '', dogs: real(aid), date: day, label: aid, words })), cap));
  return JSON.stringify(out);
}

test('no words: every capacity answer the hub audit uses is byte-identical to before @regression', () => {
  const s = everyAnswer(undefined);
  assert.equal(createHash('sha256').update(s).digest('hex'), '861c43d9dcdf625466f145ba5c1a5915e864986d60c91dbe3eada35ec8a1a9a1');
  assert.equal(everyAnswer({ one: 'dog', many: 'dogs' }), s);   // the dog site's own words give the same text
});

test('with words: only the general count words change; licence wording stays @regression', () => {
  const plain = everyAnswer(undefined), worded = everyAnswer({ one: 'wordx', many: 'wordys' });
  assert.notEqual(worded, plain);
  assert.equal(worded.replace(/wordys/g, 'dogs').replace(/wordx/g, 'dog'), plain);
  assert.match(plain, /bitch with litter|mum with pups|with litter/);   // licence wording present and untouched
  assert.match(worded, /bitch with litter|mum with pups|with litter/);
});
