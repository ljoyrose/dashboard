/*!
 * BLDPhotoLoad: one Drive photo loader for every printed page (print cards, the Items report, the yearly print).
 * 22 Nov 2026: Chrome blocks Google's cookies on other sites, so the plain Drive thumbnail address (which needs them)
 * fails. With the CD Hub Google sign-in on this browser, the photo is asked for the way the hub does: the file's
 * thumbnail link with that sign-in, else the picture itself. No sign-in: the plain address.
 * Works in a browser (window.BLDPhotoLoad).
 */
var BLDPhotoLoad = (function () {
  'use strict';
  var DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files/';
  function driveToken() {
    try {
      var saved = window.DashAuth && DashAuth.valid(), scope = window.DASH_CONFIG && DASH_CONFIG.scopes && DASH_CONFIG.scopes.read;
      return saved && scope && DashAuth.hasScope(saved, scope) ? saved.access_token : '';
    } catch (e) { return ''; }
  }
  function arm(img) { img.removeAttribute('data-loading'); }
  function showBlob(img, b) {
    if (!b || !b.size) return Promise.reject(new Error('photo'));
    if (/^image\//.test(b.type || '')) { img.src = URL.createObjectURL(b); return Promise.resolve(); }
    return b.slice(0, 12).arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), type = '';
      if (u[0] === 137 && u[1] === 80) type = 'image/png';
      else if (u[0] === 255 && u[1] === 216) type = 'image/jpeg';
      else if (u[0] === 71 && u[1] === 73) type = 'image/gif';
      else if (u[0] === 82 && u[1] === 73) type = 'image/webp';
      if (!type) throw new Error('photo');
      img.src = URL.createObjectURL(new Blob([b], { type: type }));
    });
  }
  /** Show a photo in img. ref = {id: Drive file id} or {url: a plain web address}; fail() runs when it cannot show. */
  function loadPhoto(img, ref, fail) {
    if (ref.url) { img.onerror = fail; arm(img); img.src = ref.url; return; }
    var id = ref.id, tok = driveToken(), auth = { headers: { Authorization: 'Bearer ' + tok } }, tried = false;
    var get = window.DashKit && DashKit.googleFetch ? function (u, i) { return DashKit.googleFetch(u, i); } : fetch;
    if (!tok) { img.onerror = fail; arm(img); img.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w800'; return; }
    function bytes() {
      if (tried) { fail(); return; }
      tried = true;
      get(DRIVE_FILES + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', auth)
        .then(function (r) { if (!r.ok) throw new Error('photo'); return r.blob(); })
        .then(function (b) { return showBlob(img, b).then(function () { arm(img); }); })
        .catch(fail);
    }
    img.onerror = bytes;
    get(DRIVE_FILES + encodeURIComponent(id) + '?fields=thumbnailLink&supportsAllDrives=true', auth)
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (m) { var link = m && m.thumbnailLink; if (link && /^https:\/\//i.test(link)) { arm(img); img.src = link.replace(/=s\d+$/, '=s800'); } else bytes(); })
      .catch(bytes);
  }
  /**
   * Load every <img data-photo-drive="<Drive id>"> under root that is not loaded yet. One that cannot show is removed,
   * so its cell is left empty (no placeholder word on paper). Resolves when each has loaded or failed, or after waitMs
   * (default 8 s), so a print never waits for ever.
   */
  function fill(root, waitMs) {
    var imgs = Array.prototype.slice.call((root || document).querySelectorAll('img[data-photo-drive]:not([data-photo-done])'));
    var all = Promise.all(imgs.map(function (img) {
      img.setAttribute('data-photo-done', '1');
      return new Promise(function (res) {
        var done = false;
        function fin() { if (done) return; done = true; res(); }
        function gone() { if (img.parentNode) img.parentNode.removeChild(img); fin(); }
        img.addEventListener('load', function () { if (img.getAttribute('src')) fin(); });
        loadPhoto(img, { id: img.getAttribute('data-photo-drive') }, gone);
      });
    }));
    return Promise.race([all, new Promise(function (res) { setTimeout(res, waitMs || 8000); })]);
  }
  return { DRIVE_FILES: DRIVE_FILES, driveToken: driveToken, showBlob: showBlob, loadPhoto: loadPhoto, fill: fill };
}());
