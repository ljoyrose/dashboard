/*!
 * BLDDetailHead - the one header for every drill-down, detail, edit and record view (4 Dec 2026, the owner: "name of dog is
 * tiny"; "improve designs in all places"). One row: Back, then a small photo or icon, then the subject (a dog, litter, room
 * or item) as the page heading, with what you are looking at under it ("Elbows X-ray · edit result").
 *   BLDDetailHead.html(o, esc)   o: { title, sub, back: {label, attrs}, photoId, icon (svg markup), expectPhoto }
 *       title   the subject's name: the largest heading on the view (data-subject; the usability guard's "subject" rule)
 *       sub     what is shown, in plain words
 *       back    the Back button: its words (default "Back") and the attributes the page already uses (e.g. data-bb-edit-back="1")
 *       photoId the main photo's file id (the page loads it: img.dogphoto.off[data-photo-id]); icon when there is none
 *       expectPhoto true when the subject has a main photo: the guard then checks it is shown
 *   BLDDetailHead.label(col)     a column name as a field label in sentence case: "tested_on" -> "Tested on"
 *   BLDDetailHead.dateText(iso)  "23 Feb 2023" (BLDDates.long when the page has it), '' for no date
 * The look (.dhead, screen only) is added to the page by this file the first time a header is drawn, so pages that never
 * show one (the other hubs) load nothing more. House tokens only. Works in a browser (window.BLDDetailHead) and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDDetailHead = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function t(x) { return String(x == null ? '' : x).trim(); }
  function plainEsc(s) { return t(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function label(col) {
    var s = t(col).replace(/[_\s]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateText(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t(iso));
    if (!m) return '';
    var D = typeof self !== 'undefined' && self.BLDDates;
    return D && D.long ? D.long(m[0]) : Number(m[3]) + ' ' + MON[Number(m[2]) - 1] + ' ' + m[1];
  }

  var CSS = '@media screen{.dhead{display:flex;align-items:center;gap:12px;margin:0 0 var(--house-head-gap,16px);min-width:0}'
    + '.dhead-back{flex:none;min-height:44px}'
    + '.dhead-pic{flex:none;width:48px;height:48px;border-radius:var(--radius);overflow:hidden;background:var(--hov-grey);border:1px solid var(--line);box-sizing:border-box;display:grid;place-items:center}'
    + '.dhead-pic img{width:100%;height:100%;object-fit:cover;display:block}'
    + '.dhead-t{min-width:0;flex:1 1 auto}'
    + 'h3.dhead-name,.dhead-name{margin:0;font-size:var(--fs-head);font-weight:600;line-height:1.3;overflow-wrap:anywhere}'
    + '.dhead-sub{margin:2px 0 0;color:var(--muted);font-size:var(--fs-small)}'
    + '.dhead-date{color:var(--muted);font-size:var(--fs-small);font-weight:400;margin-left:8px}}';
  function css() {
    if (typeof document === 'undefined' || document.getElementById('dhead-css')) return;
    var st = document.createElement('style'); st.id = 'dhead-css'; st.textContent = CSS; (document.head || document.documentElement).appendChild(st);
  }

  function html(o, esc) {
    o = o || {}; esc = esc || plainEsc; css();
    var back = o.back || {}, attrs = back.attrs || {};
    var a = Object.keys(attrs).map(function (k) { return ' ' + k + '="' + esc(attrs[k]) + '"'; }).join('');
    var pic = o.photoId ? '<span class="dhead-pic"><img class="dogphoto off" alt="" data-photo-id="' + esc(o.photoId) + '" referrerpolicy="no-referrer"></span>'
      : o.icon ? '<span class="dhead-pic dhead-ic" aria-hidden="true">' + o.icon + '</span>' : '';
    return '<div class="dhead" data-subject-head' + (o.expectPhoto ? ' data-expect-photo' : '') + '>'
      + '<button type="button" class="btn dhead-back"' + a + '>' + esc(back.label || 'Back') + '</button>'
      + pic
      + '<div class="dhead-t"><h3 class="dhead-name" data-subject>' + esc(o.title) + '</h3>'
      + (t(o.sub) ? '<p class="dhead-sub">' + esc(o.sub) + '</p>' : '') + '</div></div>';
  }

  return { html: html, label: label, dateText: dateText, css: css };
}));
