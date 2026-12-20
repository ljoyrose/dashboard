/*!
 * BLDFileView: show a kept file (a photo, a scan or a PDF) over the page, so a phone never leaves the hub for Drive.
 *   BLDFileView.open({ title, fetchBlob, fallbackUrl, maxBytes })
 *     fetchBlob: () => Promise<Blob>  (the hub reads the file with the signed-in Google token; nothing is sent anywhere else)
 *     fallbackUrl: the plain Drive address, offered as "Open in Drive" only when the file cannot be shown here.
 * A picture shows as a picture. A PDF shows in the page where the browser can (desktop, iPhone); where it cannot (most
 * Android browsers) it is offered as "Open PDF", opened from this page's own copy, not from Drive. One Close button, Escape
 * closes, focus returns to what opened it. Files over maxBytes are not read here (the Drive address is offered instead).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDFileView = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MAX = 25 * 1024 * 1024;
  var current = null;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function canInlinePdf() {
    try { if (typeof navigator.pdfViewerEnabled === 'boolean') return navigator.pdfViewerEnabled; } catch (e) { /* older browser */ }
    return false;
  }
  function close() {
    if (!current) return;
    var c = current; current = null;
    document.removeEventListener('keydown', c.key, true);
    if (c.url) { try { URL.revokeObjectURL(c.url); } catch (e) { /* nothing to free */ } }
    if (c.box.parentNode) c.box.parentNode.removeChild(c.box);
    document.documentElement.style.overflow = c.overflow;
    if (c.from && c.from.focus) { try { c.from.focus(); } catch (e) { /* gone */ } }
  }
  function open(o) {
    o = o || {};
    close();
    var from = document.activeElement;
    var body = el('div', { 'data-fv-body': '1', style: 'flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;padding:8px' }, [el('p', { text: 'Loading\u2026', 'data-fv-msg': '1' })]);
    var closeBtn = el('button', { type: 'button', 'data-fv-close': '1', 'aria-label': 'Close', style: 'min-height:44px;min-width:44px;padding:0 16px;font:inherit;font-weight:600;border:1px solid currentColor;border-radius:12px;background:transparent;color:inherit', text: 'Close' });
    var head = el('div', { style: 'display:flex;align-items:center;gap:12px;padding:8px 12px;border-bottom:1px solid currentColor' }, [
      el('strong', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: o.title || 'File' }), closeBtn]);
    var box = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || 'File', 'data-fv': '1',
      style: 'position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:var(--bg,#fff);color:var(--ink,#111)' }, [head, body]);
    var state = { box: box, from: from, url: '', overflow: document.documentElement.style.overflow };
    state.key = function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', state.key, true);
    document.documentElement.style.overflow = 'hidden';
    document.body.appendChild(box);
    current = state;
    closeBtn.addEventListener('click', close);
    closeBtn.focus();

    function say(text, link) {
      body.textContent = '';
      var p = el('p', { 'data-fv-msg': '1', text: text }); body.appendChild(p);
      if (link) body.appendChild(link);
    }
    function driveLink() { return o.fallbackUrl ? el('a', { href: o.fallbackUrl, target: '_blank', rel: 'noopener', style: 'margin-left:12px;font-weight:600', text: 'Open in Drive' }) : null; }
    var limit = o.maxBytes || MAX;
    Promise.resolve().then(function () { return o.fetchBlob(); }).then(function (blob) {
      if (current !== state) return;
      if (!blob) throw new Error('empty');
      if (blob.size > limit) { say('This file is too big to show here.', driveLink()); return; }
      var type = String(blob.type || '').toLowerCase();
      state.url = URL.createObjectURL(blob);
      body.textContent = '';
      if (/^image\//.test(type)) {
        body.appendChild(el('img', { src: state.url, alt: o.title || 'File', 'data-fv-img': '1', style: 'max-width:100%;max-height:100%;object-fit:contain' }));
      } else if (type === 'application/pdf') {
        if (canInlinePdf()) body.appendChild(el('iframe', { src: state.url, title: o.title || 'PDF', 'data-fv-pdf': '1', style: 'width:100%;height:100%;border:0' }));
        else body.appendChild(el('a', { href: state.url, target: '_blank', rel: 'noopener', 'data-fv-pdf-open': '1', style: 'display:inline-flex;align-items:center;min-height:44px;padding:0 16px;font-weight:600;border:1px solid currentColor;border-radius:12px;color:inherit;text-decoration:none', text: 'Open PDF' }));
      } else {
        say('This kind of file cannot be shown here.', driveLink());
      }
    }).catch(function () { if (current === state) say('This file could not be read here.', driveLink()); });
    return { close: close };
  }
  return { open: open, close: close, canInlinePdf: canInlinePdf };
}));
