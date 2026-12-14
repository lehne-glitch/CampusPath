'use strict';
const crypto = require('crypto');
const ENT = { amp: '&', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', quot: '"', lt: '<', gt: '>', eacute: 'é', apos: "'" };
const text = h => String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<tr[^>]*>/gi, '\n').replace(/<\/t[dh]>\s*/gi, ' | ').replace(/<(p|h\d|li|div|br|ul|ol|table)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => ENT[n] || m)
  .replace(/[ \t ]+/g, ' ').replace(/\| *\n+ */g, '| ').replace(/ *\n[\s\n]*/g, '\n').trim();
// the Bulletin site's page body (from id="main" to the footer), so menus and footers don't count as "changed"
const mainText = h => { const i = String(h).indexOf('id="main"'); return text(i >= 0 ? h.slice(i) : h).replace(/^[^\n]*id="main">\s*/, '').split('\n© ')[0].trim(); };
const sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const unent = s => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
module.exports = { text, mainText, sha, unent };
