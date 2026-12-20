// Save script automatic publish: every step against a pretend Google (no network, no real ids).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { warmAfterDeploy, publish, rollback, repoFiles, mergeContent, fileHash, hashMismatches, accessOf, versionNote, commitOf } from '../publish.mjs';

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
  const s = { calls: [], deployed: previous, newVersion: previous + 1, uploaded: null, owner: previous, access: 'ANYONE_ANONYMOUS', ownerAccess: 'MYSELF', versions: {} };
  const ep = (access, executeAs) => [{ entryPointType: 'WEB_APP', webApp: { url: 'https://example.test/exec', entryPointConfig: { access, executeAs } } }];
  const res = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  s.fetch = async (url, opts = {}) => {
    const m = (opts.method || 'GET') + ' ' + url.replace('https://script.googleapis.com/v1/projects/', 'API/');
    s.calls.push(m);
    if (url.startsWith('https://oauth2.googleapis.com/token')) return res(200, { access_token: 'at' });
    if (m === 'GET API/SCRIPT1/content') return res(200, { files: liveFiles });
    if (m === 'PUT API/SCRIPT1/content') { s.uploaded = JSON.parse(opts.body).files; return res(200, {}); }
    if (m === 'POST API/SCRIPT1/versions') { s.versionBody = JSON.parse(opts.body); s.versions[s.newVersion] = s.uploaded || liveFiles; return res(200, { versionNumber: s.newVersion }); }
    if (m.startsWith('GET API/SCRIPT1/content?versionNumber=')) { const n = Number(m.split('=')[1]); const f = s.versions[n]; return f ? res(200, { files: s.tamper ? s.tamper(f) : f }) : res(404, {}); }
    if (/^GET API\/SCRIPT1\/versions\/\d+$/.test(m)) { const n = Number(m.split('/').pop()); return n >= 1 && n <= s.newVersion ? res(200, { versionNumber: n }) : res(404, {}); }
    if (m === 'GET API/SCRIPT1/deployments/DEP1') return res(200, { deploymentConfig: { versionNumber: s.deployed, manifestFileName: 'appsscript' }, entryPoints: ep(s.accessAfterMove && s.deployed !== previous ? s.accessAfterMove : s.access, 'USER_DEPLOYING') });
    if (m === 'PUT API/SCRIPT1/deployments/DEP1') { s.deployed = JSON.parse(opts.body).deploymentConfig.versionNumber; return res(200, {}); }
    if (m === 'GET API/SCRIPT1/deployments/OWN1') return res(200, { deploymentConfig: { versionNumber: s.ownerReads ? s.ownerReads(s) : s.owner, manifestFileName: 'appsscript' }, entryPoints: ep(s.ownerAccessAfterMove && s.owner !== previous ? s.ownerAccessAfterMove : s.ownerAccess, 'USER_ACCESSING') });
    if (m === 'PUT API/SCRIPT1/deployments/OWN1') { if (s.ownerPutFails) return res(500, {}); s.owner = JSON.parse(opts.body).deploymentConfig.versionNumber; return res(200, {}); }
    if (url.startsWith('https://example.test/exec?status=1')) { s.lastServed = served(s); return res(200, { ok: true, version: s.lastServed }); }
    // 20 Dec 2026: the warm-up answer carries the VERSION that answered it (Admin.gs warmAfterDeploy_); warmSeq gives the
    // versions in turn (an old deployment answering first), else the version ?status=1 last served
    if (url.startsWith('https://example.test/exec?warm=deploy')) { if (s.warmThrows) throw new Error('network'); if (s.warmFailFirst) { s.warmFailFirst--; throw new Error('network'); } const v = s.warmSeq && s.warmSeq.length ? s.warmSeq.shift() : s.lastServed; return res(200, { ok: true, version: v, warm: s.warmAnswer || 'started' }); }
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

// The owner page deployment (optional GAS_OWNER_DEPLOYMENT_ID, 29 Nov 2026): moved with the web app, or both go back.
const OWN = { ...ENV, GAS_OWNER_DEPLOYMENT_ID: 'OWN1' };
const runOwner = (g, extra = {}) => publish({ env: OWN, fetchFn: g.fetch, dir: repoDir(), sha: 'abc123', wait: async () => {}, statusTries: 2, ...extra });

test('owner page deployment set: moved to the same new version after the status check, then read back @regression', async () => {
  const g = google();
  const r = await runOwner(g);
  assert.equal(r.status, 'published');
  assert.equal(g.deployed, 8);
  assert.equal(g.owner, 8);
  const writes = g.calls.filter((c) => !c.startsWith('GET') && !c.includes('oauth2'));
  assert.deepEqual(writes, ['PUT API/SCRIPT1/content', 'POST API/SCRIPT1/versions', 'PUT API/SCRIPT1/deployments/DEP1', 'PUT API/SCRIPT1/deployments/OWN1']);
  assert.ok(g.calls.lastIndexOf('GET API/SCRIPT1/deployments/OWN1') > g.calls.indexOf('PUT API/SCRIPT1/deployments/OWN1'), 'read back after the move');
});

test('owner page deployment unset: skipped, only the web app moves', async () => {
  const g = google(), lines = [];
  await run(g, { log: (t) => lines.push(t) });
  assert.ok(!g.calls.some((c) => c.includes('OWN1')));
  assert.match(lines.join('\n'), /No owner page deployment set/);
});

test('owner page move refused: both deployments back on the versions they had, and the run fails @regression', async () => {
  const g = google(); g.ownerPutFails = true;
  await assert.rejects(runOwner(g), /Owner page deployment failed/);
  assert.equal(g.deployed, 7, 'the web app is back too, so both run the same code');
  assert.equal(g.owner, 7);
});

test('owner page reads back the wrong version: both rolled back, and the run fails', async () => {
  const g = google(); g.ownerReads = (s) => (s.owner === 8 ? 7 : s.owner);
  await assert.rejects(runOwner(g), /says version 7, expected 8/);
  assert.equal(g.deployed, 7);
});

test('a wrong VERSION on the web app never touches the owner page deployment', async () => {
  const g = google({ served: () => '1.3.0' });
  await assert.rejects(runOwner(g), /expected VERSION 1\.4\.0/);
  assert.ok(!g.calls.includes('PUT API/SCRIPT1/deployments/OWN1'));
  assert.equal(g.owner, 7);
});

test('already published but the owner page is behind: only the owner page moves, to the live version', async () => {
  const d = repoDir();
  const g = google({ liveFiles: repoFiles(d), served: () => '1.4.0', previous: 9 });
  g.owner = 6;
  const r = await publish({ env: OWN, fetchFn: g.fetch, dir: d, sha: 'abc', wait: async () => {}, statusTries: 2 });
  assert.equal(r.status, 'unchanged');
  assert.equal(g.owner, 9);
  assert.equal(g.deployed, 9);
  assert.ok(!g.calls.some((c) => c === 'PUT API/SCRIPT1/content' || c === 'POST API/SCRIPT1/versions'));
});

test('the owner page id equal to the web-app id stops before any change, and the owner id is never logged', async () => {
  const g = google(), lines = [];
  await assert.rejects(publish({ env: { ...ENV, GAS_OWNER_DEPLOYMENT_ID: 'DEP1' }, fetchFn: g.fetch, dir: repoDir(), log: (t) => lines.push(t) }), /must be the owner page deployment/);
  assert.ok(!g.calls.some((c) => c.startsWith('PUT') || c.startsWith('POST API')));
  const g2 = google(), l2 = [];
  await runOwner(g2, { log: (t) => l2.push(t) });
  assert.ok(!l2.join('\n').includes('OWN1'), 'GAS_OWNER_DEPLOYMENT_ID must not be logged');
});

test('dry run with an owner page deployment reads only', async () => {
  const g = google(); g.owner = 5;
  const r = await runOwner(g, { dryRun: true });
  assert.equal(r.status, 'dry-run');
  assert.equal(r.ownerPrevious, 5);
  assert.ok(!g.calls.some((c) => c.startsWith('PUT') || c.startsWith('POST API')));
});

// 2 Dec 2026: hash read-back, unchanged access, the version note, the summary table and the hand rollback.
test('the new version is read back and every file must match by SHA-256 before any deployment moves @regression', async () => {
  const g = google(); g.tamper = (files) => files.map((f) => (f.name === 'Web' ? { ...f, source: f.source + '// changed\n' } : f));
  await assert.rejects(run(g), /does not match the repo \(SHA-256\) for: Web\. No deployment was moved/);
  assert.equal(g.deployed, 7);
  assert.ok(!g.calls.includes('PUT API/SCRIPT1/deployments/DEP1'));
});

test('a publish whose move changes who can open the web app is moved back and fails @regression', async () => {
  const g = google(); g.accessAfterMove = 'ANYONE';
  await assert.rejects(run(g), /Who can open the web-app deployment changed \(ANYONE_ANONYMOUS\/USER_DEPLOYING to ANYONE\/USER_DEPLOYING\)/);
  assert.equal(g.deployed, 7, 'back on the version it had');
});

test('an owner page move that changes who can open it puts both deployments back', async () => {
  const g = google(); g.ownerAccessAfterMove = 'ANYONE_ANONYMOUS';
  await assert.rejects(runOwner(g), /who can open the owner page changed/);
  assert.equal(g.owner, 7);
  assert.equal(g.deployed, 7);
});

test('the version note is the short commit then auto, and the summary lists every file hash', async () => {
  const g = google(), lines = [];
  await publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), sha: '0123456789abcdef', wait: async () => {}, statusTries: 2, log: (t) => lines.push(t) });
  assert.equal(g.versionBody.description, '01234567 auto');
  assert.equal(versionNote(''), 'manual auto');
  const all = lines.join('\n');
  assert.match(all, /\| Web\.gs \| `[0-9a-f]{64}` \|/);
  assert.match(all, /\| appsscript\.json \| `[0-9a-f]{64}` \|/);
  assert.match(all, /Version: 8/);
});

test('the manifest compares by meaning, so Google re-spacing it is not a change', () => {
  const a = { name: 'appsscript', type: 'JSON', source: '{"timeZone":"Europe/London","runtimeVersion":"V8"}' };
  const b = { name: 'appsscript', type: 'JSON', source: '{\n  "runtimeVersion": "V8",\n  "timeZone": "Europe/London"\n}' };
  assert.equal(fileHash(a), fileHash(b));
  assert.deepEqual(hashMismatches([b], [a]), []);
  assert.notEqual(fileHash({ name: 'W', type: 'SERVER_JS', source: 'a' }), fileHash({ name: 'W', type: 'SERVER_JS', source: 'a ' }));
});

test('accessOf reads Execute as and Who has access from the web-app entry point only', () => {
  assert.equal(accessOf({ entryPoints: [{ entryPointType: 'EXECUTION_API' }, { entryPointType: 'WEB_APP', webApp: { entryPointConfig: { access: 'MYSELF', executeAs: 'USER_ACCESSING' } } }] }), 'MYSELF/USER_ACCESSING');
  assert.equal(accessOf({}), '');
});

test('a deployment with no web-app entry point stops before any change', async () => {
  const g = google(); const f = g.fetch;
  g.fetch = async (url, opts) => { const r = await f(url, opts); if (url.endsWith('/deployments/DEP1') && !(opts && opts.method)) { const j = JSON.parse(await r.text()); delete j.entryPoints; return { ok: true, status: 200, text: async () => JSON.stringify(j) }; } return r; };
  await assert.rejects(run(g), /no web-app entry point/);
  assert.ok(!g.calls.some((c) => c.startsWith('PUT') || c.startsWith('POST API')));
});

test('rollback by hand moves only the web-app deployment to an existing earlier version, access checked @regression', async () => {
  const g = google(), lines = [];
  const r = await rollback({ env: OWN, fetchFn: g.fetch, version: '5', log: (t) => lines.push(t) });
  assert.equal(r.status, 'rolled-back');
  assert.equal(g.deployed, 5);
  assert.equal(g.owner, 7, 'the owner page is not touched');
  const writes = g.calls.filter((c) => !c.startsWith('GET') && !c.includes('oauth2'));
  assert.deepEqual(writes, ['PUT API/SCRIPT1/deployments/DEP1']);
  assert.match(lines.join('\n'), /from version 7 to 5/);
});

test('rollback refuses a version that is not a whole number or does not exist, and changes nothing', async () => {
  for (const bad of ['0', '-1', '3.5', 'abc', '1; rm', '']) {
    const g = google();
    await assert.rejects(rollback({ env: ENV, fetchFn: g.fetch, version: bad }), /whole number/);
    assert.equal(g.calls.length, 0);
  }
  const g = google();
  await assert.rejects(rollback({ env: ENV, fetchFn: g.fetch, version: '99' }), /Finding version 99 failed/);
  assert.ok(!g.calls.some((c) => c.startsWith('PUT')));
});

test('rollback whose move changes access is undone and fails', async () => {
  const g = google(); g.accessAfterMove = 'ANYONE';
  await assert.rejects(rollback({ env: ENV, fetchFn: g.fetch, version: '5' }), /Who can open the web-app deployment changed/);
  assert.equal(g.deployed, 7);
});

// 2 Dec 2026 (dry run 223): "Google sign-in failed (HTTP 401)" was printed, yet the Publish step and the run were green,
// because the step piped publish.mjs into tee and GitHub's default shell (bash -e, no pipefail) kept tee's exit code.
// The step's own script is run here exactly as GitHub runs it, with a publish that fails: the step must fail too.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
function publishStepScript() {
  const lines = fs.readFileSync(path.join(ROOT, '.github/workflows/script-publish.yml'), 'utf8').split('\n');
  const at = lines.findIndex((l) => /- name: Publish \(/.test(l));
  assert.ok(at >= 0, 'the Publish step is in script-publish.yml');
  for (let i = at + 1; i < lines.length && !/^\s*- name:/.test(lines[i]); i++) {
    const m = /^(\s*)run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    if (m[2] !== '|') return m[2];
    const body = [];
    for (let k = i + 1; k < lines.length && (lines[k].trim() === '' || lines[k].search(/\S/) > m[1].length); k++) body.push(lines[k].trim());
    return body.join('\n');
  }
  throw new Error('the Publish step has no run line');
}
test('a publish that fails (for example a refused Google sign-in) fails the workflow step, not only prints an error @regression', () => {
  const script = publishStepScript().replace(/\$\{\{[^}]*\}\}/g, '');
  const summary = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gas-sum-')), 'summary.md');
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, GITHUB_STEP_SUMMARY: summary };   // no GAS_ secrets: publish.mjs exits 1
  const r = spawnSync('bash', ['-e', '-c', script], { cwd: ROOT, env, encoding: 'utf8' });   // GitHub's default shell for a run step
  assert.notEqual(r.status, 0, 'the step must fail when publish.mjs fails; stderr: ' + r.stderr);
  assert.match(r.stderr, /::error::Missing secrets/);
});

test('a refused Google sign-in names Google\'s error code (which credential is wrong), never a secret or the description', async () => {
  for (const code of ['invalid_grant', 'invalid_client', 'unauthorized_client']) {
    const g = google();
    const inner = g.fetch;
    g.fetch = async (url, opts) => url.startsWith('https://oauth2.googleapis.com/token')
      ? { ok: false, status: 401, text: async () => JSON.stringify({ error: code, error_description: 'Pretend detail csec rtok' }) }
      : inner(url, opts);
    const err = await publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), dryRun: true }).then(() => null, (e) => e);
    assert.ok(err, code + ' must fail the publish');
    assert.equal(err.message, 'Google sign-in failed (HTTP 401, ' + code + ')');
    for (const v of Object.values(ENV)) assert.ok(!err.message.includes(v), 'no secret value in the message');
    assert.ok(!/Pretend detail/.test(err.message), 'no error_description');
  }
});

test('an Apps Script API refusal names its status; an answer with no plain code adds nothing', async () => {
  const { googleErrorCode } = await import('../publish.mjs');
  assert.equal(googleErrorCode(JSON.stringify({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'x' } })), 'PERMISSION_DENIED');
  assert.equal(googleErrorCode('not json'), '');
  assert.equal(googleErrorCode(JSON.stringify({ error: 'has spaces and a value 123 rtok' })), '');
  assert.equal(googleErrorCode(JSON.stringify({ error: 'x'.repeat(41) })), '');
  assert.equal(googleErrorCode(JSON.stringify({})), '');
});

test('the log and version note name the commit the run checked out, not the runner GITHUB_SHA (main head) @regression', () => {
  const wf = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '.github', 'workflows', 'script-publish.yml'), 'utf8');
  const step = wf.slice(wf.indexOf('- name: Publish ('));
  const env = step.slice(step.indexOf('env:'), step.indexOf('run:'));
  assert.doesNotMatch(env, /^\s+GITHUB_[A-Z_]+:/m, 'the runner overrides GITHUB_* env, so setting one here is silently ignored');
  assert.match(env, /PUBLISH_SHA: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}/);
  const checkout = wf.match(/ref: (\$\{\{[^}]+\}\})/)[1];
  assert.ok(env.includes('PUBLISH_SHA: ' + checkout), 'PUBLISH_SHA must be the same commit actions/checkout used');
  assert.equal(commitOf({ PUBLISH_SHA: '9e4e474e39f4', GITHUB_SHA: '325a39a8f508' }), '9e4e474e39f4');
  assert.equal(commitOf({ GITHUB_SHA: '325a39a8f508' }), '325a39a8f508');
  assert.equal(commitOf({}), '');
});

// Save drill (4 Dec 2026): ZZ_*.gs and any drill file belong only to the throwaway TEST project.
test('a save-drill file is never uploaded to the live script: in the repo folder, the upload list or the live project @regression', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gas-drill-'));
  fs.writeFileSync(path.join(d, 'Config.gs'), "var CFG = { VERSION: '1.4.0' };");
  fs.writeFileSync(path.join(d, 'ZZ_Drill.gs'), 'var DRILL_PROPS_ = {};');
  assert.throws(() => repoFiles(d), /save-drill file must never go to the live script.*ZZ_Drill/);
  const ok = [{ name: 'Config', type: 'SERVER_JS', source: 'x' }];
  assert.throws(() => mergeContent([], ok.concat([{ name: 'ZZ_Drill', type: 'SERVER_JS', source: 'y' }])), /upload list/);
  assert.throws(() => mergeContent([{ name: 'save_drill', type: 'SERVER_JS', source: 'y' }], ok), /live project/);
  assert.equal(mergeContent([], ok).files.length, 1);
});

// 4 Dec 2026: Apps Script served the old version for a moment after the switch; the first read said 1.5.17 and the run rolled
// back although 1.5.18 was about to be served. The check now keeps asking until the wanted version is served.
test('the status check keeps asking while the old version is still served, then publishes @regression', async () => {
  let reads = 0;
  const g = google({ served: (st) => (st.deployed === st.newVersion && ++reads > 2 ? '1.4.0' : '1.3.0') });
  const waits = [];
  const r = await publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), sha: 'abc123', wait: async (ms) => { waits.push(ms); }, statusTries: 10 });
  assert.equal(r.status, 'published');
  assert.equal(g.deployed, 8);
  assert.equal(reads, 3, 'old, old, then the new version');
  assert.ok(waits.every((ms) => ms === 12000));
});

test('the old version served on every try still rolls back, and says the version it saw', async () => {
  const g = google({ served: () => '1.3.0' }), lines = [];
  await assert.rejects(publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), sha: 'abc123', wait: async () => {}, statusTries: 10, log: (t) => lines.push(t) }), /expected VERSION 1\.4\.0, saw 1\.3\.0/);
  assert.equal(g.deployed, 7);
  assert.equal(g.calls.filter((c) => c.includes('status=1')).length, 10, 'all ten tries used');
});

test('ten tries 12 s apart by default: about 108 s for a new version to be served', async () => {
  const g = google({ served: () => '1.3.0' }), waits = [];
  await assert.rejects(publish({ env: ENV, fetchFn: g.fetch, dir: repoDir(), sha: 'abc123', wait: async (ms) => { waits.push(ms); } }));
  assert.equal(waits.reduce((a, b) => a + b, 0), 108000);
});

test('the unchanged check still asks once', async () => {
  const d = repoDir();
  const g = google({ liveFiles: repoFiles(d), served: () => '1.4.0' });
  const r = await publish({ env: ENV, fetchFn: g.fetch, dir: d, sha: 'abc', wait: async () => {} });
  assert.equal(r.status, 'unchanged');
  assert.equal(g.calls.filter((c) => c.includes('status=1')).length, 1);
});

// 1.5.91 WARM AFTER A PUBLISH: once ?status=1 says the new VERSION, the live script is asked once to warm up.
test('@regression a publish asks the live script for one warm-up, after the status check says the new VERSION', async () => {
  const g = google(); const lines = [];
  const r = await run(g, { log: (l) => lines.push(l) });
  assert.equal(r.status, 'published');
  const warm = g.calls.filter((c) => c.includes('warm=deploy'));
  assert.deepEqual(warm, ['GET https://example.test/exec?warm=deploy']);
  assert.ok(g.calls.lastIndexOf(warm[0]) > g.calls.findIndex((c) => c.includes('status=1')), 'asked after the status check');
  assert.ok(lines.some((l) => l === 'Warm-up after publish: started.'));
});

test('a warm-up ask that fails never changes the publish result', async () => {
  const g = google(); g.warmThrows = true; const lines = [];
  const r = await run(g, { log: (l) => lines.push(l) });
  assert.equal(r.status, 'published');
  assert.ok(lines.some((l) => /^Warm-up after publish: not asked/.test(l)));
});

test('no warm-up ask when nothing was published, or the publish was rolled back', async () => {
  const g = google({ served: () => '1.3.0' });
  await run(g).catch(() => {});
  assert.equal(g.calls.filter((c) => c.includes('warm=deploy')).length, 0);
});

// 20 Dec 2026 (live 1.5.104, run after #1542): the one warm-up ask was answered by the OLD deployment (1.5.103, already warmed:
// done_before), the tool took it as done, and the new version never warmed (its timed jobs stayed on the old code). The ask now
// repeats, as the status check does, until the answer comes from the VERSION just published.
test('@regression a warm-up answered by the old version is asked again until the new version answers', async () => {
  const g = google(); g.warmSeq = ['1.3.0', '1.4.0']; const lines = [];
  const r = await run(g, { log: (l) => lines.push(l) });
  assert.equal(r.status, 'published');
  assert.equal(g.calls.filter((c) => c.includes('warm=deploy')).length, 2, 'asked again');
  assert.ok(lines.some((l) => /answered by VERSION 1\.3\.0/.test(l)), lines.join(' | '));
  assert.ok(lines.some((l) => l === 'Warm-up after publish: started.'));
});

// 20 Dec 2026 (review on #1543): an ask that failed (network, timeout, unreadable answer) ended the loop; while the new
// VERSION is being waited for, a failed ask is tried again like an old-version answer.
test('@regression a warm-up ask that fails is tried again while the new version is awaited', async () => {
  const g = google(); g.warmFailFirst = 1; const lines = [];
  const r = await run(g, { log: (l) => lines.push(l) });
  assert.equal(r.status, 'published');
  assert.equal(g.calls.filter((c) => c.includes('warm=deploy')).length, 2, 'asked again after the failure');
  assert.ok(lines.some((l) => l === 'Warm-up after publish: started.'), lines.join(' | '));
});

test('@regression a warm-up never answered by the new version gives up after the tries, and the publish stands', async () => {
  const g = google(); g.warmSeq = ['1.3.0', '1.3.0', '1.3.0']; const lines = [];
  const r = await run(g, { log: (l) => lines.push(l) });
  assert.equal(r.status, 'published');
  assert.equal(g.calls.filter((c) => c.includes('warm=deploy')).length, 2, 'statusTries asks');
  assert.ok(lines.some((l) => /not answered by VERSION 1\.4\.0/.test(l)), lines.join(' | '));
});

test('@regression a publish with nothing to upload still asks for the warm-up of the served VERSION (a missed warm-up is recovered)', async () => {
  const d = repoDir();
  const g = google({ liveFiles: repoFiles(d), served: () => '1.4.0' }); g.warmAnswer = 'done_before'; const lines = [];
  const r = await publish({ env: ENV, fetchFn: g.fetch, dir: d, sha: 'abc', wait: async () => {}, log: (l) => lines.push(l) });
  assert.equal(r.status, 'unchanged');
  assert.equal(g.calls.filter((c) => c.includes('warm=deploy')).length, 1);
  assert.ok(lines.some((l) => l === 'Warm-up after publish: done_before.'), lines.join(' | '));
});

test('@regression the warm-up ask gives up at its limit even when the answer starts and then stalls, and aborts the request', async () => {
  let signal = null; const lines = [];
  const fetchFn = async (u, o) => { signal = o && o.signal; return { ok: true, text: () => new Promise(() => {}) }; };   // headers, then nothing
  const t0 = Date.now();
  await warmAfterDeploy(fetchFn, 'https://example.test/exec', (l) => lines.push(l), 50);
  assert.ok(Date.now() - t0 < 2000, 'it did not wait for the stalled body');
  assert.ok(lines.some((l) => /not asked \(slow\)/.test(l)), lines.join(' | '));
  assert.equal(signal && signal.aborted, true, 'the request was aborted');
});
