// Usage: node extract.js <in.pdf> <out.txt> [firstPage] [lastPage]
// Line reconstruction: group text items by y, sort by x, and join by the real gap
// between items ('' if touching, ' ' for a word gap, '  ' for a column gap).
// The app uses the same logic in the browser.
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const fs = require('fs');
(async () => {
  const [, , inp, out, a, b] = process.argv;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(inp)), disableFontFace: true, verbosity: 0 }).promise;
  const first = +a || 1, last = Math.min(+b || pdf.numPages, pdf.numPages);
  const lines = [];
  for (let p = first; p <= last; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const rows = new Map();
    for (const it of tc.items) {
      if (!it.str) continue;
      const y = Math.round(it.transform[5] / 3);
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x: it.transform[4], w: it.width, s: it.str });
    }
    lines.push(`=== page ${p} ===`);
    [...rows.entries()].sort((x, y) => y[0] - x[0]).forEach(([, r]) => {
      r.sort((m, n) => m.x - n.x);
      let s = '', end = null;
      for (const it of r) {
        if (end !== null) { const g = it.x - end; s += g < 0.8 ? '' : g < 7 ? ' ' : '  '; }
        s += it.s; end = it.x + it.w;
      }
      s = s.replace(/[ ]{3,}/g, '  ').trim();
      if (s) lines.push(s);
    });
  }
  fs.writeFileSync(out, lines.join('\n'));
  console.log('pages', pdf.numPages, 'lines', lines.length);
})();
