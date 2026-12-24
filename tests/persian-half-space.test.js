/** Regression: measure/statement texts used full spaces where Persian
 * needs a half-space (ZWNJ) — «می شود», «برنامه ها», «برنامه ی بهبود»
 * (deep-test defect «نیم‌فاصله متن‌ها»). Source data files are
 * normalized; this guards against reintroducing the spaced forms. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const files = [
  'public/accreditation/data.js',
  'public/js/accreditation-measures-registry.js',
  'public/js/accreditation-standards-registry.js',
  'src/routes/super.js',
];
const spacedVerb = /(می|نمی) (شود|شوند|باشد|باشند|کند|کنند|تواند|دهد|گیرد|آید|رسد|ماند|خواهد)/;
const spacedPlural = /[\u0600-\u06FF] ها(ی|یی)?(?=[\s،.؛:»"'\)])/;

describe('Persian half-space in measure texts', () => {
  for (const f of files) {
    it(`${f}: no spaced می/نمی verb forms`, () => {
      assert.doesNotMatch(read(f), spacedVerb);
    });
    it(`${f}: no spaced plural ها/های`, () => {
      assert.doesNotMatch(read(f), spacedPlural);
    });
  }
  it('normalized forms are present (می‌شود / ‌ها)', () => {
    const data = read('public/accreditation/data.js');
    assert.match(data, /می‌شود/);
    assert.match(data, /\u200cها/);
  });
});
