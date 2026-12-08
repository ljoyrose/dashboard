// The over-the-limit line in plain short words (4 Dec 2026, the owner: "many sentences are not needed"). Invented rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../capacity.js');

test('over the limit says what is there and what the room takes, in one short line', () => {
  const cap = ['small', 'medium', 'large'].map((b, i) => ({ area_id: 'r1', access_type: 'free', size_band: b, max_dogs: String(3 - i) }));
  const dogs = [1, 2, 3].map((n) => ({ id: 'm' + n, size: 'medium' }));
  const r = C.check({ areaId: 'r1', access: 'free', capacity: cap, dogs });
  assert.equal(r.status, 'over');
  assert.match(r.message, /^Over the limit: .+\. Takes .+\.$/);
  assert.doesNotMatch(r.message, /one or the other|largest size here/);
  assert.ok(r.message.split(/\s+/).length <= 16, r.message);
});
