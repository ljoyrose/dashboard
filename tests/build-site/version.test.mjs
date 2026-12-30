import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { versionHtml, versionSite, commitId, own, stampWorker } from '../../tools/build-site/version.mjs';

const V = 'abcdef012345';

test('own script and style addresses get the version; outside, the service worker, the manifest and others do not', () => {
  for (const a of ['a.js', '../toolkit.js', 'staff/lib/x.js', '/house.css', 'tokens.css']) assert.equal(own(a), true, a);
  for (const a of ['https://accounts.google.com/gsi/client', '//cdn.example/x.js', 'sw.js', '../sw.js', 'manifest.webmanifest', 'icon.svg', 'a.js?v=1', 'data:text/css,', '#main', '']) assert.equal(own(a), false, a);
});

test('a page: every own script and style tag is versioned, the rest left exactly as it was', () => {
  const html = '<link rel="stylesheet" href="../house.css"><link rel="manifest" href="../manifest.webmanifest"><script src="https://accounts.google.com/gsi/client"></script><script src=\'app.js\' defer></script><a href="page.js">x</a><p>src="note.js"</p>';
  const r = versionHtml(html, V, () => true);
  assert.equal(r.n, 2);
  assert.ok(r.html.includes('href="../house.css?v=' + V + '"'));
  assert.ok(r.html.includes("src='app.js?v=" + V + "' defer"));
  assert.ok(r.html.includes('href="../manifest.webmanifest"'));
  assert.ok(r.html.includes('src="https://accounts.google.com/gsi/client"'));
  assert.ok(r.html.includes('<a href="page.js">'));
  assert.ok(r.html.includes('<p>src="note.js"</p>'));
  assert.deepEqual(versionHtml(r.html, V, () => true).n, 0);
});

test('a site folder: every own address named in a page is versioned and exists; a missing one stops the build', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-'));
  fs.mkdirSync(path.join(root, 'cdhub'));
  fs.writeFileSync(path.join(root, 'house.css'), '');
  fs.writeFileSync(path.join(root, 'cdhub', 'a.js'), '');
  fs.writeFileSync(path.join(root, 'cdhub', 'index.html'), '<link rel="stylesheet" href="../house.css"><script src="a.js"></script><script src="../sw.js"></script>');
  assert.equal(versionSite(root, V), 2);
  const out = fs.readFileSync(path.join(root, 'cdhub', 'index.html'), 'utf8');
  assert.ok(out.includes('../house.css?v=' + V) && out.includes('a.js?v=' + V) && out.includes('src="../sw.js"'));
  assert.equal(versionSite(root, V), 0);
  fs.writeFileSync(path.join(root, 'cdhub', 'b.html'), '<script src="gone.js"></script>');
  assert.throws(() => versionSite(root, V), /gone\.js/);
});

test('the version is the first 12 of the commit the publish names; none stops the build', () => {
  assert.equal(commitId({ GITHUB_SHA: '2e7d12816d31aaaabbbbccccddddeeeeffff0000' }), '2e7d12816d31');
  assert.equal(commitId({ CF_PAGES_COMMIT_SHA: '0123456789abcdef0123' }), '0123456789ab');
  assert.throws(() => commitId({ GITHUB_SHA: 'not-a-commit' }));
});

test('the service worker kept-copy name gets the version, so every publish renews the kept copy; a missing or doubled name line stops the build', () => {
  const sw = "var CACHE = 'shell-v18'; // old note\nvar CACHE = 'shell-v41';\nvar SHELL = [];\n";
  const out = stampWorker(sw, V);
  assert.ok(out.includes("var CACHE = 'shell-v41-" + V + "';"));
  assert.ok(out.includes("var CACHE = 'shell-v18'; // old note"));
  assert.throws(() => stampWorker('var SHELL = [];', V), /found 0/);
  assert.throws(() => stampWorker("var CACHE = 'a';\nvar CACHE = 'b';\n", V), /found 2/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-sw-'));
  fs.writeFileSync(path.join(root, 'sw.js'), sw);
  fs.writeFileSync(path.join(root, 'a.js'), '');
  fs.writeFileSync(path.join(root, 'index.html'), '<script src="a.js"></script>');
  versionSite(root, V);
  assert.ok(fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes('shell-v41-' + V));
  fs.writeFileSync(path.join(root, 'sw.js'), 'var SHELL = [];');
  assert.throws(() => versionSite(root, V), /sw\.js/);
});
