// node summarize.js results-slow.json  -> timeline per scenario
const r = require(require('path').resolve(process.argv[2]));
for (const [s, x] of Object.entries(r)) {
  const ev = x.ev, mk = (n) => (ev.find((e) => e[0] === n) || [])[1];
  const waits = ev.filter((e) => String(e[0]).startsWith('wait:')).map((e) => e[1] + 'ms ' + e[0]);
  const dr = x.net.filter((n) => n.url.startsWith('drive:')), st = x.net.filter((n) => !n.url.startsWith('drive:'));
  const sum = (a) => a.reduce((t, n) => t + n.bytes, 0);
  const lazy = x.net.filter((n) => /items-view|job-calendar|dog-jobs|due-list|soc-plan|soc-page/.test(n.url));
  console.log('\n== scenario', s, 'files', x.files, 'later', x.later, 'reads at once', x.slot, x.errs.length ? 'ERR ' + x.errs : '');
  console.log(' boot', mk('boot'), 'home-shown', mk('home-shown'), 'tap', x.tap ? Math.round(x.tap) : '-', 'compliance-shown', mk('compliance-shown'));
  console.log(' waits:', waits.join(' | '));
  console.log(' static', st.length, 'req', sum(st), 'B; drive', dr.length, 'req', sum(dr), 'B, first start', Math.min(...dr.map((n) => n.start)), 'last end', Math.max(...dr.map((n) => n.end)));
  dr.filter((n) => n.bytes > 30000 || /LIST/.test(n.url)).forEach((n) => console.log('  ', n.url.slice(0, 50), n.bytes, n.start, '->', n.end));
  lazy.forEach((n) => console.log('   lazy', n.url, n.bytes, n.start, '->', n.end));
  console.log(' long tasks >1s:', x.lt.filter((l) => l[1] > 1000).map((l) => l[0] + '+' + l[1]).join(' '), ' total longtask ms', x.lt.reduce((t, l) => t + l[1], 0));
  const big = ev.filter((e) => String(e[0]).startsWith('fn:') && e[2] > 500).map((e) => e[0].slice(3) + '@' + e[1] + '=' + e[2]);
  console.log(' fns >500ms:', big.join(' '));
}
