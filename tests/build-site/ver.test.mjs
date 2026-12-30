import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const CODE = fs.readFileSync(new URL('../../ver.js', import.meta.url), 'utf8');
function load(scriptSrc) {
  const self = { location: new URL('https://site.example/cdhub/index.html'), document: { currentScript: scriptSrc == null ? null : { src: scriptSrc } } };
  vm.runInNewContext(CODE, { self, URL });
  return self.BLDVer;
}

test('stamped: own addresses, short or full, get the version; others are left as they are', () => {
  const V = load('https://site.example/ver.js?v=0123456789ab');
  assert.equal(V.v, '0123456789ab');
  assert.equal(V.src('meds-register.js'), 'meds-register.js?v=0123456789ab');
  assert.equal(V.src('../toolkit.js'), '../toolkit.js?v=0123456789ab');
  assert.equal(V.src('https://site.example/section-menu.js'), 'https://site.example/section-menu.js?v=0123456789ab');
  assert.equal(V.src('import-specs.json?x=1'), 'import-specs.json?x=1&v=0123456789ab');
  for (const p of ['https://accounts.google.com/gsi/client', '//cdn.example/x.js', 'data:text/javascript,1', 'blob:https://site.example/1', 'a.js?v=0123456789ab', '']) assert.equal(V.src(p), p, p);
});

test('not stamped, as in the repo and the tests, or a ver.js without a version: every address stays plain', () => {
  for (const s of ['https://site.example/ver.js', 'https://site.example/ver.js?v=12', null]) {
    const V = load(s);
    assert.equal(V.v, '');
    assert.equal(V.src('meds-register.js'), 'meds-register.js');
    assert.equal(V.src('https://site.example/x.js'), 'https://site.example/x.js');
  }
});
