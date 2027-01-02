// Phone install support. Keeps ONLY the site's own page files so the dashboard opens fast and opens at all
// when offline. It never stores Google Drive data, the sign-in token, or anything from another address:
// Google requests are not touched (no respondWith), so they go straight to the network as before.
var CACHE = 'ljr-shell-v18'; // v18: Jobs and SOP done tick with a day. v17: yearly print grids, temperatures, medicines and SOP print view. v16: SOP Checked today and Print records, and CD Hub check settings. v15 was used on both. v14: CD Hub demo mode (?demo=1). v13: CD Hub and the staff page share one kept code and address; switch-off kept as cdhub.save.off. v12: CD Hub dog size from the one helper shared with the print cards. v11: CD Hub panel reads the kept code; manifest sent with the sign-in cookie. v10: Dashboard Tech (More > Tech). v9: CD Hub tab list. v8: SOP category and role on the public index. Bump this when the page files change.
var CACHE = 'ljr-shell-v42';
var SHELL = [
  './', 'index.html', 'auth.js', 'config.js', 'ver.js', 'toolkit.js', 'tokens.css', 'house.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'money/', 'money/index.html', 'money/core.js', 'cdhub/', 'cdhub/index.html', 'cdhub/toast.js', 'cdhub/hub-nav.js', 'cdhub/frame.js', 'cdhub/frame.css', 'cdhub/due-groups.js', 'cdhub/outbox-photos.js', 'cdhub/keep-rest.js', 'cdhub/photo-evidence.js', 'cdhub/move-list.js', 'cdhub/area-walk.js', 'cdhub/staff/lib/photo-rows.js', 'cdhub/staff/lib/photo-outbox.js', 'cdhub/staff/modules/jobs/photos.js', 'cdhub/sop-index.json', 'cdhub/asset-types.json', 'cdhub/asset-type-icons.svg', 'studio/', 'studio/index.html',
  'factory/', 'factory/index.html', 'food/', 'food/index.html', 'marketplace/', 'marketplace/index.html',
  // CD Hub files that save or queue, and what they load, kept at install so a save works offline
  'breed-better/hub-view.js', 'cdhub/admin-future.json', 'cdhub/admin.js', 'cdhub/bb-host.js', 'cdhub/collected.js',
  'cdhub/staff/lib/presence.js',   // the one here / away / gone rule, used when a save changes who is listed
  'cdhub/diet-card.js', 'cdhub/enquiries-view.js', 'cdhub/health-check-ui.js', 'cdhub/health-check.js',
  'cdhub/import-specs.json', 'cdhub/import-ui.js', 'cdhub/items-view.js', 'cdhub/med-course-form.js',
  'cdhub/meds-import-ui.js', 'cdhub/meds-import.js', 'cdhub/meds-pdf.js', 'cdhub/outbox-again.js',
  'cdhub/photo-review.js', 'cdhub/soc-page.js', 'cdhub/gaps-import.js', 'cdhub/staff/lib/evidence-photo.js', 'cdhub/staff/lib/photos.js', 'cdhub/staff/lib/qr.js',
  'cdhub/staff/modules/temperature/evidence.js', 'cdhub/staff/modules/temperature/reader.js', 'cdhub/staff/modules/temperature/read-worker.js', 'cdhub/staff/modules/temperature/readings-import.js', 'cdhub/temp-amend.js', 'cdhub/visits.js', 'cdhub/work-actions.js',
  'cdhub/photo-turn-settle.js', 'cdhub/rota-view.js', 'cdhub/rota-rules.js', 'cdhub/photo-saves.js', 'cdhub/friends.js', 'cdhub/compliance-page.js', 'cdhub/temp-photos.js'
];
// CD Hub files that only read or draw: kept the first time the page uses them, never fetched at install
// (tests/mocked/pwa-and-keys.spec.js checks both lists cover every script cdhub/index.html loads)
var LATER = [
  'section-menu.js',   // the shared read-only section menu (several hubs)
  'breed-better/add-dog.js', 'breed-better/dna-panel.js', 'breed-better/score.js', 'cdhub/check-rules.js',
  'cdhub/checks-register.js', 'cdhub/docs-view.js', 'cdhub/dog-jobs.js', 'cdhub/file-view.js',
  'cdhub/import-engine.js', 'cdhub/job-calendar.js', 'cdhub/jobs-view.js', 'cdhub/med-course.js',
  'cdhub/meds-export-ui.js', 'cdhub/meds-export.js', 'cdhub/meds-register.js', 'cdhub/meds-rows.js', 'cdhub/soc-plan.js',
  'cdhub/sop-records.js', 'cdhub/staff/lib/area-link.js', 'cdhub/staff/lib/area-temp-line.js',
  'cdhub/staff/lib/capacity.js', 'cdhub/staff/lib/date-words.js', 'cdhub/staff/lib/detail-head.js',
  'cdhub/staff/lib/diet.js', 'cdhub/staff/lib/display.js', 'cdhub/staff/lib/due.js', 'cdhub/staff/lib/file-name.js',
  'cdhub/staff/lib/form-diff.js', 'cdhub/staff/lib/gallery.js', 'cdhub/staff/lib/kept-check.js', 'cdhub/staff/lib/lazy.js', 'cdhub/staff/lib/links.js',
  'cdhub/staff/lib/list-sort.js', 'cdhub/staff/lib/needs.js', 'cdhub/staff/lib/occupancy.js',
  'cdhub/staff/lib/photo-load.js', 'cdhub/staff/lib/plain.js', 'cdhub/staff/lib/show-note.js',
  'cdhub/staff/lib/tables.js', 'cdhub/staff/lib/temp-judge.js', 'cdhub/staff/lib/temp-pair.js',
  'cdhub/staff/lib/thermometer.js', 'cdhub/staff/lib/viewer-levels.js', 'cdhub/staff/lib/scan.js',
  'cdhub/staff/print/due-list.js', 'cdhub/tap-ms.js', 'cdhub/yearly-print.js', 'cdhub/shape-page.js', 'cdhub/buyers-page.js',
  'enquiries/core.js', 'enquiries/examples.js', 'enquiries/reader.js', 'enquiries/requests.js'
];
var BASE = self.registration ? new URL(self.registration.scope) : new URL('./', self.location);
var ALLOWED = SHELL.concat(LATER).map(function (p) { return new URL(p, BASE).pathname; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(SHELL.map(function (p) { return keep(c, p); })).then(function () { return Promise.all(LATER.map(function (p) { return caches.match(new URL(p, BASE).href).then(function (had) { return had && keep(c, p).catch(function () {}); }); })); }); }).then(function () { return self.skipWaiting(); }));
});
// One file into the new kept copy. A file already kept by an older version is asked for with its ETag: unchanged (304), the
// old copy is reused and nothing is downloaded again. Any failure fails the install, as addAll did.
function keep(c, p) {
  var url = new URL(p, BASE).href;
  return caches.match(url).then(function (old) {
    var tag = old && old.headers.get('ETag');
    return fetch(url, tag ? { headers: { 'If-None-Match': tag }, cache: 'no-store' } : { cache: 'no-store' }).then(function (res) {
      if (res.status === 304 && old) return c.put(url, old);
      if (!res.ok) throw new Error('not kept: ' + p);
      return c.put(url, res);
    });
  });
}
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Network first (so a new version shows at once), the kept copy only when the network fails.
// 'warm' (sent by an open CD Hub page): keep each LATER file not kept yet, one at a time; a file that fails is left for later
self.addEventListener('message', function (e) {
  if (e.data !== 'warm') return;
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return LATER.reduce(function (p, f) { return p.then(function () { var u = new URL(f, BASE).pathname;
      return c.match(u).then(function (hit) { return hit || fetch(u, { cache: 'no-store' }).then(function (res) { if (res.ok && res.type === 'basic') return c.put(u, res); }); }).catch(function () {}); }); }, Promise.resolve());
  }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || ALLOWED.indexOf(url.pathname) < 0) return;
  if (req.headers.get('Authorization')) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(url.pathname, copy); }); }
    return res;
  }, function () {
    /* only a page falls back to the home page: a script or data file not kept yet fails, so its loader can say so and try again */
    return caches.match(url.pathname).then(function (hit) { return hit || (req.mode === 'navigate' ? caches.match(new URL('index.html', BASE).pathname) : Response.error()); });
  }));
});
