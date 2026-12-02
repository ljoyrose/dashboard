// Tiny PDFs written by hand for tests: a text PDF (Helvetica, one text run per part, placed where asked) and an image-only
// PDF (a grey square, no text layer, like a scan). No real document is committed; each test makes the PDF it needs.
// Offsets in the cross-reference table are worked out from the bytes, so pdf.js reads them without repairing anything.

function build(objs) {
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((body, i) => { offs.push(Buffer.byteLength(out, 'latin1')); out += (i + 1) + ' 0 obj\n' + body + '\nendobj\n'; });
  const x = Buffer.byteLength(out, 'latin1');
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}
const stream = (s) => '<< /Length ' + Buffer.byteLength(s, 'latin1') + ' >>\nstream\n' + s + '\nendstream';
const esc = (t) => String(t).replace(/[\\()]/g, (c) => '\\' + c);

/** pages: [[line, ...], ...]; a line is a string (at x 50) or [[x, text], ...] parts on one baseline. Lines go down the page. */
function textPdf(pages) {
  const n = pages.length, objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  pages.forEach((lines, pi) => {
    const pageNo = 4 + pi * 2, contentNo = pageNo + 1;
    kids.push(pageNo + ' 0 R');
    const ops = lines.map((line, li) => {
      const y = 780 - li * 20;
      const parts = typeof line === 'string' ? [[50, line]] : line;
      return parts.map(([x, t]) => 'BT /F1 11 Tf ' + x + ' ' + y + ' Td (' + esc(t) + ') Tj ET').join('\n');
    }).join('\n');
    objs[pageNo - 1] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + contentNo + ' 0 R >>';
    objs[contentNo - 1] = stream(ops);
  });
  objs[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
  return build(objs);
}

/** One page with only an image on it (a 2x2 grey square drawn large): what a scanned letter looks like to a reader. */
function imagePdf() {
  return build([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4 >>\nstream\n\x80\x40\x40\x80\nendstream',
    stream('q 400 0 0 400 100 300 cm /Im1 Do Q')]);
}

module.exports = { textPdf, imagePdf };
