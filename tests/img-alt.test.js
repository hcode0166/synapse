/** Regression: profile avatar <img> had no alt attribute at all
 * (every other img in public/ carries alt, decorative ones alt="").
 * Screen readers would announce the avatar file URL. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'dist' ? [] : walk(p);
    return /\.(js|html)$/.test(e.name) ? [p] : [];
  });
}
describe('every img carries alt', () => {
  it('no <img> without alt= in public sources (dist excluded)', () => {
    const bad = [];
    for (const f of walk(path.join(__dirname, '..', 'public'))) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/<img\b[^>]*>/g)) {
        if (!/\balt=/.test(m[0])) bad.push(path.basename(f) + ': ' + m[0].slice(0, 80));
      }
    }
    assert.deepEqual(bad, []);
  });
});
