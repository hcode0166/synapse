/** Regression: catalog search (quick-find, directory, measures) did a
 * raw lowercase indexOf, so Arabic ي/ك, Latin digits in a measure code
 * («ب-5-4-1» vs «ب-۵-۴-۱») or a spaced «می شود» found nothing
 * (deep-test defect «جست‌وجوی کاتالوگ»). All three searches now go
 * through CatalogUtils.matchQ with Persian normalization. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const sandbox = { window: {}, document: { querySelector: () => null, querySelectorAll: () => [] } };
vm.runInNewContext(read('public/js/catalog/utils.js'), sandbox);
const U = sandbox.window.CatalogUtils;

describe('catalog search Persian normalization', () => {
  it('utils exposes norm/matchQ', () => {
    assert.equal(typeof U.norm, 'function');
    assert.equal(typeof U.matchQ, 'function');
  });
  it('Arabic ي/ك query matches Persian text', () => {
    assert.ok(U.matchQ('مدیریت کیفیت و ایمنی بیمار', 'كيفيت'));
    assert.ok(U.matchQ('کنترل عفونت', 'كنترل'));
  });
  it('Latin-digit measure code matches Persian-digit code and vice versa', () => {
    assert.ok(U.matchQ('ب-۵-۴-۱ شرح سنجه', 'ب-5-4-1'));
    assert.ok(U.matchQ('ب-5-4-1 شرح سنجه', 'ب-۵-۴-۱'));
    assert.ok(U.matchQ('ب-۵-۴-۱ شرح سنجه', 'ب-٥-٤-١'));
  });
  it('half-space and spaced forms match each other', () => {
    assert.ok(U.matchQ('برنامه‌ریزی می‌شود', 'برنامه ریزی'));
    assert.ok(U.matchQ('برنامه ریزی می شود', 'می‌شود'));
  });
  it('multi-word query requires every token, any order', () => {
    assert.ok(U.matchQ('ایمنی بیمار در بخش اورژانس', 'اورژانس ایمنی'));
    assert.ok(!U.matchQ('ایمنی بیمار در بخش اورژانس', 'اورژانس داروخانه'));
  });
  it('empty query matches, unrelated query does not', () => {
    assert.ok(U.matchQ('هر متنی', ''));
    assert.ok(!U.matchQ('کنترل عفونت', 'داروخانه'));
  });
  it('all three catalog searches use matchQ, none raw-indexOf the query', () => {
    for (const f of ['public/js/catalog/quickfind.js', 'public/js/catalog/directory.js', 'public/js/catalog/measures.js']) {
      const src = read(f);
      assert.match(src, /U\.matchQ\(/, f);
      assert.doesNotMatch(src, /toLowerCase\(\)\.indexOf\(q\)/, f);
    }
  });
});
