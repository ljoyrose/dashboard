// Save script automatic publish: every step against a pretend Google (no network, no real ids).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publish, repoFiles, mergeContent } from '../publish.mjs';

const ENV = { GAS_CLIENT_ID: 'cid', GAS_CLIENT_SECRET: 'csec', GAS_REFRESH_TOKEN: 'rtok', GAS_SCRIPT_ID: 'SCRIPT1', GAS_DEPLOYMENT_ID: 'DEP1', GAS_STATUS_URL: 'https://example.test/exec' };

function repoDir(version = '1.4.0') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gas-'));
  fs.writeFileSync(path.join(d, 'Config.gs'), "var BLD = {\n  VERSION: '" + version + "',\n};\n");
  fs.writeFileSync(path.join(d, 'Web.gs'), 'function doGet() {}\n');
  fs.writeFileSync(path.join(d, 'ApprovePage.html'), '<p>approve</p>\n');
  fs.writeFileSync(path.join(d, 'appsscript.json'), '{"timeZone":"Europe/London"}\n');
  fs.writeFileSync(path.join(d, 'README.md'), 'not a script file\n');
  return d;
}

/** A pretend Google: records every call; liveFiles is the project as it is; served is what ?status=1 reports. */
function google({ liveFiles = [{ name: 'Config', type: 'SERVER_JS', source: 'old' }, { name: 'Extra', type: 'SERVER_JS', source: 'kept' }], served = (s) => s.deployed === s.newVersion ? '1.4.0' : '1.3.0', previous = 7 } = {}) {
  const s = { calls: [], deployed: previous, newVersion: previous + 1, uploaded: null };
  const res = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  s.fetch = async (url, opts = {}) => {
    const m = (opts.method || 'GET') + ' ' + url.replace('https://script.googleapis.com/v1/projects/', 'API/');
    s.calls.push(m);
    if (url.startsWith('https://oauth2.googleapis.com/token')) return res(200, { access_token: 'at' });
    if (m === 'GET API/SCRIPT1/content') return res(200, { files: liveFiles });
    if (m === 'PUT API/SCRIPT1/content') { s.uploaded = JSON.parse(opts.body).files; return res(200, {}); }
    if (m === 'POST API/SCRIPT1/versions') return res(200, { versionNumber: s.newVersion });
    if (m === 'GET API/SCRIPT1/deployments/DEP1') return res(200, { deploymentConfig: { versionNumber: s.deployed, manifestFileName: 'appsscript' } });
    if (m === 'PUT API/SCRIPT1/deployments/DEP1') { s.deployed = JSON.parse(opts.body).deploymentConfig.versionNumber; return res(200, {}); }
    if (url.startsWith('https://example.test/exec?status=1')) return res(200, { ok: true, version: served(s) });
    return res(404, {});
  };
  return s;
}
const run = (g, extra = {}) => publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), sha: 'abc123', wait: async () => {}, statusTries: 2, ...extra });

test('publishes: upload, new version, the SAME deployment moved to it, then the status check @regression', async () => {
  const g = google();
  const r = await run(g);
  assert.equal(r.status, 'published');
  assert.equal(g.deployed, 8);
  const writes = g.calls.filter((c) => !c.startsWith('GET') && !c.includes('oauth2'));
  assert.deepEqual(writes, ['PUT API/SCRIPT1/content', 'POST API/SCRIPT1/versions', 'PUT API/SCRIPT1/deployments/DEP1']);
  assert.ok(!g.calls.some((c) => c === 'POST API/SCRIPT1/deployments'), 'never makes a new deployment');
});

test('every .gs, .html and appsscript.json goes up; a live file the repo does not have is kept', async () => {
  const g = google();
  await run(g);
  const names = g.uploaded.map((f) => f.type + ':' + f.name).sort();
  assert.deepEqual(names, ['HTML:ApprovePage', 'JSON:appsscript', 'SERVER_JS:Config', 'SERVER_JS:Extra', 'SERVER_JS:Web']);
  assert.equal(g.uploaded.find((f) => f.name === 'Extra').source, 'kept');
  assert.match(g.uploaded.find((f) => f.name === 'Config').source, /1\.4\.0/);
});

test('a wrong VERSION after the publish rolls the deployment back and fails @regression', async () => {
  const g = google({ served: () => '1.3.0' });
  await assert.rejects(run(g), /expected VERSION 1\.4\.0, saw 1\.3\.0/);
  assert.equal(g.deployed, 7, 'back on the version it had before');
});

test('an unreadable status also rolls back and fails', async () => {
  const g = google({ served: () => '' });
  await assert.rejects(run(g), /saw nothing/);
  assert.equal(g.deployed, 7);
});

test('already published: no upload, no version, no deployment change', async () => {
  const d = repoDir();
  const files = repoFiles(d);
  const g = google({ liveFiles: files, served: () => '1.4.0' });
  const r = await publish({ env: ENV, fetchFn: g.fetch, dir: d, sha: 'abc', wait: async () => {}, statusTries: 2 });
  assert.equal(r.status, 'unchanged');
  assert.ok(!g.calls.some((c) => c.startsWith('PUT') || c.startsWith('POST API')));
});

test('dry run reads only and changes nothing', async () => {
  const g = google();
  const r = await run(g, { dryRun: true });
  assert.equal(r.status, 'dry-run');
  assert.ok(!g.calls.some((c) => c.startsWith('PUT') || c.startsWith('POST API')));
});

test('a missing secret stops before any call, and no secret value appears in the log', async () => {
  const g = google(), lines = [];
  await assert.rejects(publish({ env: { ...ENV, GAS_REFRESH_TOKEN: '' }, fetchFn: g.fetch, dir: repoDir(), log: (s) => lines.push(s) }), /Missing secrets: GAS_REFRESH_TOKEN/);
  assert.equal(g.calls.length, 0);
  const g2 = google();
  await publish({ env: ENV, fetchFn: g2.fetch, dir: repoDir(), sha: 'abc', wait: async () => {}, statusTries: 2, log: (s) => lines.push(s) });
  const all = lines.join('\n');
  for (const k of ['GAS_CLIENT_SECRET', 'GAS_REFRESH_TOKEN', 'GAS_SCRIPT_ID', 'GAS_DEPLOYMENT_ID', 'GAS_STATUS_URL']) assert.ok(!all.includes(ENV[k]), k + ' must not be logged');
});

test('mergeContent keeps files by type and name', () => {
  const m = mergeContent([{ name: 'A', type: 'SERVER_JS', source: '1' }, { name: 'A', type: 'HTML', source: 'h' }], [{ name: 'A', type: 'SERVER_JS', source: '2' }]);
  assert.deepEqual(m.kept, ['A']);
  assert.equal(m.files.find((f) => f.type === 'SERVER_JS').source, '2');
});
