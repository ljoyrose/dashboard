/* Drop a trailing authorship or provenance parenthesis from text shown or newly saved. */
var BLDPlain = (function () {
  function plain(s) {
    s = String(s == null ? '' : s);
    s = s.replace(/\s*\((?:written|imported|entered|recorded|saved|added|created|generated)\s+by\s+[^)]*\)/gi, '');
    s = s.replace(/\s*\(\s*via\s+[^)]*\)/gi, '');
    return s.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
  }
  return { plain: plain };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = BLDPlain;
