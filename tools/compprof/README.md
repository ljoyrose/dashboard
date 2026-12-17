# compprof: profile a hub page opening on a slow device (local only)

Invented, live-sized data only. Nothing leaves the machine: the site is served from this checkout and Drive is the
repo's pretend Drive with the fixtures below.

1. `node tools/compprof/gen.js` writes `tools/compprof/fixtures/` (about 1.3 MB: 50 dogs, 40 rooms, 5,400 job-log rows,
   3,000 readings, 110 tables). Do not commit the fixtures or results.
2. `node tools/compprof/profile.js <slow|4g> <A|B|C|D|all>` opens the hub in Chromium with the CPU slowed 4x
   (`CPU=1` for no slowdown). A = cold load straight to Compliance; B = tap from Home; C = tap after everything loaded;
   D = reopen with an old device copy. `WT=<path>` profiles another checkout; `TAG=x` names the results file.
3. `node tools/compprof/summarize.js tools/compprof/results-<net>.json` prints the timeline, long tasks and slow functions.
   `hot.js` prints the hottest functions of a CPU profile.

To profile another page, change the route the scenarios open in profile.js and what gen.js fills.
