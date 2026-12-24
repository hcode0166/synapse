/** فرم‌ساز: گزینه‌های لیست ثابت بودند و قابل ویرایش نبودند؛ شناسه فیلد هم در کلیک سریع تکراری می‌شد. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fbParseOptions } = require('../public/js/views/users/admin-form-builder.js');

describe('form builder select options', () => {
  it('parses lines/commas, trims, dedupes preserving order', () => {
    assert.deepEqual(fbParseOptions('بله\nخیر ، بله\n  نامشخص ; '), ['بله', 'خیر', 'نامشخص']);
    assert.deepEqual(fbParseOptions(''), []);
    assert.deepEqual(fbParseOptions(null), []);
  });
  it('builder wires editable options into enum and unique field ids', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/views/users/admin-form-builder.js'), 'utf8');
    assert.match(src, /enum = fbParseOptions\(f\.optionsText\)/);
    assert.doesNotMatch(src, /enum = \['گزینه ۱'/);
    assert.match(src, /optionsText=this\.value/);
    assert.match(src, /\+\+FB_SEQ/);
  });
});
