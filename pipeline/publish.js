// Nightly publish (config.publish): after a good run and green pipeline tests, commit ONLY the data files the site reads
// and push them, so the live site gets the nightly data without a hand commit. Never touches PSU.
// Each night it works from what git shows now (data files changed? HEAD ahead of the remote?), so a push that failed
// last night is simply pushed tonight.
'use strict';
const { spawnSync } = require('child_process');

// git in the repo root, never prompting: a scheduled task has no one to answer a sign-in box, so it fails and is logged instead.
const realGit = root => args => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
  return { code: r.status === null ? 1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}` };
};
const realTests = root => () => spawnSync(process.execPath, ['tools/tests/pipeline.js'], { cwd: root, stdio: 'ignore' }).status === 0;

// git output can echo a remote URL with a token in it; the contact address stays out of logs too
function clean(s) {
  let t = String(s).replace(/(\/\/)[^/@\s]+@/g, '$1***@');
  const contact = (process.env.CAMPUSPATH_CONTACT || '').trim();
  if (contact) t = t.split(contact).join('***');
  return t.trim().slice(-300);
}

// → { outcome: 'off' | 'pushed' | 'nothing' | 'skipped' | 'failed', why?, files? }
function publish({ cfg, root, log, git = realGit(root), tests = realTests(root), now = new Date() }) {
  const P = cfg.publish;
  if (!P || !P.enabled) return { outcome: 'off' };
  const stop = (outcome, why) => { log(`publish ${outcome}: ${why}`); return { outcome, why }; };
  if (!tests()) return stop('skipped', 'pipeline tests failed; nothing committed');
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
  if (branch !== P.branch) return stop('skipped', `the repo has ${branch} checked out, not ${P.branch}`);
  if (git(['status', '--porcelain', '--', ...P.paths]).out.trim()) {
    // --only with paths: just these files, as they are on disk; anything else staged or edited stays out
    const c = git(['commit', '--only', '-m', `Data: nightly PSU update ${now.toISOString().slice(0, 10)}`, '--', ...P.paths]);
    if (c.code) return stop('failed', `commit: ${clean(c.out)}`);
  }
  const d = git(['diff', '--name-only', `${P.remote}/${P.branch}`, 'HEAD']);
  if (d.code) return stop('failed', `diff: ${clean(d.out)}`);
  const files = d.out.split('\n').map(s => s.trim()).filter(Boolean);
  if (!files.length) { log('publish: nothing new'); return { outcome: 'nothing' }; }
  const other = files.filter(f => !P.paths.includes(f));
  if (other.length) return stop('skipped', `${P.branch} differs from ${P.remote}/${P.branch} in ${other.length} other file(s) (your own unpushed work, or the remote is ahead); push or pull and publishing resumes`);
  const p = git(['push', P.remote, P.branch]);
  if (p.code) return stop('failed', `push (tried again next night): ${clean(p.out)}`);
  log(`publish: pushed ${files.join(', ')}`);
  return { outcome: 'pushed', files };
}

module.exports = { publish, clean };
