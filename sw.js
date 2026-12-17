// Phone install support. Keeps ONLY the site's own page files so the dashboard opens fast and opens at all
// when offline. It never stores Google Drive data, the sign-in token, or anything from another address:
// Google requests are not touched (no respondWith), so they go straight to the network as before.
var CACHE = 'ljr-shell-v18'; // v18: Jobs and SOP done tick with a day. v17: yearly print grids, temperatures, medicines and SOP print view. v16: SOP Checked today and Print records, and CD Hub check settings. v15 was used on both. v14: CD Hub demo mode (?demo=1). v13: CD Hub and the staff page share one kept code and address; switch-off kept as cdhub.save.off. v12: CD Hub dog size from the one helper shared with the print cards. v11: CD Hub panel reads the kept code; manifest sent with the sign-in cookie. v10: Dashboard Tech (More > Tech). v9: CD Hub tab list. v8: SOP category and role on the public index. Bump this when the page files change.
var CACHE = 'ljr-shell-v24'; // v24: every CD Hub script the owner page loads (at start or on first use), so it works offline. v20: parasite doses on the medicines list; adult dogs on exercise; system notes hidden. v19: one calendar rule, exercise year marks, medicines register without the recorded-in column. v18: check alias, Bedding and Toys, Present once a day, on top of the yearly print fixes. v17 was used on both. v16: SOP Checked today and Print records, and CD Hub check settings. v15 was used on both. v14: CD Hub demo mode (?demo=1). v13: CD Hub and the staff page share one kept code and address; switch-off kept as cdhub.save.off. v12: CD Hub dog size from the one helper shared with the print cards. v11: CD Hub panel reads the kept code; manifest sent with the sign-in cookie. v10: Dashboard Tech (More > Tech). v9: CD Hub tab list. v8: SOP category and role on the public index. Bump this when the page files change.
var SHELL = [
  './', 'index.html', 'auth.js', 'config.js', 'toolkit.js', 'tokens.css', 'house.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'money/', 'money/index.html', 'money/core.js', 'cdhub/', 'cdhub/index.html', 'cdhub/hub-nav.js', 'cdhub/sop-index.json', 'cdhub/asset-types.json', 'cdhub/asset-type-icons.svg', 'studio/', 'studio/index.html',
  // CD Hub: every script cdhub/index.html loads, at start or on first use (17 Dec 2026; tests/mocked/pwa-and-keys.spec.js checks)
  'breed-better/add-dog.js', 'breed-better/dna-panel.js', 'breed-better/hub-view.js', 'breed-better/score.js',
  'cdhub/admin.js', 'cdhub/bb-host.js', 'cdhub/check-rules.js', 'cdhub/collected.js', 'cdhub/diet-card.js',
  'cdhub/docs-view.js', 'cdhub/dog-jobs.js', 'cdhub/enquiries-view.js', 'cdhub/gaps-import.js',
  'cdhub/health-check-ui.js', 'cdhub/import-engine.js', 'cdhub/import-ui.js', 'cdhub/items-view.js',
  'cdhub/job-calendar.js', 'cdhub/jobs-view.js', 'cdhub/med-course-form.js', 'cdhub/med-course.js',
  'cdhub/meds-export-ui.js', 'cdhub/meds-import-ui.js', 'cdhub/meds-rows.js', 'cdhub/outbox-again.js',
  'cdhub/photo-review.js', 'cdhub/sop-records.js', 'cdhub/staff/lib/area-link.js', 'cdhub/staff/lib/area-temp-line.js',
  'cdhub/staff/lib/capacity.js', 'cdhub/staff/lib/date-words.js', 'cdhub/staff/lib/detail-head.js',
  'cdhub/staff/lib/diet.js', 'cdhub/staff/lib/display.js', 'cdhub/staff/lib/due.js',
  'cdhub/staff/lib/evidence-photo.js', 'cdhub/staff/lib/file-name.js', 'cdhub/staff/lib/gallery.js',
  'cdhub/staff/lib/kept-check.js', 'cdhub/staff/lib/lazy.js', 'cdhub/staff/lib/links.js',
  'cdhub/staff/lib/list-sort.js', 'cdhub/staff/lib/needs.js', 'cdhub/staff/lib/occupancy.js',
  'cdhub/staff/lib/photo-load.js', 'cdhub/staff/lib/photos.js', 'cdhub/staff/lib/plain.js',
  'cdhub/staff/lib/show-note.js', 'cdhub/staff/lib/tables.js', 'cdhub/staff/lib/temp-judge.js',
  'cdhub/staff/lib/temp-pair.js', 'cdhub/staff/lib/thermometer.js', 'cdhub/staff/lib/viewer-levels.js',
  'cdhub/staff/modules/temperature/evidence.js', 'cdhub/staff/modules/temperature/reader.js',
  'cdhub/staff/modules/temperature/readings-import.js', 'cdhub/staff/print/due-list.js', 'cdhub/temp-amend.js',
  'cdhub/work-actions.js', 'enquiries/core.js', 'enquiries/examples.js', 'enquiries/reader.js',
  'enquiries/requests.js',
  'factory/', 'factory/index.html', 'food/', 'food/index.html', 'marketplace/', 'marketplace/index.html'
];
var BASE = self.registration ? new URL(self.registration.scope) : new URL('./', self.location);
var ALLOWED = SHELL.map(function (p) { return new URL(p, BASE).pathname; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Network first (so a new version shows at once), the kept copy only when the network fails.
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || ALLOWED.indexOf(url.pathname) < 0) return;
  if (req.headers.get('Authorization')) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(url.pathname, copy); }); }
    return res;
  }, function () {
    return caches.match(url.pathname).then(function (hit) { return hit || caches.match(new URL('index.html', BASE).pathname); });
  }));
});
