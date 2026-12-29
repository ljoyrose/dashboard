const fs = require('fs');
const { execFileSync } = require('child_process');

const BAD = { unexpected: 1, flaky: 1 };

function tests(data) {
  const out = [];
  (function walk(suites, trail) {
    (suites || []).forEach((s) => {
      const here = s.title && !/\.spec\.js$/.test(s.title) ? trail.concat(s.title) : trail;
      (s.specs || []).forEach((spec) => (spec.tests || []).forEach((t) => {
        out.push({ file: spec.file, line: spec.line, project: t.projectName, title: here.concat(spec.title).join(' › '), bad: !!BAD[t.status], ran: t.status !== 'skipped' });
      }));
      walk(s.suites, here);
    });
  })(data && data.suites, []);
  return out;
}

const key = (t) => [t.project, t.file, t.title].join('|');

function judge(failed, shifted, plain) {
  const has = (list) => new Map(list.map((t) => [key(t), t]));
  const s = has(shifted), p = has(plain), out = { faults: [], other: [], unknown: [] };
  failed.forEach((t) => {
    const a = s.get(key(t)), b = p.get(key(t));
    if (!a || !a.ran) out.unknown.push(t);
    else if (!a.bad) out.other.push(t);
    else if (!b || !b.ran) out.unknown.push(t);
    else (b.bad ? out.other : out.faults).push(t);
  });
  return out;
}

function rerun(list, days, file) {
  const env = { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file };
  ['PW_LANE', 'PW_PART', 'DATE_SHIFT_DAYS'].forEach((k) => delete env[k]);
  if (days) env.DATE_SHIFT_DAYS = String(days);
  const where = [...new Set(list.map((t) => `${t.file.replace(/^(?!tests\/)/, 'tests/')}:${t.line}`))];
  const projects = [...new Set(list.map((t) => `--project=${t.project}`))];
  if (fs.existsSync(file)) fs.unlinkSync(file);
  try { execFileSync('npx', ['playwright', 'test', ...projects, ...where, '--workers=1', '--retries=0', '--reporter=json'], { env, stdio: ['ignore', 'ignore', 'inherit'] }); } catch (e) { if (!fs.existsSync(file)) throw e; }
  return tests(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function main(file, out) {
  const days = Number(process.env.DATE_SHIFT_DAYS);
  if (!days) { console.error('Set DATE_SHIFT_DAYS'); return 2; }
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  if ((data.errors || []).length) { console.error('The run itself broke: ' + data.errors.map((e) => e.message).join(' ').slice(0, 400)); return 2; }
  const all = tests(data);
  const ran = all.filter((t) => t.ran);
  if (!ran.length) { console.error('No test ran, so nothing was checked'); return 2; }
  const failed = ran.filter((t) => t.bad);
  const shifted = failed.length ? rerun(failed, days, out + '.shifted') : [];
  const still = shifted.filter((t) => t.bad);
  const plain = still.length ? rerun(still, 0, out + '.plain') : [];
  const r = judge(failed, shifted, plain);
  fs.writeFileSync(out, JSON.stringify({ suites: [...r.faults, ...r.unknown].map((t) => ({ title: t.file, specs: [{ title: t.title, file: t.file, tests: [{ status: 'unexpected', results: [] }] }] })) }));
  const show = (name, list) => { console.log(`${name}: ${list.length}`); list.forEach((t) => console.log(`  ${t.file}:${t.line} ${t.title}`)); };
  console.log(`Ran ${ran.length} tests ${days} days ahead, ${failed.length} failed`);
  show('Date faults', r.faults);
  show('Not date faults', r.other);
  show('Could not tell', r.unknown);
  return r.faults.length || r.unknown.length ? 1 : 0;
}

function join(out, files) {
  const suites = files.filter((f) => fs.existsSync(f)).flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).suites);
  fs.writeFileSync(out, JSON.stringify({ suites }));
  return 0;
}

module.exports = { tests, judge };
if (require.main === module) {
  const [a, b, ...rest] = process.argv.slice(2);
  process.exit(a === '--join' ? join(b, rest) : main(a, b));
}
