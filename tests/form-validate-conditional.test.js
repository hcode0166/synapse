/** Conditional schema rules (if/then/else, dependentSchemas, propertyNames)
 * and array tuple/contains rules (prefixItems, contains, min/maxContains)
 * must be enforced client-side, matching server-side schema validation. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const v = (def, val) => Engine.validateValue({ title: 'فیلد', ...def }, val, true);
describe('validateValue conditional schema', () => {
  it('if/then/else enforced', () => {
    const def = {
      type: 'object',
      if: { properties: { نوع: { const: 'تست' } }, required: ['نوع'] },
      then: { required: ['توضیح'] },
      else: { required: ['دلیل'] },
    };
    assert.match(v(def, { نوع: 'تست' }), /الزامی/);
    assert.equal(v(def, { نوع: 'تست', توضیح: 'متن' }), null);
    assert.match(v(def, { نوع: 'عادی' }), /الزامی/);
    assert.equal(v(def, { نوع: 'عادی', دلیل: 'متن' }), null);
  });
  it('dependentSchemas enforced only when trigger key present', () => {
    const def = {
      type: 'object',
      dependentSchemas: { نوع: { required: ['توضیح'] } },
    };
    assert.match(v(def, { نوع: 'تست' }), /الزامی/);
    assert.equal(v(def, { نوع: 'تست', توضیح: 'متن' }), null);
    assert.equal(v(def, {}), null);
    assert.match(v({ type: 'object', dependentSchemas: { نوع: false } }, { نوع: 'تست' }), /مجاز نیست/);
  });
  it('propertyNames enforced', () => {
    const def = { type: 'object', propertyNames: { pattern: 'نمره_.+' } };
    assert.match(v(def, { اضافی: 1 }), /نام فیلد/);
    assert.equal(v(def, { نمره_الف: 3 }), null);
    assert.equal(v(def, {}), null);
  });
  it('prefixItems enforced per position', () => {
    const def = { type: 'array', prefixItems: [{ type: 'string' }, { type: 'integer', minimum: 0 }] };
    assert.match(v(def, ['تست', -1]), /کمتر از 0/);
    assert.match(v(def, [5, 3]), /باید متن باشد/);
    assert.equal(v(def, ['تست', 3]), null);
    assert.equal(v(def, ['تست']), null);
    assert.match(v({ type: 'array', prefixItems: [false] }, [1]), /نمی‌پذیرد/);
  });
  it('contains with min/maxContains enforced', () => {
    const def = { type: 'array', contains: { const: 'تست' } };
    assert.match(v(def, ['عادی']), /دست‌کم 1 مورد/);
    assert.equal(v(def, ['عادی', 'تست']), null);
    const ranged = { type: 'array', contains: { type: 'integer' }, minContains: 2, maxContains: 2 };
    assert.match(v(ranged, [1, 'تست']), /دست‌کم 2 مورد/);
    assert.match(v(ranged, [1, 2, 3]), /حداکثر 2 مورد/);
    assert.equal(v(ranged, [1, 2, 'تست']), null);
  });
});
