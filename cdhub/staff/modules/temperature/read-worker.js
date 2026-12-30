/*!
 * Runs BLDTempReader.readThermoGray off the page's thread. Message in: {id, gray (Uint8Array), W, H}; message out:
 * {id, r} with the reader's answer, or {id, error} when it throws. Pixels only in, numbers only out; nothing is kept.
 */
self.importScripts('reader.js' + (/[?&]v=[0-9a-f]{12}/.exec(self.location.search) || ['?'])[0].replace(/^&/, '?').replace(/^\?$/, ''));
self.onmessage = function (e) {
  var m = e.data || {};
  try { self.postMessage({ id: m.id, r: self.BLDTempReader.readThermoGray(m.gray, m.W, m.H) }); }
  catch (err) { self.postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
