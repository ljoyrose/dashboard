/*!
 * BLDGallery: one record's Photos list (staff/lib/photos.js rows), the same on the dog card, items and Breed Better.
 * html(rec {id,table}, ph, a, o {dog, open, keep, basic, msg}); item(...); bind(root, a) for a page with no hub.
 * Adapter a: esc, photoId, dateText, fileName, canAdd, dates, msgHtml; for bind: addPhoto, setMain, remove, redraw.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDGallery = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function withMain(ph) {
    return ph && ph.main && !ph.gallery.some(function (f) { return f.id === ph.main.id; }) ? Object.assign({}, ph, { gallery: [ph.main].concat(ph.gallery) }) : ph;
  }
  function mainId(ph, dog) { var m = dog ? ph && ph.main : BLDPhotos.mainOrLatest(ph); return m && m.id; }

  /* Nothing is deleted: Remove ends a link, Put back and Make main add one */
  function tools(f, main, ended, esc) {
    if (!f.link_id) return '';
    if (ended) return ' <button type="button" class="cb" data-gal-back="' + esc(f.id) + '">Put back</button>';
    if (f.kind === 'photo') return main ? '' : ' <span class="gtools"><button type="button" class="cb" data-gal-main="' + esc(f.id) + '">Make main</button></span>';
    return ' <span class="gtools"><button type="button" class="cb" data-gal-end="' + esc(f.link_id) + '" aria-label="Remove this from the gallery">× Remove</button></span>';
  }
  function marks(f, ended, lite, esc, basic) {
    if (ended || !f.link_id) return '';
    if (basic) return '<button type="button" class="gx" data-gal-end="' + esc(f.link_id) + '" aria-label="Remove this photo from the gallery" title="Remove">\u00d7</button>';
    return (lite ? '' : '<button type="button" class="gpick" data-gal-pick="' + esc(f.id) + '" aria-pressed="false" aria-label="Select this photo">✓</button>')
      + '<button type="button" class="ged" data-gal-edit="' + esc(f.id) + '" aria-label="Crop or adjust this photo" title="Crop or adjust">✎</button>'
      + '<button type="button" class="gx" data-gal-end="' + esc(f.link_id) + '" aria-label="Remove this photo from the gallery" title="Remove">×</button>';
  }
  function item(f, mainIdV, dates, ended, lite, a, basic) {
    var esc = a.esc, when = a.dateText(String(f.taken_on || f.set_on || f.created_at || '').slice(0, 10)), main = mainIdV && f.id === mainIdV;
    var cap = (dates === false ? '' : '<span class="mut" data-k="photo-date">' + esc(when) + '</span>') + (main ? ' <span class="pill" data-k="main">Main</span>' : '') + tools(f, main, ended, esc);
    var name = a.fileName ? a.fileName(f.name) : String(f.name || '');
    if (f.kind === 'link') {
      var u = BLDPhotos.safeUrl(f.url); if (!u) return '';
      var host = u.replace(/^https?:\/\//i, '').split(/[\/?#]/)[0];
      return '<li class="gi" data-file="' + esc(f.id) + '" data-kind="link"><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(name || host) + '</a> ' + cap + '</li>';
    }
    var id = a.photoId(f.drive_file_id); if (!id) return '';
    if (f.kind === 'photo') return '<li class="gi" data-file="' + esc(f.id) + '" data-link="' + esc(f.link_id || '') + '" data-kind="photo"><span class="gph"><img class="galph off" alt="" loading="lazy" decoding="async" data-gal-id="' + esc(id) + '" referrerpolicy="no-referrer">' + marks(f, ended, lite, esc, basic) + '</span>' + cap + '</li>';
    return '<li class="gi" data-file="' + esc(f.id) + '" data-kind="upload"><a href="https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view" target="_blank" rel="noopener noreferrer">' + esc(name || 'File') + '</a> ' + cap + '</li>';
  }
  function html(rec, ph, a, o) {
    o = o || {};
    var esc = a.esc, dog = !!o.dog, basic = !!o.basic, lite = !dog || basic, tb = rec.table;
    if (dog) ph = withMain(ph);
    if (!ph.gallery.length && dog && !o.keep) return '';
    var mid = mainId(ph, dog), word = ph.galleryLabel || 'Photos', dates = a.dates !== false;
    var photos = dog && !basic && ph.gallery.some(function (f) { return f.kind === 'photo'; });
    var tAttr = ' data-gal-table="' + esc(tb) + '"', can = a.canAdd ? a.canAdd() : true;
    var msg = a.msgHtml ? a.msgHtml(o.msg || '') : esc(o.msg || '');
    return '<details class="dcs gal" data-k="gallery" data-dog="' + esc(rec.id) + '"' + tAttr + (o.keep ? ' data-gal-keep' : '') + (o.open ? ' open' : '') + '><summary><span class="dcs-label"><span class="dcs-name">' + esc(word) + '</span> <b>' + ph.gallery.length + '</b></span></summary><div class="dcs-bd">'
      + '<ul class="glist">' + ph.gallery.map(function (f) { return item(f, mid, dates, false, lite, a, basic); }).join('') + '</ul>'
      + (photos ? '<button type="button" class="btn" data-gal-select="' + esc(rec.id) + '">Select</button><span class="gal-bulk"><button type="button" class="btn" data-gal-bulk="' + esc(rec.id) + '">Remove selected</button></span><button type="button" class="btn" data-photo-sort="' + esc(rec.id) + '">Sort photos</button>' : '')
      + (can ? '<div class="gal-add">'
        + '<label class="btn" data-gal-take>Take photo<input type="file" accept="image/*" capture="environment" class="sr" aria-label="Take a photo for Photos" data-gal-add="' + esc(rec.id) + '"' + tAttr + ' data-photo-src="camera"></label>'
        + '<label class="btn" data-gal-choose>Choose photo<input type="file" accept="image/*" class="sr" aria-label="Choose a photo for Photos" data-gal-add="' + esc(rec.id) + '"' + tAttr + ' data-photo-src="upload"></label></div>' : '')
      + '<p class="mut" data-gal-msg role="status">' + msg + '</p></div></details>';
  }

  /* a tap is never lost: the button stays off while saving */
  function bind(root, a) {
    if (!root || root._galBound) return; root._galBound = true;
    function recOf(el) { var g = el.closest('details.gal'); return g ? { id: g.getAttribute('data-dog'), table: g.getAttribute('data-gal-table'), box: g } : null; }
    function say(rec, text) { var m = rec.box.querySelector('[data-gal-msg]'); if (m) m.innerHTML = a.msgHtml ? a.msgHtml(text) : a.esc(text); }
    function done(rec, p, el) {
      return Promise.resolve(p).then(function (r) { r = r || {}; if (el) el.disabled = false; var t = r.ok ? '✓ Saved' : (r.message || 'Not saved.'); if (a.redraw) a.redraw(rec, t); else say(rec, t); },
        function (e) { if (el) el.disabled = false; say(rec, (e && e.message) || 'Not saved.'); });
    }
    root.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-gal-main],[data-gal-end]') : null; if (!b || b.disabled) return;
      var rec = recOf(b); if (!rec) return;
      b.disabled = true; say(rec, 'Saving…');
      done(rec, b.hasAttribute('data-gal-main') ? a.setMain(rec, b.getAttribute('data-gal-main')) : a.remove(rec, b.getAttribute('data-gal-end')), b);
    });
    root.addEventListener('change', function (ev) {
      var inp = ev.target; if (!inp || !inp.matches || !inp.matches('input[data-gal-add]') || !inp.files || !inp.files[0]) return;
      var rec = recOf(inp); if (!rec) return;
      inp.disabled = true; say(rec, 'Saving the photo…');
      done(rec, a.addPhoto(rec, inp.files[0], inp.getAttribute('data-photo-src') || 'upload'), inp).then(function () { inp.value = ''; });
    });
  }

  return { html: html, item: item, withMain: withMain, mainId: mainId, bind: bind };
}));
