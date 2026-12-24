/** Regression: the public catalog page published demo usernames, the shared
 * demo password, and the superadmin username/password/path. Public pages
 * must list roles only; credentials are shared privately in a demo session. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const files = [
  'public/catalog.html',
  'public/js/catalog/data.js',
  'public/js/catalog/directory.js',
  'public/js/catalog/chrome.js',
];

describe('public catalog exposes no credentials', () => {
  for (const f of files) {
    it(`${f} has no password or account username`, () => {
      const s = fs.readFileSync(path.join(root, f), 'utf8');
      assert.doesNotMatch(s, /Demo@|Admin2026|hospital3_admin/);
      assert.doesNotMatch(s, /h3\.[a-z0-9_.]+/);
      assert.doesNotMatch(s, /رمز همه|با رمز/);
    });
  }
  it('demo rows keep roles only', () => {
    const s = fs.readFileSync(path.join(root, 'public/js/catalog/data.js'), 'utf8');
    const block = s.match(/var DEMO_ROWS = \[([\s\S]*?)\];/)[1];
    assert.match(block, /مدیر بهبود کیفیت/);
    assert.match(block, /مدیر پرستاری/);
    assert.doesNotMatch(block, /\bu:/);
  });
});
