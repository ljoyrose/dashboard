/*!
 * Temperatures report: the optional Photo evidence pages (the owner 17 Dec 2026). Loaded only when a print asks for them
 * (temps-report.js), so the Temperatures page's first load does not carry them (the speed rule, 18 Dec 2026).
 * Each kept photo with its room, date, slot, reading, who took it, and who checked it and when (evidence_checked on that
 * same reading and file; an id is never printed). 8 to a sheet. The photos are fetched just before printing; one that
 * cannot load prints as the word Photo.
 */
(function () {
  'use strict';
  var CSS = '#report .rp-phs{display:grid;grid-template-columns:1fr 1fr;gap:3mm 6mm}#report .rp-ph{display:flex;gap:3mm;break-inside:avoid;font-size:9px}'
    + '#report .rp-ph img{width:52mm;height:38mm;object-fit:contain;border:0.5px solid var(--line)}#report .rp-ph p{margin:0}';
  if (!document.getElementById('rp-ph-css')) { var st = document.createElement('style'); st.id = 'rp-ph-css'; st.textContent = CSS; document.head.appendChild(st); }

  /** The pages for one month: H is the report's own helpers {e, who, head, foot, MON, photoId}. */
  function pages(md, H) {
    var e = H.e, MON = H.MON, h = '', per = 8, chk = window.EVCHK || {};
    for (var i = 0; i < md.photos.length; i += per) {
      h += '<section class="rp-page" data-rp="photos" data-month="' + md.y + '-' + (md.m < 9 ? '0' : '') + (md.m + 1) + '">'
        + H.head('Room temperatures: photo evidence', MON[md.m] + ' ' + md.y) + '<div class="rp-phs">';
      md.photos.slice(i, i + per).forEach(function (x) {
        var c = chk[x.rid + '|' + x.photo], d = H.photoId(x.photo), cb = c ? H.who(c.by) : '';   // a check is one reading's; an id is never printed
        h += '<div class="rp-ph">' + (d ? '<a href="https://drive.google.com/file/d/' + d + '/view" data-ev-photo="' + d + '"><img alt="Photo" width="150" height="110"></a>' : '')
          + '<p><b>' + e(+x.iso.slice(8) + ' ' + MON[md.m].slice(0, 3)) + ' · ' + e(x.room) + ' · ' + x.slot + '</b><br>' + e((x.lo || '–') + '–' + (x.hi || '–')) + ' °C'
          + (x.by ? '<br>Taken by ' + e(x.by) : '') + '<br>' + (c ? 'Checked' + (cb ? ' by ' + e(cb) : '') + (c.on ? ', ' + e(+c.on.slice(8, 10) + ' ' + MON[+c.on.slice(5, 7) - 1].slice(0, 3) + ' ' + c.on.slice(0, 4)) : '') : 'Not checked yet') + '</p></div>';
      });
      h += '</div><p class="rp-tot">Photos kept: <b>' + md.photos.length + '</b></p>' + H.foot() + '</section>';
    }
    return h;
  }

  /** Put the report in, fetch its photos, then print. Resolves once the print window has been asked for. */
  function print(rep, html, fit) {
    rep.innerHTML = html;
    if (window.evLoad && rep.querySelector('[data-ev-photo]')) window.evLoad(rep);
    var wait = Array.prototype.map.call(rep.querySelectorAll('[data-ev-photo] img'), function (img) {
      return new Promise(function (res) { var n = 0, t = setInterval(function () { if (!img.isConnected || img.complete && img.src || ++n > 100) { clearInterval(t); res(); } }, 200); });
    });
    return Promise.all(wait).then(function () { fit(rep); document.body.classList.add('rp-printing'); window.print(); });
  }

  window.TempsReportPhotos = { pages: pages, print: print };
})();
