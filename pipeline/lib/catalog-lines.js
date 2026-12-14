// Course records (from any adapter's getCourseCatalog: { code, title, cr, desc, pre, co }) → the line format
// tools/build-catalog.js reads: "Actg 335 - Title (4)" then one body line with "Prerequisite: …." and "Corequisite: …."
'use strict';
function catalogLines(records) {
  const out = [];
  for (const r of records) {
    if (!r || !r.code) continue;
    const desc = r.desc && !/[.!?]$/.test(r.desc) ? r.desc + '.' : r.desc;
    out.push(`${r.code} - ${r.title} (${r.cr})`, [desc, r.pre && `Prerequisite: ${r.pre.replace(/\.$/, '')}.`, r.co && `Corequisite: ${r.co.replace(/\.$/, '')}.`].filter(Boolean).join(' '));
  }
  return out;
}
module.exports = { catalogLines };
