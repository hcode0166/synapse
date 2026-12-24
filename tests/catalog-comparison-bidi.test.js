/** Regression: Muse practical live test 2026-12-23 — catalog comparison
 * table «ویرایش پنجم به ویرایش ششم» showed bidi reversal: percent sign
 * displaced and negative values like «۱۲۵-» with trailing minus in RTL,
 * plus a low-contrast footnote. Numeric expressions must be bidi-isolated
 * LTR and the footnote must use the higher-contrast --sub color. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const html = read('public/catalog.html');
const css = read('public/css/catalog.css');
const cmp = html.slice(html.indexOf('id="comparison"'), html.indexOf('id="demo"'));

describe('catalog comparison table bidi + contrast', () => {
  it('negative change values are bidi-isolated LTR', () => {
    for (const v of ['−۱۲۵', '−۲۳', '−۱', '−۲']) {
      assert.ok(cmp.includes(`<bdi class="ltr-num" dir="ltr">${v}</bdi>`), v);
    }
  });
  it('percent values are bidi-isolated LTR', () => {
    for (const v of ['۹۳٪', '۷۱٪', '۷۰٫۱٪', '۴۳٫۹٪']) {
      assert.ok(cmp.includes(`<bdi class="ltr-num" dir="ltr">${v}</bdi>`), v);
    }
  });
  it('no bare percent remains in comparison section', () => {
    assert.equal(cmp.replace(/<bdi class="ltr-num" dir="ltr">[^<]*٪<\/bdi>/g, '').includes('٪'), false);
  });
  it('ltr-num class isolates direction in CSS', () => {
    assert.match(css, /\.ltr-num\{direction:ltr;unicode-bidi:isolate\}/);
  });
  it('footnote uses higher-contrast color, not --faint', () => {
    assert.match(css, /\.cmp-note\{color:var\(--sub\)/);
    assert.doesNotMatch(css, /\.cmp-note\{color:var\(--faint\)/);
  });
});
