// Save script automatic publish (owner decision 29 Nov 2026: never hand-publish again).
// Pushes every file in cdhub-write/apps-script to the existing Apps Script project, makes a version, points the EXISTING
// web-app deployment at it (same address, never a new deployment), then checks ?status=1. A wrong version, or a status
// that cannot be read, puts the deployment back on the version it had before and fails.
// Everything secret comes from the environment (GitHub Actions secrets) and is never printed: GAS_CLIENT_ID,
// GAS_CLIENT_SECRET, GAS_REFRESH_TOKEN, GAS_SCRIPT_ID, GAS_DEPLOYMENT_ID, GAS_STATUS_URL.
// Optional GAS_OWNER_DEPLOYMENT_ID (29 Nov 2026): the owner page is a second web-app deployment of the same script (run as
// the person opening it, only the owner). When set, it is moved to the same version once the status check passes, and
// read back to confirm; if that fails, BOTH deployments go back to the versions they had and the run fails. Unset: skipped.
// The owner deployment is private, so ?status=1 cannot be read from it; its version is checked through the API instead.
// 2 Dec 2026: before any deployment moves, the new version is read back (getContent at that version) and every repo file's
// SHA-256 must match; who can open each deployment (Execute as / Who has access) is read before and after every move and
// must not change, else the move is undone and the run fails. The summary lists the version and every file's hash.
// Rollback: GAS_ROLLBACK_VERSION=<n> moves the web-app deployment (only) back to an existing earlier version.
// Run: node tools/script-publish/publish.mjs [--dry-run]   (--dry-run changes nothing: it reads and reports only)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://script.googleapis.com/v1/projects/';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const NEEDED = ['GAS_CLIENT_ID', 'GAS_CLIENT_SECRET', 'GAS_REFRESH_TOKEN', 'GAS_SCRIPT_ID', 'GAS_DEPLOYMENT_ID', 'GAS_STATUS_URL'];
export const OPTIONAL = ['GAS_OWNER_DEPLOYMENT_ID'];

/** The repo's script files as Apps Script API files: .gs = SERVER_JS, .html = HTML, appsscript.json = JSON. */
/** Save-drill files (ZZ_*.gs, anything named drill) belong only to the throwaway TEST project: never to the live one. */
export const DRILL_FILE = /^ZZ_|drill/i;
export function refuseDrillFiles(files, where) {
  const bad = (files || []).map((f) => (typeof f === 'string' ? f : f.name)).filter((n) => DRILL_FILE.test(n || ''));
  if (bad.length) throw new Error('A save-drill file must never go to the live script (' + where + '): ' + bad.join(', '));
}

export function repoFiles(dir) {
  refuseDrillFiles(fs.readdirSync(dir), 'repo folder');
  return fs.readdirSync(dir).filter((f) => /\.(gs|html)$/.test(f) || f === 'appsscript.json').sort().map((f) => {
    const source = fs.readFileSync(path.join(dir, f), 'utf8');
    if (f === 'appsscript.json') return { name: 'appsscript', type: 'JSON', source };
    return { name: f.replace(/\.(gs|html)$/, ''), type: f.endsWith('.html') ? 'HTML' : 'SERVER_JS', source };
  });
}

/** The VERSION the repo's Config.gs declares, e.g. '1.4.0'. */
export function repoVersion(dir) {
  const m = /VERSION:\s*'([^']+)'/.exec(fs.readFileSync(path.join(dir, 'Config.gs'), 'utf8'));
  if (!m) throw new Error('Config.gs has no VERSION line');
  return m[1];
}

/** Repo files replace the live ones of the same name; a live file the repo does not have is KEPT (never deleted). */
export function mergeContent(live, repo) {
  refuseDrillFiles(repo, 'upload list');
  refuseDrillFiles(live, 'live project');
  const key = (f) => f.type + ':' + f.name, mine = new Map(repo.map((f) => [key(f), f]));
  const kept = (live || []).filter((f) => !mine.has(key(f)));
  return { files: repo.concat(kept.map((f) => ({ name: f.name, type: f.type, source: f.source }))), kept: kept.map((f) => f.name) };
}

/** Sorted-key JSON, so the manifest compares by meaning: Google may hand it back with other spacing or key order. */
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

/** The text a file is compared and hashed by: the exact source, or for the manifest its canonical JSON. */
function comparable(f) {
  if (f.type !== 'JSON') return String(f.source);
  try { return canonical(JSON.parse(f.source)); } catch (e) { return String(f.source); }
}

/** SHA-256 (hex) of a file as it is compared. */
export function fileHash(f) {
  return crypto.createHash('sha256').update(comparable(f), 'utf8').digest('hex');
}

/** Repo files whose hash differs from (or is missing in) the given project files: [] when every one matches. */
export function hashMismatches(live, repo) {
  const byKey = new Map((live || []).map((f) => [f.type + ':' + f.name, fileHash(f)]));
  return repo.filter((f) => byKey.get(f.type + ':' + f.name) !== fileHash(f)).map((f) => f.name);
}

/** True when every repo file already matches the live project. */
export function sameContent(live, repo) {
  return hashMismatches(live, repo).length === 0;
}

/** Who can open a deployment and who it runs as, from its web-app entry point(s): e.g. 'ANYONE_ANONYMOUS/USER_DEPLOYING'. */
export function accessOf(dep) {
  return ((dep && dep.entryPoints) || []).filter((e) => e && e.entryPointType === 'WEB_APP').map((e) => {
    const c = (e.webApp && e.webApp.entryPointConfig) || {};
    return (c.access || '?') + '/' + (c.executeAs || '?');
  }).sort().join(',');
}

/** The description a published version gets: the first 8 characters of the commit, then 'auto'. */
export function versionNote(sha) {
  return (String(sha || '').slice(0, 8) || 'manual') + ' auto';
}

/** Markdown lines for the run summary: the version and every file's SHA-256 (the files are public; no secret in them). */
export function hashTable(repo, versionNumber) {
  return ['', '| file | sha256 |', '|---|---|'].concat(repo.map((f) => '| ' + f.name + (f.type === 'HTML' ? '.html' : f.type === 'JSON' ? '.json' : '.gs') + ' | `' + fileHash(f) + '` |'), ['', 'Version: ' + versionNumber]);
}

/**
 * Google's short error code from a failed answer, so the log says WHICH credential is wrong: the sign-in endpoint answers
 * {"error":"invalid_grant"} (also invalid_client, unauthorized_client), the Apps Script API {"error":{"status":"PERMISSION_DENIED"}}.
 * Only a plain code is ever returned (letters, digits, _ . -, at most 40): never error_description, never a value.
 */
export function googleErrorCode(text) {
  let j = null;
  try { j = JSON.parse(text); } catch (e) { return ''; }
  const e = j && j.error, code = typeof e === 'string' ? e : (e && typeof e === 'object' ? (e.status || '') : '');
  return /^[A-Za-z0-9_.-]{1,40}$/.test(String(code)) ? String(code) : '';
}

async function call(fetchFn, url, opts, what) {
  const r = await fetchFn(url, opts);
  const text = await r.text();
  if (!r.ok) { const code = googleErrorCode(text); throw new Error(what + ' failed (HTTP ' + r.status + (code ? ', ' + code : '') + ')'); }
  try { return text ? JSON.parse(text) : {}; } catch (e) { throw new Error(what + ' answered something that is not JSON'); }
}

/**
 * The publish, step by step. env holds the six secrets; fetchFn is fetch (tests pass a pretend one); log prints a line.
 * Returns { status: 'published' | 'unchanged' | 'dry-run', version, versionNumber, previous }.
 */
export async function publish({ env, fetchFn, dir, sha, dryRun = false, log = () => {}, statusTries = 10, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const missing = NEEDED.filter((k) => !env[k]);
  if (missing.length) throw new Error('Missing secrets: ' + missing.join(', ') + ' (see the one-time setup)');
  const want = repoVersion(dir), repo = repoFiles(dir);
  log('Repo: ' + repo.length + ' files, VERSION ' + want + ', commit ' + (sha || '?').slice(0, 12));

  const { auth, json, base } = await signIn(fetchFn, env);

  const live = await call(fetchFn, base + '/content', { headers: auth }, 'Reading the live script');
  const dep = await call(fetchFn, base + '/deployments/' + encodeURIComponent(env.GAS_DEPLOYMENT_ID), { headers: auth }, 'Reading the web-app deployment');
  const cfg = dep.deploymentConfig || {}, previous = cfg.versionNumber;
  if (!previous) throw new Error('The deployment has no version number (is GAS_DEPLOYMENT_ID the web-app deployment, not the head?)');
  cfg.access = accessOf(dep);
  if (!cfg.access) throw new Error('The deployment has no web-app entry point (is GAS_DEPLOYMENT_ID the web-app deployment?)');
  log('Live deployment is on version ' + previous + ' (' + cfg.access + ')');
  const ownerId = env.GAS_OWNER_DEPLOYMENT_ID || '';
  let owner = null;
  if (ownerId) {
    if (ownerId === env.GAS_DEPLOYMENT_ID) throw new Error('GAS_OWNER_DEPLOYMENT_ID is the same as GAS_DEPLOYMENT_ID: it must be the owner page deployment');
    const od = await call(fetchFn, base + '/deployments/' + encodeURIComponent(ownerId), { headers: auth }, 'Reading the owner page deployment');
    owner = { id: ownerId, cfg: od.deploymentConfig || {} };
    owner.previous = owner.cfg.versionNumber;
    owner.cfg.access = accessOf(od);
    if (!owner.previous) throw new Error('The owner page deployment has no version number (is GAS_OWNER_DEPLOYMENT_ID a web-app deployment?)');
    log('Owner page deployment is on version ' + owner.previous);
  } else log('No owner page deployment set (GAS_OWNER_DEPLOYMENT_ID): only the web-app deployment is moved.');

  const merged = mergeContent(live.files, repo);
  if (merged.kept.length) log('Kept live files the repo does not have: ' + merged.kept.join(', '));
  const unchanged = sameContent(live.files, repo);
  if (dryRun) {
    log('Dry run: ' + (unchanged ? 'nothing to publish' : 'would publish') + (owner && owner.previous !== previous ? '; the owner page deployment would be moved to match' : '') + '. Nothing was changed.');
    return { status: 'dry-run', version: want, previous, ownerPrevious: owner ? owner.previous : undefined };
  }

  let versionNumber = previous;
  if (unchanged && await statusVersion(fetchFn, env.GAS_STATUS_URL, 1, wait) === want) {
    log('The live script already matches the repo and serves VERSION ' + want + ': nothing to publish.');
    // 20 Dec 2026: a warm-up missed by an earlier publish is asked for again (the script answers done_before when it was not missed)
    await warmAfterDeploy(fetchFn, env.GAS_STATUS_URL, log, 30000, want, statusTries, wait);
    if (owner && owner.previous !== previous) await moveOwner(fetchFn, base, env, json, auth, owner, previous, sha, log, null);
    hashTable(repo, versionNumber).forEach(log);
    return { status: 'unchanged', version: want, versionNumber, previous };
  }
  if (unchanged) log('The live files match the repo, but the web app does not serve VERSION ' + want + ' yet: deploying them.');
  else await call(fetchFn, base + '/content', { method: 'PUT', headers: json, body: JSON.stringify({ files: merged.files }) }, 'Uploading the files');
  const v = await call(fetchFn, base + '/versions', { method: 'POST', headers: json, body: JSON.stringify({ description: versionNote(sha) }) }, 'Making a version');
  versionNumber = v.versionNumber;
  if (!versionNumber) throw new Error('Making a version gave no version number');
  log('Made version ' + versionNumber);
  // Read the new version back before anything points at it: every repo file's SHA-256 must match.
  const made = await call(fetchFn, base + '/content?versionNumber=' + encodeURIComponent(versionNumber), { headers: auth }, 'Reading the new version back');
  const differ = hashMismatches(made.files, repo);
  if (differ.length) throw new Error('Version ' + versionNumber + ' does not match the repo (SHA-256) for: ' + differ.join(', ') + '. No deployment was moved.');
  log('Version ' + versionNumber + ' read back: all ' + repo.length + ' files match the repo (SHA-256).');
  await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, cfg, versionNumber, sha);
  await sameAccess(fetchFn, base, auth, env.GAS_DEPLOYMENT_ID, cfg, 'web-app', async () => {
    await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, cfg, previous, 'rollback after ' + (sha || ''));
    log('Rolled back: the deployment is on version ' + previous + ' again.');
  });
  log('Web-app deployment now on version ' + versionNumber + ' (same address, same access)');

  const seen = await statusVersion(fetchFn, env.GAS_STATUS_URL, statusTries, wait, want);
  if (seen === want) {
    log('?status=1 says VERSION ' + seen + ': published.');
    await warmAfterDeploy(fetchFn, env.GAS_STATUS_URL, log, 30000, want, statusTries, wait);
    if (owner) await moveOwner(fetchFn, base, env, json, auth, owner, versionNumber, sha, log, { cfg, previous });
    hashTable(repo, versionNumber).forEach(log);
    return { status: 'published', version: want, versionNumber, previous };
  }
  log('?status=1 says ' + (seen ? 'VERSION ' + seen : 'nothing readable') + ', expected ' + want + '.');
  if (versionNumber !== previous) {
    await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, cfg, previous, 'rollback after ' + (sha || ''));
    log('Rolled back: the deployment is on version ' + previous + ' again.');
  }
  throw new Error('Status check failed: expected VERSION ' + want + ', saw ' + (seen || 'nothing'));
}

/** Moves one EXISTING deployment (the web app, or the owner page) to a version. Never makes a deployment. */
async function point(fetchFn, base, depId, env, json, cfg, versionNumber, note, what) {
  if (depId !== env.GAS_DEPLOYMENT_ID && depId !== env.GAS_OWNER_DEPLOYMENT_ID) throw new Error('Only the two named deployments are ever moved');
  const body = { deploymentConfig: { scriptId: env.GAS_SCRIPT_ID, versionNumber, manifestFileName: cfg.manifestFileName || 'appsscript', description: String(note || '').slice(0, 100) } };
  await call(fetchFn, base + '/deployments/' + encodeURIComponent(depId), { method: 'PUT', headers: json, body: JSON.stringify(body) }, 'Updating the ' + (what || 'web-app') + ' deployment');
}

/**
 * The owner page deployment to the given version, then read back. On any failure: the owner deployment back on the version
 * it had, the web-app deployment too when `main` is given (so both stay on the same code), and the run fails.
 */
async function moveOwner(fetchFn, base, env, json, auth, owner, versionNumber, sha, log, main) {
  try {
    await point(fetchFn, base, owner.id, env, json, owner.cfg, versionNumber, sha, 'owner page');
    const back = await call(fetchFn, base + '/deployments/' + encodeURIComponent(owner.id), { headers: auth }, 'Reading the owner page deployment');
    const now = (back.deploymentConfig || {}).versionNumber;
    if (now !== versionNumber) throw new Error('the owner page deployment says version ' + (now || 'nothing') + ', expected ' + versionNumber);
    if (accessOf(back) !== owner.cfg.access) throw new Error('who can open the owner page changed (' + (owner.cfg.access || 'none') + ' to ' + (accessOf(back) || 'none') + ')');
    log('Owner page deployment now on version ' + versionNumber + ' (same address)');
  } catch (e) {
    log('Owner page deployment not moved: ' + e.message);
    try { await point(fetchFn, base, owner.id, env, json, owner.cfg, owner.previous, 'rollback after ' + (sha || ''), 'owner page'); log('Owner page deployment back on version ' + owner.previous + '.'); } catch (e2) { log('Could not put the owner page deployment back: ' + e2.message); }
    if (main && main.previous !== versionNumber) {
      await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, main.cfg, main.previous, 'rollback after ' + (sha || ''));
      log('Rolled back: the web-app deployment is on version ' + main.previous + ' again.');
    }
    throw new Error('Owner page deployment failed: ' + e.message);
  }
}

/** Google sign-in with the refresh token; returns the headers and the project address. Never logs a value. */
async function signIn(fetchFn, env) {
  const tok = await call(fetchFn, TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GAS_CLIENT_ID, client_secret: env.GAS_CLIENT_SECRET, refresh_token: env.GAS_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString() }, 'Google sign-in');
  if (!tok.access_token) throw new Error('Google sign-in gave no access token');
  const auth = { Authorization: 'Bearer ' + tok.access_token };
  return { auth, json: { ...auth, 'Content-Type': 'application/json' }, base: API + encodeURIComponent(env.GAS_SCRIPT_ID) };
}

/** Reads a deployment after a move: Execute as / Who has access must be what it was. Otherwise undo() and fail. */
async function sameAccess(fetchFn, base, auth, depId, cfg, what, undo) {
  const back = await call(fetchFn, base + '/deployments/' + encodeURIComponent(depId), { headers: auth }, 'Reading the ' + what + ' deployment back');
  const now = accessOf(back);
  if (now === cfg.access) return;
  await undo();
  throw new Error('Who can open the ' + what + ' deployment changed (' + cfg.access + ' to ' + (now || 'none') + '): moved back, nothing published');
}

/**
 * Rollback (workflow_dispatch input "version"): the web-app deployment, and only it, back to an existing version.
 * The version must be a whole number below the newest; access is checked afterwards exactly as for a publish.
 */
export async function rollback({ env, fetchFn, version, log = () => {} }) {
  const missing = NEEDED.filter((k) => !env[k]);
  if (missing.length) throw new Error('Missing secrets: ' + missing.join(', ') + ' (see the one-time setup)');
  const n = Number(version);
  if (!/^[1-9][0-9]{0,6}$/.test(String(version)) || !Number.isInteger(n)) throw new Error('Rollback version must be a whole number, got: ' + String(version).slice(0, 20));
  const { auth, json, base } = await signIn(fetchFn, env);
  const dep = await call(fetchFn, base + '/deployments/' + encodeURIComponent(env.GAS_DEPLOYMENT_ID), { headers: auth }, 'Reading the web-app deployment');
  const cfg = dep.deploymentConfig || {}, previous = cfg.versionNumber;
  cfg.access = accessOf(dep);
  if (!previous || !cfg.access) throw new Error('GAS_DEPLOYMENT_ID is not a web-app deployment with a version');
  if (n === previous) { log('The web-app deployment is already on version ' + n + ': nothing to do.'); return { status: 'unchanged', versionNumber: n, previous }; }
  await call(fetchFn, base + '/versions/' + n, { headers: auth }, 'Finding version ' + n);
  await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, cfg, n, 'rollback to ' + n);
  await sameAccess(fetchFn, base, auth, env.GAS_DEPLOYMENT_ID, cfg, 'web-app', async () => {
    await point(fetchFn, base, env.GAS_DEPLOYMENT_ID, env, json, cfg, previous, 'undo rollback');
  });
  const back = await call(fetchFn, base + '/deployments/' + encodeURIComponent(env.GAS_DEPLOYMENT_ID), { headers: auth }, 'Reading the web-app deployment back');
  if ((back.deploymentConfig || {}).versionNumber !== n) throw new Error('The web-app deployment did not move to version ' + n);
  log('Rolled back by hand: the web-app deployment moved from version ' + previous + ' to ' + n + ' (same address, same access). The next publish moves it forward again.');
  return { status: 'rolled-back', versionNumber: n, previous };
}

/**
 * The version ?status=1 reports. With `want`, it keeps asking until that version is served or the tries run out, and returns
 * the last version it read ('' if none was readable): straight after the switch Apps Script serves the old version for a short
 * while (4 Dec 2026: 1.5.17 read once, then rolled back, though 1.5.18 was live moments later). 10 tries 12 s apart = about
 * 108 s. Without `want` (the unchanged check), the first readable version.
 */
// 1.5.91 (WARM AFTER A PUBLISH, Admin.gs): ask the live script to warm up, so no staff save pays the first cold read.
// Each ask is 30 s at most; whatever it answers, or if it fails, the publish result is unchanged.
// 20 Dec 2026 (live 1.5.104): the one ask was answered by the OLD deployment (1.5.103, already warmed: done_before) and taken
// as done, so 1.5.104 never warmed and its timed jobs stayed on the old code. With `want`, an answer from another VERSION is
// asked again, `tries` times `wait(12000)` apart, as the status check does; an answer with no version is taken as it is.
export async function warmAfterDeploy(fetchFn, url, log, ms = 30000, want = '', tries = 1, wait = async () => {}) {
  for (let i = 0; i < Math.max(1, tries); i++) {
    const j = await warmAsk_(fetchFn, url, log, ms);
    // logged: not asked. Without `want`, one ask only; while a VERSION is awaited, a failed ask (network, timeout, an
    // unreadable answer in the handover) is tried again like an old-version answer (review on #1543)
    if (!j) { if (!want) return; if (i < tries - 1) await wait(12000); continue; }
    const v = j.version ? String(j.version) : '';
    if (!want || !v || v === want) { log('Warm-up after publish: ' + (j.warm || 'no answer') + '.'); return; }
    log('Warm-up after publish: answered by VERSION ' + v + ' (' + (j.warm || 'no answer') + '), not ' + want + '; asking again.');
    if (i < tries - 1) await wait(12000);
  }
  log('Warm-up after publish: not answered by VERSION ' + want + ' after ' + Math.max(1, tries) + ' asks. The publish stands.');
}
async function warmAsk_(fetchFn, url, log, ms) {
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const slow = new Promise((_, no) => { timer = setTimeout(() => { if (ac) ac.abort(); no(new Error('slow')); }, ms); });
  slow.catch(() => {});   // never an unhandled rejection after the answer has come
  try {
    const u = String(url).split('?')[0] + '?warm=deploy';
    // the whole ask, the answer's body included, is inside the 30 s; a slow one is aborted
    const ask = (async () => { const r = await fetchFn(u, ac ? { redirect: 'follow', signal: ac.signal } : { redirect: 'follow' }); return r && r.ok ? JSON.parse(await r.text()) : null; })();
    ask.catch(() => {});
    const j = await Promise.race([ask, slow]);
    if (!j) { log('Warm-up after publish: no answer.'); return null; }
    return j;
  } catch (e) { log('Warm-up after publish: not asked (' + (e && e.message === 'slow' ? 'slow' : 'no answer') + '). The publish stands.'); return null; }
  finally { clearTimeout(timer); }
}

async function statusVersion(fetchFn, url, tries, wait, want) {
  const u = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'status=1';
  let last = '';
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetchFn(u, { redirect: 'follow' });
      if (r.ok) { const j = JSON.parse(await r.text()); if (j && j.version) { last = String(j.version); if (!want || last === want) return last; } }
    } catch (e) { /* not readable yet */ }
    if (i < tries - 1) await wait(12000);
  }
  return last;
}

// The commit the run checked out. PUBLISH_SHA first: a workflow cannot set GITHUB_SHA (the runner overrides it with the
// run's own commit, which for a workflow_run is main's head, not the commit whose tests passed).
export function commitOf(env) { return (env && (env.PUBLISH_SHA || env.GITHUB_SHA)) || ''; }

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'cdhub-write', 'apps-script');
  const back = String(process.env.GAS_ROLLBACK_VERSION || '').trim();
  (back ? rollback({ env: process.env, fetchFn: fetch, version: back, log: (s) => console.log(s) })
    : publish({ env: process.env, fetchFn: fetch, dir, sha: commitOf(process.env), dryRun: process.argv.includes('--dry-run'), log: (s) => console.log(s) }))
    .then((r) => { console.log('Result: ' + r.status); })
    .catch((e) => { console.error('::error::' + e.message); process.exit(1); });
}
