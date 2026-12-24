/** Deep equality (uniqueItems/enum/const) must ignore object key order,
 * matching server-side Ajv. Raw JSON.stringify is key-order sensitive and
 * let duplicate objects through / rejected valid enum+const values. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const v = (def, val) => Engine.validateValue({ title: 'فیلد', ...def }, val, true);
describe('validateValue deep equality', () => {
  it('uniqueItems detects duplicate objects regardless of key order', () => {
    assert.match(v({ type: 'array', uniqueItems: true }, [{ الف: 1, ب: 2 }, { ب: 2, الف: 1 }]), /تکراری/);
    assert.equal(v({ type: 'array', uniqueItems: true }, [{ الف: 1 }, { الف: 2 }]), null);
    assert.match(v({ type: 'array', uniqueItems: true }, [[1, { الف: 1, ب: 2 }], [1, { ب: 2, الف: 1 }]]), /تکراری/);
  });
  it('enum accepts object value regardless of key order', () => {
    assert.equal(v({ enum: [{ الف: 1, ب: 2 }] }, { ب: 2, الف: 1 }), null);
    assert.match(v({ enum: [{ الف: 1 }] }, { الف: 2 }), /گزینه‌های مجاز/);
  });
  it('const accepts object value regardless of key order', () => {
    assert.equal(v({ const: { الف: 1, ب: { ج: 3, د: 4 } } }, { ب: { د: 4, ج: 3 }, الف: 1 }), null);
    assert.match(v({ const: { الف: 1 } }, { الف: 1, ب: 2 }), /مقدار ثابت/);
  });
});
