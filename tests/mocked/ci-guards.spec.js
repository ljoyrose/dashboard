// The learning loop and the alarm wiring, made mechanical. No browser, no Google, no Drive.
// These checks stop the safety net itself from quietly rotting: docs that name tests that no longer exist,
// a fix-without-test nudge that went missing, parked tests with no owner, teeth breaks that stopped matching the page,
// a required check that was renamed, an alarm message nobody can act on.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { test, expect } = require('@playwright/test');
const { evaluate, REQUIRED_JOB, PRIVACY_JOB } = require('../support/check-protection');
const { BREAKS } = require('../teeth/breaks');
const Caught = require('../support/caught');

const REPO = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const specFiles = () => ['mocked', 'phone', 'live'].flatMap((d) => fs.readdirSync(path.join(REPO, 'tests', d)).filter((f) => f.endsWith('.spec.js')).map((f) => `tests/${d}/${f}`));
const allSpecText = () => specFiles().map(read).join('\n');

// Slowest shard's last measured run, in minutes. Update it when a shard gets slower: the shard timeout must stay at least 2x.
// 27 Nov 2026, PR #856 (two lanes, 8 shards): crawl 1/4 13.7, rest 2/4 11.6, the rest 3.7-7.7.
// 20 Dec 2026, run 50606775272: rest 3/4 15.2, crawl 4/4 14.9 (above this; the timeouts were still over 2x). The rest parts and the
// crawl order (lanes.js, cdhub-crawl.spec.js) should bring the slowest to about 10-11; lower this only once a run measures it.
const SLOWEST_SHARD_MIN = 13.7;
const DRILL_SECRETS = ['GAS_CLIENT_ID', 'GAS_CLIENT_SECRET', 'GAS_REFRESH_TOKEN', 'GAS_SCRIPT_ID'];   // drill-script.yml: never the deployment or status address
const GAS_SECRETS = ['GAS_CLIENT_ID', 'GAS_CLIENT_SECRET', 'GAS_REFRESH_TOKEN', 'GAS_SCRIPT_ID', 'GAS_DEPLOYMENT_ID', 'GAS_STATUS_URL', 'GAS_OWNER_DEPLOYMENT_ID'];   // the last is optional
// 20 Dec 2026: the crawl lane splits with --shard; the rest lane's parts come from PW_PART (tests/support/lanes.js)
const SHARD_CMD = "npx playwright test ${{ matrix.projects }} ${{ matrix.lane == 'crawl' && format('--shard={0}/{1}', matrix.shard, matrix.of) || '' }}";
const SAME_SUITE = new RegExp(SHARD_CMD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const matrixRows = (wf) => (wf.match(/- \{ lane: \w+, shard: \d+, of: \d+, projects: '[^']+' \}/g) || []).join('\n');

test.describe('Learning loop is mechanical @ci-guard', () => {
  // 29 Nov 2026: a spec that sets allowedConsole to a plain array AND pushes to it shares one array across its tests;
  // the second test then got a single pattern and crashed (staff-temps-speed, only when two tests shared a worker).
  test('no spec both sets allowedConsole to a shared array and pushes to it @regression', () => {
    const bad = specFiles().filter((f) => { const t = read(f); return /test\.use\(\{\s*allowedConsole:\s*\[/.test(t) && /allowedConsole\.push\(/.test(t); });
    expect(bad).toEqual([]);
  });
  const caught = () => Caught.allRows(REPO);   // the legacy TESTS.md table plus one row per file in tests/caught/ (29 Nov 2026)

  test('every test named in "Caught after merge" really exists', () => {
    const specs = allSpecText();
    const missing = [];
    caught().forEach((row) => {
      const lastCell = row.split('|').map((c) => c.trim()).filter(Boolean).pop() || '';
      [...lastCell.matchAll(/"([^"]{12,})"/g)].map((m) => m[1].replace(/…|\.\.\.$/g, '').trim()).forEach((frag) => {
        if (!specs.includes(frag)) missing.push(`A "Caught after merge" entry (TESTS.md or tests/caught/) names a test starting "${frag}" but no test has that name (renamed or deleted?)`);
      });
    });
    expect(caught().length, 'the table should have rows').toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  test('every @regression test is listed in "Caught after merge"', () => {
    const specs = specFiles().map((f) => ({ file: f, text: read(f) }));
    expect(Caught.unlisted(caught(), specs)).toEqual([]);
  });

  // 29 Nov 2026: one entry per file, so two pull requests never add a row at the same place in TESTS.md.
  test('each "Caught after merge" entry is its own file in tests/caught/ with one row, and the guard reads that folder', () => {
    expect(Caught.badEntries(Caught.entryFiles(REPO))).toEqual([]);
    expect(Caught.badEntries([{ name: '2026-11-29-two.md', rows: ['| a | b | "c" |', '| d | e | "f" |'] }, { name: 'Notes.md', rows: ['| a | b | "c" |'] }]).length).toBe(2);
    const spec = [{ file: 'tests/mocked/x.spec.js', text: "  test('a pretend bug that came back once @regression', async () => {" }];
    expect(Caught.unlisted([], spec)).toHaveLength(1);   // no entry: the guard fails
    expect(Caught.unlisted(['| 29 Nov 2026 | pretend | "a pretend bug that came back once @regression" |'], spec)).toEqual([]);   // an entry file row: it passes
    const md = read('TESTS.md');
    expect(md).toContain('tests/caught/');
  });

  // PR text is public: title and description are each exactly "ref <PR number>"; the regression checklist lives in
  // TESTS.md and the PR ledger, and the PR text guard checks every PR title and description.
  test('the pull request template is the reference only, and the PR text guard checks every PR', () => {
    expect(read('.github/pull_request_template.md').trim()).toBe('ref');
    const wf = read('.github/workflows/pr-text-guard.yml');
    expect(wf).toMatch(/types: \[opened, edited, reopened, synchronize\]/);
    expect(wf).toContain('python3 tools/privacy-guard/pr_text_guard.py');
    expect(wf).toContain('python3 tools/privacy-guard/test_pr_text_guard.py');
    expect(wf).toContain('python3 tools/privacy-guard/commit_text_guard.py');
  });

  test('the footer strip step writes nothing for a clean description, so no empty PATCH is sent', () => {
    const wf = read('.github/workflows/pr-text-guard.yml');
    const code = wf.match(/python3 -c '([^']*author_text[^']*)'/)[1];
    const tmp = path.join(require('os').tmpdir(), 'pr-body-' + process.pid + '.txt');
    const run = (body) => { fs.writeFileSync(tmp, body); return execFileSync('python3', ['-c', code, tmp], { cwd: REPO, encoding: 'utf8' }); };
    expect(run('ref 12\n')).toBe('');
    expect(JSON.parse(run('ref 12\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_\n'))).toEqual({ body: 'ref 12' });
    fs.unlinkSync(tmp);
  });

  // Every session that opens this repo blocks non-technical GitHub text at source; comments are checked and
  // replaced in CI as the backstop.
  test('the session hook guards every Bash and GitHub tool call, and the comment guard covers all comment kinds', () => {
    const hooks = JSON.parse(read('.claude/settings.json')).hooks.PreToolUse;
    const h = hooks.find((x) => /Bash/.test(x.matcher) && /github/.test(x.matcher));
    expect(h.hooks[0].command).toContain('tools/privacy-guard/github_write_guard.py');
    const cg = read('.github/workflows/comment-guard.yml');
    ['issue_comment:', 'pull_request_review_comment:', 'pull_request_review:'].forEach((t) => expect(cg).toContain(t));
    expect(cg).toContain('python3 tools/privacy-guard/comment_guard.py');
  });

  test('the fix-without-a-test warning workflow is still there and still only warns', () => {
    const wf = read('.github/workflows/fix-needs-test.yml');
    expect(wf).toMatch(/::warning/);
    expect(wf).not.toMatch(/exit 1/);
  });

  test('a parked test (test.fixme) must say what decision is needed, who owns it, and by when', () => {
    const bad = [];
    specFiles().forEach((f) => {
      const lines = read(f).split('\n');
      lines.forEach((l, i) => {
        if (!/^\s*test\.fixme\(/.test(l)) return;
        const above = lines.slice(Math.max(0, i - 6), i).join('\n');
        if (!/DECISION NEEDED/.test(above) || !/OWNER:/.test(above) || !/BY \d{4}-\d{2}-\d{2}/.test(above)) bad.push(`${f}:${i + 1} needs a comment above it with: DECISION NEEDED, OWNER: <who>, BY <YYYY-MM-DD>`);
      });
    });
    expect(bad).toEqual([]);
  });
});

test.describe('Alarm wiring @ci-guard', () => {
  test('the required check name exists as a job in tests.yml (so merges can never wait forever)', () => {
    const { problems } = evaluate({ protected: true, protection: { enabled: true, required_status_checks: { contexts: [REQUIRED_JOB, PRIVACY_JOB], enforcement_level: 'everyone' } } }, read('.github/workflows/tests.yml'));
    expect(problems).toEqual([]);
  });

  test('protection check: off, switched off, wrong check, admin bypass and a renamed job are all reported', () => {
    const wf = read('.github/workflows/tests.yml');
    const on = { enabled: true, required_status_checks: { contexts: [REQUIRED_JOB, PRIVACY_JOB], enforcement_level: 'everyone' } };
    expect(evaluate({ protected: false }, wf).problems.join()).toMatch(/NO branch protection/);
    expect(evaluate({ protected: true, protection: { ...on, enabled: false } }, wf).problems.join()).toMatch(/switched off/);
    expect(evaluate({ protected: true, protection: { ...on, required_status_checks: { contexts: ['Something else'], enforcement_level: 'everyone' } } }, wf).problems.join()).toMatch(/no longer requires/);
    expect(evaluate({ protected: true, protection: { ...on, required_status_checks: { contexts: [REQUIRED_JOB, PRIVACY_JOB], enforcement_level: 'non_admins' } } }, wf).problems.join()).toMatch(/Admins can bypass/);
    expect(evaluate({ protected: true, protection: on }, wf.replace('name: ' + REQUIRED_JOB, 'name: Renamed job')).problems.join()).toMatch(/No job in tests.yml/);
    expect(evaluate({ protected: true }, wf).problems).toEqual([]); // token can't see details: only "is on" is checked
  });

  test('protection check: the privacy guard must stay a required check and its job must keep its name', () => {
    const wf = read('.github/workflows/tests.yml');
    const pg = read('.github/workflows/privacy-guard.yml');
    const on = { enabled: true, required_status_checks: { contexts: [REQUIRED_JOB, PRIVACY_JOB], enforcement_level: 'everyone' } };
    expect(evaluate({ protected: true, protection: on }, wf, null, pg).problems).toEqual([]);
    expect(evaluate({ protected: true, protection: { ...on, required_status_checks: { contexts: [REQUIRED_JOB], enforcement_level: 'everyone' } } }, wf, null, pg).problems.join()).toMatch(/does not require the check "Privacy guard/);
    expect(evaluate({ protected: true, protection: on }, wf, null, pg.replace('name: ' + PRIVACY_JOB, 'name: Renamed')).problems.join()).toMatch(/No job in privacy-guard.yml/);
    expect(evaluate({ protected: true, protection: on }, wf, null, null).problems.join()).toMatch(/No job in privacy-guard.yml/);
  });

  test('protection watch also reports GitHub Issues switched off (the alarm cannot open an Issue then)', () => {
    const wf = read('.github/workflows/tests.yml');
    const on = { enabled: true, required_status_checks: { contexts: [REQUIRED_JOB, PRIVACY_JOB], enforcement_level: 'everyone' } };
    expect(evaluate({ protected: true, protection: on }, wf, { has_issues: false }).problems.join()).toMatch(/Issues are switched OFF/);
    expect(evaluate({ protected: true, protection: on }, wf, { has_issues: true }).problems).toEqual([]);
    expect(evaluate({ protected: true, protection: on }, wf, null).problems).toEqual([]); // could not read: no false alarm
  });

  // 27 Nov 2026: packages.microsoft.com answered 403 in `playwright install-deps` and failed the publish gate (#818 merged
  // but not published) and the live check. Every browser install goes through tools/ci-local/browser-deps.sh instead.
  test('no workflow installs the browser libraries without the apt-403 guard (third-party source removed, two tries) @regression', () => {
    const direct = [];
    fs.readdirSync(path.join(REPO, '.github', 'workflows')).forEach((f) => {
      read('.github/workflows/' + f).split('\n').forEach((l, i) => {
        if (/npx playwright install(-deps| --with-deps)/.test(l)) direct.push(`${f}:${i + 1}: ${l.trim()}`);
      });
    });
    expect(direct, 'use bash tools/ci-local/browser-deps.sh (deps|install) instead').toEqual([]);
    const sh = read('tools/ci-local/browser-deps.sh');
    expect(sh).toMatch(/packages\\\.microsoft\\\.com/);
    expect(sh).toMatch(/for attempt in 1 2; do/);
    expect(sh).toMatch(/npx playwright install-deps chromium/);
    expect(sh).toMatch(/npx playwright install --with-deps chromium/);
    for (const f of ['tests.yml', 'pages.yml', 'live-after-deploy.yml']) expect(read('.github/workflows/' + f), f).toContain('bash tools/ci-local/browser-deps.sh deps');
    execFileSync('bash', ['-n', path.join(REPO, 'tools/ci-local/browser-deps.sh')]);
  });

  // 8 Dec 2026: a slow apt mirror (30 s per package) spent 13-15 minutes on optional fonts and cut off three live checks.
  // apt now has a time limit in deps mode; after that the cached browser's libraries decide: all present carries on,
  // any missing fails loudly. Proved here with a pretend npx that hangs and a pretend ldd.
  test('a slow apt mirror cannot hang the browser library step, and a really missing library still fails it @regression', () => {
    const { spawnSync } = require('child_process');
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deps-'));
    const bin = path.join(tmp, 'bin'), cache = path.join(tmp, 'cache', 'chromium-1', 'chrome-linux');
    fs.mkdirSync(bin); fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(path.join(cache, 'chrome'), '', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'npx'), '#!/bin/bash\nsleep 30\n', { mode: 0o755 });
    const run = (lddOut, browsers) => {
      fs.writeFileSync(path.join(bin, 'ldd'), `#!/bin/bash\necho "${lddOut}"\n`, { mode: 0o755 });
      const started = Date.now();
      const r = spawnSync('bash', [path.join(REPO, 'tools/ci-local/browser-deps.sh'), 'deps'], {
        encoding: 'utf8', timeout: 20000,
        env: { ...process.env, PATH: bin + ':' + process.env.PATH, DEPS_LIMIT: '1', PLAYWRIGHT_BROWSERS_PATH: browsers },
      });
      return { code: r.status, out: r.stdout + r.stderr, secs: (Date.now() - started) / 1000 };
    };
    const ok = run('libnss3.so => /usr/lib/libnss3.so', path.join(tmp, 'cache'));
    expect(ok.code, ok.out).toBe(0);
    expect(ok.out).toContain('ran out of time');
    expect(ok.secs, 'no second try after a timeout').toBeLessThan(15);
    const missing = run('libasound.so.2 => not found', path.join(tmp, 'cache'));
    expect(missing.code, missing.out).toBe(1);
    expect(missing.out).toContain('libasound.so.2 => not found');
    const none = run('', path.join(tmp, 'nothing-here'));
    expect(none.code, none.out).toBe(1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // 27 Nov 2026: broken "keep both sides" merges (#835, #817, #819) only showed after ~30 minutes of browser shards.
  test('a fast syntax check runs on every pull request: parse every script file and inline script, and load every spec', () => {
    const wf = read('.github/workflows/lint.yml');
    expect(wf).toMatch(/\n  pull_request:/);
    expect(wf).toMatch(/\n  syntax:\n    name: Syntax check \(fast\)\n    runs-on: [^\n]+\n    timeout-minutes: [1-9]\n/);
    expect(wf).toContain('run: node tools/syntax-check/check.mjs --selftest');
    expect(wf).toContain('run: node tools/syntax-check/check.mjs\n');
    expect(wf).toMatch(/npx playwright test --list --project=mocked --project=phone/);
    const out = execFileSync('node', ['tools/syntax-check/check.mjs', '--selftest'], { cwd: REPO, encoding: 'utf8' });
    expect(out).toMatch(/Self-test OK/);
  });

  test('the alarm message is one technical line', () => {
    const out = execFileSync('node', ['tests/support/report-issue.js', '--state', 'red', '--label', 'x', '--results', 'none', '--note', 'drill', '--dry-run'], {
      cwd: REPO, encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '1' },
    });
    expect(out).toMatch(/--title cdhub: check failed/);
    expect(out).toMatch(/--body Technical check failed\./);
    expect(out).not.toMatch(/drill/);
  });

  test('every workflow that can open an issue does it with the built-in token only (no stored secrets but the privacy denylist)', () => {
    const secrets = [];
    fs.readdirSync(path.join(REPO, '.github', 'workflows')).forEach((f) => {
      // One exception: the privacy guard, the PR text guard and the comment guard read the denylist from the PRIVACY_DENYLIST secret (it can never live in this public repo).
      // Second: the save-script publish uses exactly its GAS_ secrets (six, plus the optional owner page one), and nothing else.
      // Third (4 Dec 2026): the save-drill test copy uses only the Google sign-in and the live id (to refuse it), never the
      // live deployment or status address.
      [...read('.github/workflows/' + f).matchAll(/secrets\.([A-Za-z0-9_]+)/g)].forEach((m) => { if (m[1] !== 'GITHUB_TOKEN' && !(['privacy-guard.yml', 'pr-text-guard.yml', 'comment-guard.yml'].includes(f) && m[1] === 'PRIVACY_DENYLIST') && !(f === 'script-publish.yml' && GAS_SECRETS.includes(m[1])) && !(f === 'drill-script.yml' && DRILL_SECRETS.includes(m[1]))) secrets.push(`${f}: uses secrets.${m[1]}`); });
    });
    expect(secrets).toEqual([]);
  });
});

test.describe('Teeth list stays in step with the pages @ci-guard', () => {
  test('every deliberate break still matches the page text exactly once (caught here, not a week later)', () => {
    const stale = [];
    BREAKS.forEach((b) => {
      const n = read(b.file).split(b.find).length - 1;
      if (n !== 1) stale.push(`${b.id}: expected the text once in ${b.file}, found ${n}`);
      if (!fs.existsSync(path.join(REPO, 'tests', b.project === 'phone' ? 'phone' : 'mocked', b.spec + '.spec.js'))) stale.push(`${b.id}: spec ${b.spec} does not exist`);
    });
    expect(BREAKS.length).toBeGreaterThanOrEqual(8);
    expect(stale).toEqual([]);
  });
});

test.describe('Publishing waits for the tests @ci-guard', () => {
  const pages = () => read('.github/workflows/pages.yml');
  const LIVE_FILES = ['index.html', 'auth.js', 'config.js', 'toolkit.js', 'tokens.css', 'house.css', 'manifest.webmanifest', 'sw.js', 'icons/icon.svg', 'cdhub/index.html', 'money/index.html', 'money/core.js', 'factory/index.html', 'marketplace/index.html', 'food/index.html', 'studio/index.html', 'estate/index.html', 'estate/core.js'];

  test('the publish job needs the gate job, and the gate runs the same suite as the required check', () => {
    const wf = pages();
    expect(wf).toMatch(/publish:[\s\S]*?needs:\s*gate\n/);
    // Same suite: both run the same matrix command over the same lane/shard rows (desktop + phone, every spec).
    expect(wf).toMatch(SAME_SUITE);
    expect(read('.github/workflows/tests.yml')).toMatch(SAME_SUITE);
    expect(matrixRows(wf)).toBe(matrixRows(read('.github/workflows/tests.yml')));
    expect(matrixRows(wf)).not.toBe('');
  });

  // 27 Nov 2026: one job ran about 53 of its 60 minutes (#814 was cut off at 60), so the suite runs in shards.
  // Every shard runs the whole mocked+phone command with its own --shard=i/N; one job merges and carries the required name.
  // 4 Dec 2026: uncapped PR test runs held the account's runners, and the publish gate on main waited up to 49 min to start.
  test('a pull request test run holds at most 4 runners, while the publish gate on main runs all 8 shards at once @regression', () => {
    const tests = read('.github/workflows/tests.yml');
    const shardJob = tests.slice(tests.indexOf('\n  shards:'), tests.indexOf('    steps:', tests.indexOf('\n  shards:')));
    expect(shardJob).toContain("max-parallel: ${{ github.event_name == 'pull_request' && 4 || 8 }}");
    const gate = pages().slice(pages().indexOf('\n  gate-shards:'), pages().indexOf('    steps:', pages().indexOf('\n  gate-shards:')));
    expect(gate).not.toMatch(/max-parallel/);
  });

  test('the suite runs in at least 3 shards (a crawl lane and a rest lane), each with at least 2x its share of time, merged into the one required check', () => {
    const tests = read('.github/workflows/tests.yml');
    // Matrix rows: { lane: rest|crawl, shard: i, of: N, projects: '...' }. Each lane must list shards 1..N with none missing
    // (a missing one would silently skip tests); together at least 3 shards.
    const rows = (wf, job) => {
      const sec = wf.slice(wf.indexOf('\n  ' + job + ':'));
      return [...sec.slice(0, sec.indexOf('    steps:')).matchAll(/- \{ lane: (\w+), shard: (\d+), of: (\d+), projects: '([^']+)' \}/g)]
        .map((m) => ({ lane: m[1], shard: Number(m[2]), of: Number(m[3]), projects: m[4] }));
    };
    for (const [wf, job] of [[tests, 'shards'], [pages(), 'gate-shards']]) {
      const list = rows(wf, job);
      expect(list.length, job + ': at least 3 shards').toBeGreaterThanOrEqual(3);
      expect([...new Set(list.map((r) => r.lane))].sort(), job + ': the two lanes').toEqual(['crawl', 'rest']);
      for (const lane of ['crawl', 'rest']) {
        const l = list.filter((r) => r.lane === lane);
        expect(l.map((r) => r.shard), job + ' ' + lane + ': shards 1..N, none missing').toEqual(l.map((_, i) => i + 1));
        expect(new Set(l.map((r) => r.of)), job + ' ' + lane + ': one N').toEqual(new Set([l.length]));
      }
      expect(list.filter((r) => r.lane === 'rest').every((r) => r.projects === '--project=mocked --project=phone'), job + ': rest runs desktop and phone').toBe(true);
      expect(list.filter((r) => r.lane === 'crawl').every((r) => r.projects === '--project=mocked'), job + ': crawl runs the desktop crawl').toBe(true);
      expect(wf).toContain(SHARD_CMD);
      expect(wf).toContain('PW_LANE: ${{ matrix.lane }}');
      expect(wf).toContain('PW_PART: ${{ matrix.shard }}/${{ matrix.of }}');
      // At least 2x the slowest shard's last measured run, and 2x its share of the 53-minute single-job run.
      const t = Number(new RegExp('\\n  ' + job + ':[\\s\\S]*?\\n    timeout-minutes:\\s*(\\d+)').exec(wf)[1]);
      expect(t, job + ' timeout vs measured slowest shard').toBeGreaterThanOrEqual(2 * SLOWEST_SHARD_MIN);
      expect(t, job + ' timeout').toBeGreaterThanOrEqual(Math.ceil((2 * 53) / list.length));
    }
    // The lanes split on one regex, used both ways, so every test is in exactly one lane (unset = everything, for local runs).
    const cfg = read('playwright.config.js');
    expect(cfg).toContain("LANE === 'crawl' ? { testMatch: CRAWL } : LANE === 'rest' ? { testIgnore: CRAWL } : {}");
    expect(cfg).toMatch(/name: 'mocked',\n\s+testDir: '\.\/tests\/mocked',\n\s+\.\.\.laneFilter,\n\s+\.\.\.restPart\('mocked'\),/);
    expect(cfg).toMatch(/name: 'phone',\n\s+testDir: '\.\/tests\/phone',\n\s+\.\.\.restPart\('phone'\),/);
    expect(cfg).toMatch(/name: 'live-smoke',\n\s+testDir: '\.\/tests\/live',\n\s+\.\.\.restPart\('live'\),/);   // 20 Dec 2026: one part, not every part
    // The required check: the merge job keeps the name, waits for every shard, still reports when one fails, and is red unless all passed.
    expect(tests).toMatch(/\n  tests:\n    name: Browser tests \(pretend Google and Drive\)\n    needs: \[shards, unit\]\n    if: \$\{\{ !cancelled\(\) \}\}/);
    expect(tests).toContain('test "${{ needs.shards.result }}" = success');
    // 27 Nov 2026: the node unit tests are part of the same required check (save script and page helpers, no browser)
    expect(tests).toContain('test "${{ needs.unit.result }}" = success');
    expect(tests).toMatch(/\n  unit:\n[\s\S]*?run: npm test\n        working-directory: cdhub-write\n[\s\S]*?run: npm run test:unit\n/);
    expect(JSON.parse(read('cdhub-write/package.json')).scripts.test).toBe('node --test tests/*.test.js');
    expect(tests).toMatch(/fail-fast: false/);
    expect(pages()).toContain('test "${{ needs.gate-shards.result }}" = success');
  });

  // 20 Dec 2026: the rest lane's parts are chosen by measured time (tests/support/lanes.js). A file in no part would never
  // run, and a file in two would run twice: every rest spec file must be in exactly one of the workflow's N parts.
  test('the rest lane parts hold every rest spec file exactly once, and the plan is made for the same number of parts @regression', () => {
    const lanes = require('../support/lanes');
    const tests = read('.github/workflows/tests.yml');
    const ns = [...tests.matchAll(/- \{ lane: rest, shard: \d+, of: (\d+),/g)].map((m) => Number(m[1]));
    expect(ns.length, 'rest rows').toBeGreaterThan(0);
    const n = ns[0];
    const rest = lanes.specFiles().filter((f) => !lanes.CRAWL.test(f));
    expect(rest.length).toBeGreaterThan(100);
    const parts = Array.from({ length: n }, (_, i) => lanes.restPart(i + 1, n));
    const seen = parts.flat();
    expect(seen.length, 'no file in two parts').toBe(new Set(seen).size);
    expect([...seen].sort(), 'every rest file in a part').toEqual([...rest].sort());
    expect(parts.every((p) => p.length > 0), 'no empty part').toBe(true);
    expect(require('../support/lane-plan.json').parts, 'tests/support/lane-plan.json made for ' + n + ' parts (tools/lane-plan/make.js)').toBe(n);
    expect(lanes.parsePart('2/' + n)).toEqual({ k: 2, n });
    expect(() => lanes.parsePart('0/' + n)).toThrow();
  });

  // 20 Dec 2026: every merge waited about 14 min for Publish site. The hosted runners have 4 processors, but Playwright's
  // default is half of them, so each shard ran 2 tests at a time (slowest 12.6 min). On CI the suite runs 4 at a time.
  // 21 Dec 2026: at 4 the fold check (fold.spec, Dogs) failed both tries on the first publish run and nothing was published.
  // Back to 2, the known-good setting, stated outright so a change to it is a decision, not a default.
  test('browser test shards on CI run 2 tests at a time, the known-good setting @regression', () => {
    const show = "const c=require('./playwright.config.js'); process.stdout.write(String(c.workers));";
    const run = (env) => execFileSync(process.execPath, ['-e', show], { cwd: REPO, env: { ...process.env, ...env }, encoding: 'utf8' });
    expect(run({ CI: 'true' }), 'workers on CI').toBe('2');
    expect(read('.github/workflows/tests.yml'), 'shards run on the 4-processor hosted runner').toMatch(/\n  shards:[\s\S]*?runs-on: ubuntu-24.04\n/);
  });

  // 2 Dec 2026: a publish run with one red shard ran all 8 shards anyway and held the publish queue about 18 more minutes.
  // The publish gate stops at the first red shard; the gate job still needs every shard to have passed.
  test('the publish gate stops at the first failed shard, and still publishes only when every shard passed @regression', () => {
    const wf = pages();
    expect(wf).toMatch(/\n  gate-shards:[\s\S]*?\n    strategy:\n(?:\s+#[^\n]*\n)*\s+fail-fast: true\n/);
    expect(wf).toContain('test "${{ needs.gate-shards.result }}" = success');
    expect(read('.github/workflows/tests.yml')).toMatch(/fail-fast: false/);   // a PR still lists every failure
  });

  // 20-22 Nov 2026: the gate's 35-minute limit cut off every publish once the suite ran past it, so github.io (where
  // the printed QR codes point) went stale for two days while main moved on. The gate runs the same suite as the
  // required check, so it gets at least the same time limit.
  test('the publish gate has at least as long as the required check to run the suite @regression', () => {
    // Since 27 Nov 2026 the suite runs in shards: each gate shard gets at least as long as each required-check shard.
    const minutes = (wf, job) => Number(new RegExp('\\n  ' + job + ':[\\s\\S]*?\\n    timeout-minutes:\\s*(\\d+)').exec(wf)[1]);
    expect(minutes(pages(), 'gate-shards')).toBeGreaterThanOrEqual(minutes(read('.github/workflows/tests.yml'), 'shards'));
  });

  test('nothing can bypass the gate: no always(), no continue-on-error, only push to main or a manual run', () => {
    const wf = pages();
    expect(wf).not.toMatch(/if:\s*\$?\{?\{?\s*always\(\)[^\n]*\n[^\n]*uses:\s*actions\/deploy-pages/);
    expect(wf).not.toMatch(/continue-on-error/);
    expect(wf).not.toMatch(/workflow_run/);
    expect(wf).toMatch(/on:\s*\n\s*push:\s*\n\s*branches:\s*\[main\]\s*\n\s*workflow_dispatch:/);
  });

  test('only the four pages and the shared sign-in are published (never tests, docs or .github) and all four live files are in it', () => {
    const m = /cp -r ([^\n]+) _site\//.exec(pages());
    expect(m, 'the copy line').toBeTruthy();
    const copied = m[1].trim().split(/\s+/);
    expect(copied.sort()).toEqual(['auth.js', 'breed-better', 'cdhub', 'config.js', 'enquiries', 'estate', 'factory', 'food', 'house.css', 'icons', 'index.html', 'manifest.webmanifest', 'marketplace', 'money', 'section-menu.js', 'studio', 'sw.js', 'tokens.css', 'toolkit.js']);
    LIVE_FILES.forEach((f) => expect(copied.some((c) => f === c || f.startsWith(c + '/')), f + ' must be published').toBe(true));
    // and the live-match test compares exactly these files
    LIVE_FILES.forEach((f) => expect(read('tests/live/live-smoke.spec.js')).toContain(`'${f}'`));
  });

  // A hub is a top-level folder with its own index.html. Each one must be copied and checked by pages.yml,
  // or it merges green and stays 404 (the Web Estate hub did, 30 Oct 2026).
  test('every hub folder on main is copied and checked by pages.yml', () => {
    const wf = pages();
    const copied = /cp -r ([^\n]+) _site\//.exec(wf)[1].trim().split(/\s+/);
    // Tracked files only, so local leftovers (playwright-report/) never count as a hub.
    const hubs = execFileSync('git', ['ls-files', '*/index.html'], { cwd: REPO, encoding: 'utf8' }).split('\n')
      .map((f) => f.split('/')).filter((p) => p.length === 2 && !['tests', 'tools', 'docs', 'icons'].includes(p[0])).map((p) => p[0]);
    expect(hubs.length).toBeGreaterThan(5);
    const missing = hubs.filter((h) => !copied.includes(h) || !wf.includes(`test -f _site/${h}/index.html`));
    expect(missing, 'hub folders missing from pages.yml (cp line or test line)').toEqual([]);
  });

  // Issue #1512 (19 Dec 2026): #1478 added section-menu.js at the repo root and cdhub loads it as '../section-menu.js', but
  // pages.yml never copied it, so the live site answered 404 and the Compliance menu never loaded. Every root-level file a
  // published page or script loads by a '../' path (one or more levels up) must be copied by pages.yml.
  test('every root-level file a page loads as ../name is copied by pages.yml @regression', () => {
    const wf = pages();
    const copied = /cp -r ([^\n]+) _site\//.exec(wf)[1].trim().split(/\s+/);
    const tracked = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
    const root = new Set(tracked.filter((f) => !f.includes('/')));
    const pagesFiles = tracked.filter((f) => /\.(html|js)$/.test(f) && copied.some((c) => f.startsWith(c + '/')));
    const missing = new Set();
    pagesFiles.forEach((f) => {
      const text = read(f);
      for (const m of text.matchAll(/['"]((?:\.\.\/)+[A-Za-z0-9_.-]+\.(?:js|css|json|webmanifest))['"]/g)) {   // ../name, ../../name (Bugbot on #1513)
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
        if (!target.includes('/') && root.has(target) && !copied.includes(target)) missing.add(`${target} (loaded by ${f})`);
      }
    });
    expect([...missing], 'root files loaded by a published page but not copied by pages.yml').toEqual([]);
  });

  // Cloudflare Pages runs tools/build-site/build.sh. It must publish exactly the pages.yml list: no tests, docs or tools.
  test('the Cloudflare build publishes the same files as pages.yml plus build.json, and nothing else', () => {
    const out = path.join(REPO, '_site');
    execFileSync('sh', [path.join(REPO, 'tools/build-site/build.sh')], { stdio: 'pipe' });
    const copied = /cp -r ([^\n]+) _site\//.exec(pages())[1].trim().split(/\s+/);
    expect(fs.readdirSync(out).sort()).toEqual([...copied, 'build.json'].sort());
    expect(JSON.parse(fs.readFileSync(path.join(out, 'build.json'), 'utf8'))).toMatchObject({ sha: expect.stringMatching(/^[0-9a-f]{7}$/), at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/) });
    LIVE_FILES.forEach((f) => expect(fs.existsSync(path.join(out, f)), f + ' must be built').toBe(true));
    fs.rmSync(out, { recursive: true, force: true });
  });

  // the owner's minutes plan (2 Nov 2026): once the repo is private, pushes skip the browser suite (weekly and hand-started runs keep it).
  test('private repo: pushes and PRs skip the browser suite; schedule and hand-started runs keep it', () => {
    const scope = (event, ref, priv) => execFileSync('bash', [path.join(REPO, 'tools/ci-local/docs-only.sh'), event, ref],
      { cwd: REPO, env: { ...process.env, GITHUB_OUTPUT: '', REPO_PRIVATE: priv } }).toString().trim();
    expect(scope('push', 'refs/heads/main', 'true')).toBe('browser=false');
    expect(scope('push', 'refs/heads/some-branch', 'true')).toBe('browser=false');
    expect(scope('pull_request', 'refs/pull/1/merge', 'true')).toBe('browser=false');
    expect(scope('schedule', 'refs/heads/main', 'true')).toBe('browser=true');
    expect(scope('workflow_dispatch', 'refs/heads/main', 'true')).toBe('browser=true');
    expect(scope('push', 'refs/heads/main', 'false')).toBe('browser=true');
    expect(read('.github/workflows/tests.yml')).toMatch(/REPO_PRIVATE: \$\{\{ github\.event\.repository\.private \}\}/);
    expect(pages()).toMatch(/\n  gate-shards:[\s\S]*?if: \$\{\{ !github\.event\.repository\.private \}\}/);
    expect(pages()).toMatch(/\n  gate:[\s\S]*?if: \$\{\{ !cancelled\(\) && !github\.event\.repository\.private \}\}/);
  });

  // Minutes trim (20 Nov 2026): the suite runs for pull requests and nightly, never on a plain push, and never twice for main.
  test('minutes trim: browser suite on pull requests, nightly and by hand only; main is not run twice; small checks are not doubled', () => {
    const on = (f) => { const t = read('.github/workflows/' + f); return t.slice(t.indexOf('\non:\n'), t.indexOf('\npermissions:')); };
    const tests = on('tests.yml');
    expect(tests).toMatch(/\n {2}pull_request:\n/);
    expect(tests, 'a merge queue, if ever used, still gets the required check').toMatch(/\n {2}merge_group:/);
    expect(tests).toMatch(/\n {2}schedule:\n/);
    expect(tests).toMatch(/\n {2}workflow_dispatch:\n/);
    expect(tests, 'tests.yml must not run on pushes: the publish gate already runs the suite on main').not.toMatch(/\n {2}push:/);
    expect(read('.github/workflows/tests.yml')).toMatch(/group: tests-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n {2}cancel-in-progress: true/);
    // The publish gate still runs the full suite on every push to main while the repo is public.
    expect(pages()).toMatch(/push:\n\s+branches: \[main\]/);
    expect(pages()).toMatch(SAME_SUITE);
    // Small checks: once per pull request push and on main, not on every branch push as well.
    for (const f of ['gate.yml', 'lint.yml']) {
      expect(on(f), f).toMatch(/\n {2}push:\n {4}branches: \[main\]\n/);
      expect(on(f), f).toMatch(/\n {2}pull_request:\n/);
    }
    // The privacy guard is deliberately NOT trimmed: in a public repo a pushed branch is public at once, pull request or not.
    expect(on('privacy-guard.yml')).toMatch(/\n {2}push:\n {2}pull_request:\n/);
  });

  test('minutes trim: a pull request is judged like a branch push, and a quiet night skips the browser only when asked to', () => {
    const run = (event, ref, env) => execFileSync('bash', [path.join(REPO, 'tools/ci-local/docs-only.sh'), event, ref],
      { cwd: REPO, env: { ...process.env, GITHUB_OUTPUT: '', REPO_PRIVATE: 'false', NIGHTLY_SKIP_IDLE: '', NOW_EPOCH: '', ...env } }).toString().trim();
    const last = Number(execFileSync('git', ['log', '-1', '--format=%ct', 'HEAD'], { cwd: REPO }).toString().trim());
    // Nightly: fresh commit = run; older than 26 hours = skip; without the switch = always run.
    expect(run('schedule', 'refs/heads/main', { NIGHTLY_SKIP_IDLE: 'true', NOW_EPOCH: String(last + 3600) })).toBe('browser=true');
    expect(run('schedule', 'refs/heads/main', { NIGHTLY_SKIP_IDLE: 'true', NOW_EPOCH: String(last + 27 * 3600) })).toBe('browser=false');
    expect(run('schedule', 'refs/heads/main', { NOW_EPOCH: String(last + 27 * 3600) })).toBe('browser=true');
    // A hand-started run always runs the browser, whatever the age of the last commit.
    expect(run('workflow_dispatch', 'refs/heads/main', { NIGHTLY_SKIP_IDLE: 'true', NOW_EPOCH: String(last + 27 * 3600) })).toBe('browser=true');
    expect(read('.github/workflows/tests.yml')).toMatch(/NIGHTLY_SKIP_IDLE: 'true'/);
    // The script takes the pull request path (same rule as a branch push) instead of always saying true.
    expect(read('tools/ci-local/docs-only.sh')).toMatch(/\[ "\$event" = pull_request \]; then/);
    expect(run('pull_request', 'refs/pull/1/merge', {})).toMatch(/^browser=(true|false)$/);
    // Private repo: a merge-queue run skips the browser like pushes and pull requests do; public: it runs it.
    expect(run('merge_group', 'refs/heads/gh-readonly-queue/main/pr-1', { REPO_PRIVATE: 'true' })).toBe('browser=false');
    expect(run('merge_group', 'refs/heads/gh-readonly-queue/main/pr-1', {})).toBe('browser=true');
  });

  // 1 Dec 2026: deploy-pages looked for the package before GitHub listed it, and a job re-run added a second package of
  // the same name to the run. One name per attempt, and a wait until it is listed before the deploy.
  test('publish uses one package name per attempt and waits until it is listed before deploying', () => {
    const wf = pages();
    expect(wf).toMatch(/upload-pages-artifact@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+path: _site\n\s+name: github-pages-\$\{\{ github\.run_attempt \}\}/);
    expect(wf).toMatch(/actions\/runs\/\$\{\{ github\.run_id \}\}\/artifacts\?name=\$NAME/);
    expect(wf).toMatch(/deploy-pages@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}/);
    expect(wf.indexOf('Wait until the package is listed')).toBeLessThan(wf.indexOf('id: deployment'));
    expect(wf).toMatch(/publish:[\s\S]*?needs:\s*gate\n/);   // still gated
    expect(wf).toMatch(/concurrency:\n\s+group: pages-publish\n\s+cancel-in-progress: false/);   // still one publish at a time, none cancelled
  });

  test('every action in pages.yml is pinned to a full commit id', () => {
    const loose = [...pages().matchAll(/uses:\s*([^\s#]+)/g)].map((x) => x[1]).filter((u) => !/@[0-9a-f]{40}$/.test(u));
    expect(loose).toEqual([]);
  });

  test('the live check after deploy runs the live feature check, and at least 8 tests carry the live tag', () => {
    const wf = read('.github/workflows/live-after-deploy.yml');
    expect(wf).toMatch(/npx playwright test --project=live-features/);
    expect(wf).toMatch(/LIVE_FEATURES: '1'/);
    expect(wf).toMatch(/report-issue\.js --state red --label live-site-red --title "cdhub: live feature check failed" --sha "\$DEPLOYED_SHA" --failed /);
    expect(read('playwright.config.js')).toMatch(/name: 'live-features'[\s\S]*?grep: \/@live\\b\//);
    const live = fs.readdirSync(path.join(REPO, 'tests', 'mocked')).filter((f) => f.endsWith('.spec.js'))
      .flatMap((f) => [...read('tests/mocked/' + f).matchAll(/^\s*test\((['`])(?:(?!\1).|\\\1)*@live\b/gm)]);
    expect(live.length).toBeGreaterThanOrEqual(8);
  });

  // 27 Nov 2026 (issue #847): the job checked out main HEAD, newer than the deployed commit after a cancelled publish,
  // so @live tests ran against older pages and failed. It must check out and report the commit the publish run deployed.
  test('the live check after deploy tests the deployed commit, reports it, and an apt outage cannot skip the checks @regression', () => {
    const wf = read('.github/workflows/live-after-deploy.yml');
    expect(wf).toMatch(/DEPLOYED_SHA: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}/);
    expect(wf).toMatch(/uses: actions\/checkout@[0-9a-f]{40} # [^\n]+\n {8}with:\n {10}ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}/);
    expect(wf).toContain('test "$(git rev-parse HEAD)" = "$DEPLOYED_SHA"');
    // Both red paths name the deployed commit.
    expect(wf.match(/report-issue\.js --state red [^\n]*--sha "\$DEPLOYED_SHA"/g) || []).toHaveLength(2);
    // Run 728: an apt 403 in install-deps skipped the live-smoke step, so the issue could never close.
    expect(wf).toMatch(/browser-deps\.sh deps/);
    expect(wf).toMatch(/continue-on-error: true\n {8}run: bash tools\/ci-local\/browser-deps\.sh deps/);
    expect(wf).not.toMatch(/summary\.js smoke-results\.json &&/);
  });

  // 8 Dec 2026: the 15-minute job limit cancelled three live checks in a row; a slow apt mirror spent 13-15 minutes on
  // optional fonts before any test ran. The library step has its own short limit and the job has room for both checks.
  test('a slow apt mirror cannot use up the live check after deploy before its tests run @regression', () => {
    const wf = read('.github/workflows/live-after-deploy.yml');
    const job = Number(/\n  live:\n[\s\S]*?\n    timeout-minutes:\s*(\d+)\n/.exec(wf)[1]);
    const step = /\n      - name: Install the browser's system libraries[^\n]*\n[\s\S]*?\n {8}timeout-minutes:\s*(\d+)\n {8}continue-on-error: true\n {8}run: bash tools\/ci-local\/browser-deps\.sh deps/.exec(wf);
    expect(step, 'the library step has its own time limit').not.toBeNull();
    expect(Number(step[1])).toBeLessThanOrEqual(5);
    expect(job).toBeGreaterThanOrEqual(30);
    expect(job - Number(step[1])).toBeGreaterThanOrEqual(20);
  });

  // 29 Nov 2026: a run triggered by a cancelled publish skips its job but still joined the one shared group, and its
  // cancel-in-progress cancelled the real check in progress (run 778, the #887 deploy). A run that will skip must sit in
  // a group of its own: the group uses the job's own run condition, and anything else gets a per-run group.
  test('a live check that will skip cannot cancel a real one in progress @regression', () => {
    const wf = read('.github/workflows/live-after-deploy.yml');
    const cond = /\n {4}if: \$\{\{ (.+) \}\}\n/.exec(wf)[1];
    const group = /\nconcurrency:\n {2}group: \$\{\{ (.+) \}\}\n/.exec(wf);
    expect(group, 'the concurrency group is an expression').not.toBeNull();
    expect(group[1]).toBe(`(${cond}) && 'live-after-deploy' || format('live-after-deploy-skip-{0}', github.run_id)`);
  });

  test('the live check after deploy listens for the new publish workflow by its exact name', () => {
    const name = /^name:\s*(.+)$/m.exec(pages())[1].trim();
    expect(read('.github/workflows/live-after-deploy.yml')).toContain(`'${name}'`);
  });

  test('no page references a file that is not published', () => {
    const bad = [];
    ['index.html', 'cdhub/index.html', 'money/index.html'].forEach((f) => {
      [...read(f).matchAll(/\b(?:src|href)="([^"#:?]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?|mailto|tel|data)/.test(u) && !/^['"+\s]/.test(u)).forEach((u) => {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), u)).replace(/^\.\/$/, '.');
        const published = ['index.html', 'auth.js', 'config.js', 'toolkit.js', 'tokens.css', 'house.css', 'manifest.webmanifest', 'sw.js', 'icons/', 'cdhub/', 'money/', 'factory/', 'marketplace/', 'food/', 'studio/', 'estate/', 'enquiries/', 'breed-better/'].some((p) => target === p || target.startsWith(p) || target === '.' || target === '');
        if (!published) bad.push(`${f} refers to ${u}`);
      });
    });
    expect(bad).toEqual([]);
  });
});

test.describe('Save script publishes only after the tests, to the same deployment @ci-guard', () => {
  const wf = () => read('.github/workflows/script-publish.yml');
  test('it runs only after "Publish site (after tests)" passed on a push to main, or by hand; never on a pull request', () => {
    const w = wf();
    expect(w).toMatch(/workflow_run:\s*\n\s*workflows: \['Publish site \(after tests\)'\]/);
    expect(w).toMatch(/workflow_run\.conclusion == 'success'/);
    expect(w).not.toMatch(/^\s*pull_request(_target)?:/m);
    expect(read('.github/workflows/pages.yml')).toMatch(/^name: Publish site \(after tests\)$/m);
  });
  test('SETUP.md tells the owner every secret the publish needs, where they live, and the 7-day Testing trap @regression', () => {
    const doc = read('cdhub-write/docs/SETUP.md');
    GAS_SECRETS.filter((k) => k !== 'GAS_OWNER_DEPLOYMENT_ID').forEach((k) => expect(doc, k).toContain('`' + k + '`'));
    expect(doc).toContain('apps-script-prod');
    expect(doc).toMatch(/In production/);
    expect(doc).toContain('script.projects');
    expect(doc).toContain('script.deployments');
    expect(doc).not.toMatch(/Version: New version > Deploy/);   // no more hand publishing
  });
  test('its only triggers are a green test run on a push to main, or by hand; the secrets sit in the main-only Environment', () => {
    const w = wf();
    const on = w.slice(w.indexOf('\non:') + 4, w.indexOf('\npermissions:'));
    expect([...on.matchAll(/^  ([a-z_]+):/gm)].map((m) => m[1])).toEqual(['workflow_run', 'workflow_dispatch']);
    expect(on).toMatch(/branches: \[main\]/);
    expect(w).toMatch(/github\.event\.workflow_run\.head_branch == 'main' && github\.event\.workflow_run\.event == 'push'/);
    expect(w).toMatch(/^    environment: apps-script-prod$/m);
    expect(w).toMatch(/GAS_ROLLBACK_VERSION: \$\{\{ inputs\.version \}\}/);   // passed as data, never pasted into a command
    expect(w).not.toMatch(/run:[^\n]*inputs\.version/);
  });
  test('one publish at a time, never cancelled half way', () => {
    expect(wf()).toMatch(/concurrency:\s*\n\s*group: script-publish\s*\n\s*cancel-in-progress: false/);
  });
  test('the save-script tests run before the publish, and the secret values are masked', () => {
    const w = wf();
    expect(w.indexOf('npm ci && npm test')).toBeGreaterThan(0);
    expect(w.indexOf('npm ci && npm test')).toBeLessThan(w.indexOf('node tools/script-publish/publish.mjs'));
    expect(w).toMatch(/::add-mask::/);
    const used = [...new Set([...w.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))].sort();
    expect(used).toEqual(GAS_SECRETS.slice().sort());
  });
  test('the publish tool updates the existing deployment and never makes a new one', () => {
    const t = read('tools/script-publish/publish.mjs');
    expect(t).toMatch(/base \+ '\/deployments\/' \+ encodeURIComponent\(depId\), \{ method: 'PUT'/);
    expect(t).toMatch(/if \(depId !== env\.GAS_DEPLOYMENT_ID && depId !== env\.GAS_OWNER_DEPLOYMENT_ID\) throw/);   // only the two named deployments
    expect(t).not.toMatch(/'\/deployments'\s*,\s*\{\s*method:\s*'POST'/);
    expect(t).not.toMatch(/base \+ '\/deployments',/);
  });
  test('the publish tool reads the new version back by SHA-256 and checks who can open each deployment after every move @regression', () => {
    const t = read('tools/script-publish/publish.mjs');
    expect(t).toMatch(/content\?versionNumber=/);   // the new version is read back before any move
    expect(t).toMatch(/hashMismatches\(made\.files, repo\)/);
    expect(t).toMatch(/async function sameAccess\(/);   // Execute as / Who has access, after every move
    expect(t.match(/await sameAccess\(/g).length).toBeGreaterThanOrEqual(2);   // the publish and the hand rollback
  });
});

// 29 Nov 2026 (save audit): the owner could not tell which saves worked live. Every table and action the save script accepts
// is listed in tests/live/save-coverage.js with the @live test that proves the deployed page sends it, or why there is none.
test('every save the script accepts has a named @live test, or says why not (tests/live/save-coverage.js)', () => {
  const cover = require('../live/save-coverage');
  const specs = read('cdhub-write/apps-script/Specs.gs');
  const tableBlock = specs.slice(specs.indexOf('var TABLES = {'), specs.indexOf('var PROPOSED_TABLES'));
  const scriptTables = [...tableBlock.matchAll(/^ {2}([a-z_]+): \{$/gm)].map((m) => m[1]);
  const web = read('cdhub-write/apps-script/Web.gs'), sink = read('cdhub-write/apps-script/Sink.gs');
  const scriptActions = new Set([...web.matchAll(/action === '([a-z_]+)'/g), ...sink.matchAll(/req\.action [!=]== '([a-z_]+)'/g)].map((m) => m[1]));
  scriptActions.delete('read');
  expect(scriptTables.length, 'Specs.gs TABLES was not found').toBeGreaterThan(20);
  expect(scriptActions.has('add') && scriptActions.has('weighing'), 'Web.gs / Sink.gs actions were not found').toBe(true);
  expect(scriptTables.filter((t) => !(t in cover.tables)), 'tables the script accepts with no line in save-coverage.js').toEqual([]);
  expect([...scriptActions].filter((a) => !(a in cover.actions)), 'actions the script accepts with no line in save-coverage.js').toEqual([]);
  expect(Object.keys(cover.tables).filter((t) => !scriptTables.includes(t)), 'save-coverage.js tables the script no longer has').toEqual([]);
  expect(Object.keys(cover.actions).filter((a) => !scriptActions.has(a)), 'save-coverage.js actions the script no longer has').toEqual([]);

  const titles = {};   // file -> every test title in it (any test helper: test, plain, asOwner, fresh ...)
  fs.readdirSync(path.join(REPO, 'tests', 'mocked')).filter((f) => f.endsWith('.spec.js')).forEach((f) => {
    const s = read('tests/mocked/' + f);
    titles[f.replace(/\.spec\.js$/, '')] = [...s.matchAll(/\b[A-Za-z_$][\w$]*(?:\.(?:only|skip|fixme))?\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*async/g)].map((m) => m[2].replace(/\\(.)/g, '$1'));
  });
  const problems = [];
  [['table', cover.tables], ['action', cover.actions], ['check', cover.checks]].forEach(([kind, list]) => Object.entries(list).forEach(([key, v]) => {
    if (v && typeof v === 'object') { if (!v.none || !v.owner) problems.push(`${kind} ${key}: a line with no test must give none and owner`); return; }
    const [file, start] = String(v).split(' › ');
    const hits = (titles[file] || []).filter((t) => t.startsWith(start));
    if (hits.length !== 1) problems.push(`${kind} ${key}: "${v}" matches ${hits.length} tests`);
    else if (!/(^|\s)@live\b/.test(hits[0])) problems.push(`${kind} ${key}: "${hits[0]}" is not tagged @live`);
  }));
  expect(problems).toEqual([]);
});
