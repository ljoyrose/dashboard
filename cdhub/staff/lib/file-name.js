/*!
 * BLDFileName - a file's name as the app shows it (the owner 4 Dec 2026: no machine tags in the names of her files).
 * Display only: the file in Drive and its BLD-files row are never changed. A machine tag ("__CLAUDE-CODE", "_CLAUDE",
 * "CLAUDE-CODE", any case, as its own part of the name) is left out, and so is the ending (.pdf, .jpg). The owner's own
 * prefixes (AA_, RR_) stay as she wrote them. A name that is only a tag is shown as it is.
 *   BLDFileName.shown(name) -> the words to show
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDFileName = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAG = /(^|[_\-\s.]+)claude(?:[_\-\s]*code)?(?=$|[_\-\s.])/gi;
  function shown(name) {
    var s = String(name == null ? '' : name).trim();
    if (!s) return '';
    var m = /\.[A-Za-z0-9]{1,5}$/.exec(s), base = m ? s.slice(0, -m[0].length) : s;
    var out = base.replace(TAG, '').replace(/[_\-\s.]+$/, '').replace(/^[_\-\s.]+/, '');
    return out || base || s;
  }
  return { shown: shown };
}));
