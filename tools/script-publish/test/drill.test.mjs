// Save drill tool: builds only the separate TEST project; never touches the live script; the reply is only ever encrypted.
import { test } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { drill, readDrillProps, drillFile, sealReply, DRILL_TITLE } from '../drill.mjs';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PUB = Buffer.from(publicKey.export({ type: 'spki', format: 'pem' })).toString('base64');
const open = (blob) => {
  const j = JSON.parse(Buffer.from(blob, 'base64').toString('utf8'));
  const key = crypto.privateDecrypt({ key: privateKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(j.k, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(j.iv, 'base64'));
  d.setAuthTag(Buffer.from(j.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(j.ct, 'base64')), d.final()]).toString('utf8'));
};
const PROPS = { BLD_FOLDER_ID: 'test-tables', TENANT_ID: 'ten-drill', SAVE_ENABLED: 'true', TABLE_ON_check_log: 'true', STAFF_REGISTRY: { h: { role: 'staff' } } };
const ENV = { GAS_CLIENT_ID: 'cid', GAS_CLIENT_SECRET: 'csec', GAS_REFRESH_TOKEN: 'rtok', GAS_SCRIPT_ID: 'LIVE1', DRILL_PROPS: b64(PROPS), DRILL_REPLY_KEY: PUB };

function dir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gas-drill-'));
  fs.writeFileSync(path.join(d, 'Config.gs'), "var BLD = { VERSION: '1.5.11' };\n");
  fs.writeFileSync(path.join(d, 'appsscript.json'), '{"timeZone":"Europe/London"}\n');
  return d;
}
function google(over = {}) {
  const g = { calls: [], uploaded: null };
  g.fetch = async (url, opts = {}) => {
    const m = (opts.method || 'GET') + ' ' + url;
    g.calls.push(m);
    const ok = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
    if (url.includes('oauth2')) return ok({ access_token: 'at' });
    if (m === 'POST https://script.googleapis.com/v1/projects') return ok({ scriptId: over.newId || 'TEST1' });
    if (m.endsWith('/content') && opts.method === 'PUT') { g.uploaded = JSON.parse(opts.body).files; return ok({}); }
    if (m.endsWith('/versions')) return ok({ versionNumber: 3 });
    if (m.endsWith('/deployments') || m.includes('/deployments/')) return ok({ deploymentId: 'DEPT', entryPoints: [{ entryPointType: 'WEB_APP', webApp: { url: 'https://example.test/drill/exec' } }] });
    if (opts.method === undefined && /projects\/[^/]+$/.test(url)) return ok({ title: over.title || DRILL_TITLE });
    return { ok: false, status: 404, text: async () => '{}' };
  };
  return g;
}

test('first run: makes a NEW project, uploads repo files + ZZ_Drill, deploys, and the reply is only encrypted @regression', async () => {
  const g = google(), lines = [];
  await drill({ env: ENV, fetchFn: g.fetch, dir: dir(), log: (s) => lines.push(s) });
  assert.ok(g.calls.includes('POST https://script.googleapis.com/v1/projects'));
  assert.ok(g.calls.every((c) => !c.includes('LIVE1')), 'the live script was called');
  assert.deepEqual(g.uploaded.map((f) => f.name).sort(), ['Config', 'ZZ_Drill', 'appsscript']);
  assert.match(g.uploaded.find((f) => f.name === 'ZZ_Drill').source, /var DRILL_PROPS_ = \{.*"TENANT_ID":"ten-drill"/);
  const log = lines.join('\n');
  assert.doesNotMatch(log, /example\.test|TEST1|DEPT|test-tables/);
  assert.deepEqual(open(lines[lines.length - 1]), { scriptId: 'TEST1', deploymentId: 'DEPT', url: 'https://example.test/drill/exec', version: 3 });
});

test('the live script id as DRILL_SCRIPT_ID, or a project with another title, is refused before any upload @regression', async () => {
  const g = google();
  await assert.rejects(drill({ env: { ...ENV, DRILL_SCRIPT_ID: 'LIVE1' }, fetchFn: g.fetch, dir: dir() }), /LIVE script/);
  assert.equal(g.calls.length, 0);
  const h = google({ title: 'Something else' });
  await assert.rejects(drill({ env: { ...ENV, DRILL_SCRIPT_ID: 'OTHER' }, fetchFn: h.fetch, dir: dir() }), /not the test project/);
  assert.equal(h.uploaded, null);
});

test('settings a test copy may not set, or a tenant that is not ten-drill, are refused', () => {
  assert.throws(() => readDrillProps(b64({ ...PROPS, ADMIN_EMAILS: 'x' })), /may not set: ADMIN_EMAILS/);
  assert.throws(() => readDrillProps(b64({ ...PROPS, GAS_SCRIPT_ID: 'x' })), /may not set/);
  assert.throws(() => readDrillProps(b64({ ...PROPS, TENANT_ID: 'ten-live' })), /ten-drill/);
  assert.throws(() => readDrillProps('not json'), /base64 JSON/);
  assert.equal(readDrillProps(b64(PROPS)).STAFF_REGISTRY, JSON.stringify(PROPS.STAFF_REGISTRY));
});

test('sealReply round-trips and a bad key fails before anything is made', async () => {
  assert.deepEqual(open(sealReply({ a: 1 }, PUB)), { a: 1 });
  const g = google();
  await assert.rejects(drill({ env: { ...ENV, DRILL_REPLY_KEY: 'bm90IGEga2V5' }, fetchFn: g.fetch, dir: dir() }));
  assert.equal(g.calls.length, 0);
  assert.equal(drillFile({ A: 'b' }).name, 'ZZ_Drill');
});

// CHANGE SEARCH PROBE (7 Dec 2026): the Drive advanced service reaches the TEST copy's manifest only, and only when asked.
import { withAdvancedDrive } from '../drill.mjs';
import { repoFiles } from '../publish.mjs';
const REPO_SCRIPT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..', 'cdhub-write', 'apps-script');
test('the live publish manifest has no advanced services; the test copy gains Drive only when asked @regression', () => {
  const live = repoFiles(REPO_SCRIPT).find((f) => f.name === 'appsscript');
  assert.ok(live, 'the repo manifest is published');
  assert.ok(!/enabledAdvancedServices/.test(live.source), 'live manifest stays free of advanced services');
  const off = withAdvancedDrive(repoFiles(REPO_SCRIPT), false).find((f) => f.name === 'appsscript');
  assert.equal(off.source, live.source);
  const on = withAdvancedDrive(repoFiles(REPO_SCRIPT), true).find((f) => f.name === 'appsscript');
  const m = JSON.parse(on.source);
  assert.deepEqual(m.dependencies.enabledAdvancedServices, [{ userSymbol: 'Drive', serviceId: 'drive', version: 'v3' }]);
  assert.equal(m.webapp.executeAs, JSON.parse(live.source).webapp.executeAs, 'nothing else changes');
});
