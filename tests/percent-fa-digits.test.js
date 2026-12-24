/** Regression: visible percentages must use Persian digits via fa().
 * Latin digits next to ٪ render reversed/confusing in RTL text
 * (deep-test defect «درصدهای برعکس»). Audit found 3 such sites. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

describe('percent displays use fa() digits', () => {
  it('committee gauge percent is fa()', () => {
    assert.match(read('public/js/accreditation-suite.js'), /\$\{fa\(c\.percent\)\}٪/);
  });
  it('walkaround completion percent is fa()', () => {
    assert.match(read('public/js/views/quality/checklists-submissions.js'), /fa\(t\.completion_pct\|\|0\)\+'٪'/);
  });
  it('satisfaction return percent is fa()', () => {
    assert.match(read('public/js/views/users/users-management.js'), /fa\(Math\.round\(d\.would_return\.yes\/retTotal\*100\)\)\+'٪'/);
  });
  it('no remaining bare Latin-digit percent in audited files', () => {
    for (const p of ['public/js/accreditation-suite.js',
      'public/js/views/quality/checklists-submissions.js',
      'public/js/views/users/users-management.js']) {
      for (const line of read(p).split('\n')) {
        if (line.includes('٪') && /\$\{|\+'٪'/.test(line)) assert.match(line, /fa\(|faNum\(/, p + ': ' + line.trim());
      }
    }
  });
});
