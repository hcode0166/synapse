/** Regression: 22 <a target="_blank"> links (downloads, catalog,
 * evidence) had no rel, so the opened page kept window.opener
 * access to the app tab (reverse tabnabbing). */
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
describe('target=_blank links carry rel=noopener', () => {
  it('no <a target="_blank"> without noopener in public sources (dist excluded)', () => {
    const bad = [];
    for (const f of walk(path.join(__dirname, '..', 'public'))) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/<a\b[^>]*>/g)) {
        if (/target="_blank"/.test(m[0]) && !/rel="[^"]*noopener/.test(m[0])) {
          bad.push(path.basename(f) + ': ' + m[0].slice(0, 80));
        }
      }
    }
    assert.deepEqual(bad, []);
  });
});
