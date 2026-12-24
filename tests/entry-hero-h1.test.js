/** Regression: the public entry hero rendered an empty <h1>
 * (whitespace-only with an empty gradient span), so the landing page
 * had no level-1 heading text for accessibility/SEO. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(
  path.join(__dirname, '..', 'public/js/views/dashboard/catalog-part3.js'), 'utf8');
describe('entry hero h1 has text', () => {
  it('no whitespace-only h1 in the entry view', () => {
    assert.doesNotMatch(src, /<h1>\s*(<span[^>]*>\s*<\/span>)?\s*<\/h1>/);
  });
  it('hero h1 names the system', () => {
    assert.match(src, /<h1>سیناپس؛ <span class="lgrad">نظارت، اعتباربخشی و پایش سلامت<\/span><\/h1>/);
  });
});
