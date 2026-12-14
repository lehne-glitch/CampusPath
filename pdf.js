/* =====================================================================
   A SMALL PDF WRITER
   Builds a US Letter (8.5 x 11 in) PDF in the page, with no library and
   nothing sent anywhere. Text uses the two standard PDF fonts every
   reader has (Helvetica and Helvetica-Bold, WinAnsi encoding), so the
   file needs no embedded fonts. Characters those fonts can't show are
   swapped for close ASCII (≈ → ~, → → ->) or dropped (emoji).
   Used by notes.js for the "Bring to advising" PDF.
   ===================================================================== */
'use strict';
const PDF_LETTER = { w: 612, h: 792 };            // points (1/72 in)
// Adobe AFM advance widths for codes 32–126, in 1/1000 em
const PDF_WIDTHS = {
  F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
  F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
};
// WinAnsi codes above 126 that matter here, with [regular, bold] widths
const PDF_HIGH = { 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0xA0: [278, 278], 0xB7: [278, 278] };
const PDF_UNI = { '…': '\x85', '‘': '\x91', '’': '\x92', '“': '\x93', '”': '\x94', '•': '\x95', '–': '\x96', '—': '\x97',
  '≈': '~', '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '−': '-', '✓': '', ' ': ' ' };
// one Unicode string → a string of WinAnsi byte values (0–255)
function pdfEnc(s) {
  let out = '';
  for (const ch of String(s)) {
    if (PDF_UNI[ch] != null) { out += PDF_UNI[ch]; continue; }
    const c = ch.codePointAt(0);
    if (c >= 32 && c <= 126) out += ch;
    else if (c >= 0xA1 && c <= 0xFF) out += ch;             // Latin-1 letters such as é are the same code in WinAnsi
    else if (c === 10 || c === 9) out += ' ';
    // anything else (emoji, symbols the fonts lack) is dropped
  }
  return out;
}
function pdfCharW(code, font) {
  if (code >= 32 && code <= 126) return PDF_WIDTHS[font][code - 32];
  const h = PDF_HIGH[code]; return h ? h[font === 'F2' ? 1 : 0] : 556;
}
// width of already-encoded text, in points
function pdfWidth(enc, font, size) { let w = 0; for (let i = 0; i < enc.length; i++) w += pdfCharW(enc.charCodeAt(i), font); return w * size / 1000; }
// wrap text to a width; returns encoded lines (long words are broken)
function pdfWrap(text, font, size, width) {
  const lines = [];
  String(text).split(/\n/).forEach(par => {
    const words = pdfEnc(par).split(' ').filter(w => w !== ''); let cur = '';
    words.forEach(w => {
      while (pdfWidth(w, font, size) > width) {                // a word longer than the line
        let n = w.length; while (n > 1 && pdfWidth(w.slice(0, n), font, size) > width) n--;
        if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, n)); w = w.slice(n);
      }
      const t = cur ? cur + ' ' + w : w;
      if (pdfWidth(t, font, size) <= width) cur = t; else { if (cur) lines.push(cur); cur = w; }
    });
    lines.push(cur);
  });
  return lines;
}
const pdfStr = enc => '(' + enc.replace(/[\\()]/g, m => '\\' + m).replace(/[\x80-\xff]/g, c => '\\' + c.charCodeAt(0).toString(8).padStart(3, '0')) + ')';
const pdfNum = n => (Math.round(n * 100) / 100).toString();
const pdfRgb = c => c.map(pdfNum).join(' ');
class PdfDoc {
  constructor(title) { this.pages = []; this.title = title || 'Document'; }
  addPage() { this.cur = []; this.pages.push(this.cur); }
  // x, y = left end of the baseline; text is already encoded (pdfEnc / pdfWrap)
  text(x, y, enc, font = 'F1', size = 10, color = [0, 0, 0]) { this.cur.push(`BT /${font} ${pdfNum(size)} Tf ${pdfRgb(color)} rg ${pdfNum(x)} ${pdfNum(y)} Td ${pdfStr(enc)} Tj ET`); }
  rect(x, y, w, h, fill) { this.cur.push(`${pdfRgb(fill)} rg ${pdfNum(x)} ${pdfNum(y)} ${pdfNum(w)} ${pdfNum(h)} re f`); }
  line(x1, y1, x2, y2, color = [0.8, 0.8, 0.85], width = 0.6) { this.cur.push(`${pdfRgb(color)} RG ${pdfNum(width)} w ${pdfNum(x1)} ${pdfNum(y1)} m ${pdfNum(x2)} ${pdfNum(y2)} l S`); }
  // the finished file as bytes
  bytes() {
    const objs = [], n = this.pages.length, first = 5;            // 1 catalog, 2 pages, 3–4 fonts, then page/content pairs
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((p, i) => `${first + i * 2} 0 R`).join(' ')}] >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    this.pages.forEach((ops, i) => {
      const body = ops.join('\n');
      objs[first + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_LETTER.w} ${PDF_LETTER.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`;
      objs[first + i * 2 + 1] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
    });
    const info = objs.length; objs[info] = `<< /Title ${pdfStr(pdfEnc(this.title))} /Producer (CampusPath) >>`;
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
    for (let i = 1; i < objs.length; i++) { offs[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const b = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255; return b;
  }
}
