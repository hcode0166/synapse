/** Schema composition (allOf/anyOf/oneOf/not), type arrays, boolean subschemas
 *  and object size/dependency/pattern rules must be enforced client-side,
 *  matching the server-side schema validation. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const v = (def, val) => Engine.validateValue({ title: 'فیلد', ...def }, val, true);
describe('validateValue schema composition', () => {
  it('allOf/anyOf/oneOf/not enforced', () => {
    assert.match(v({ allOf: [{ type: 'integer' }, { minimum: 10 }] }, 5), /کمتر از 10/);
    assert.equal(v({ allOf: [{ type: 'integer' }, { minimum: 10 }] }, 12), null);
    assert.match(v({ anyOf: [{ type: 'string', minLength: 3 }, { type: 'integer' }] }, 'اب'), /قالب/);
    assert.equal(v({ anyOf: [{ type: 'string', minLength: 3 }, { type: 'integer' }] }, 7), null);
    assert.match(v({ oneOf: [{ type: 'integer' }, { minimum: 0 }] }, 5), /دقیقاً با یکی/);
    assert.match(v({ oneOf: [{ type: 'integer' }, { type: 'string' }] }, true), /دقیقاً با یکی/);
    assert.equal(v({ oneOf: [{ type: 'integer' }, { type: 'string' }] }, 5), null);
    assert.match(v({ type: 'string', not: { const: 'ممنوع' } }, 'ممنوع'), /مجاز ندارد/);
    assert.equal(v({ type: 'string', not: { const: 'ممنوع' } }, 'تست'), null);
  });
  it('type as array enforced, including null', () => {
    assert.match(v({ type: ['string', 'null'] }, 42), /قالب درستی ندارد/);
    assert.equal(v({ type: ['string', 'null'] }, 'تست'), null);
    assert.match(v({ type: ['integer', 'boolean'] }, 1.5), /قالب درستی ندارد/);
    assert.equal(v({ type: ['integer', 'boolean'] }, true), null);
  });
  it('boolean subschemas enforced (items/properties false)', () => {
    assert.match(v({ type: 'array', items: false }, [1]), /نباید موردی/);
    assert.equal(Engine.validateValue({ title: 'فیلد', type: 'array', items: false }, [], false), null);
    assert.match(v({ type: 'object', properties: { ممنوع: false } }, { ممنوع: 1 }), /نمی‌پذیرد/);
    assert.equal(v({ type: 'object', properties: { ممنوع: false } }, {}), null);
  });
  it('min/maxProperties, dependentRequired, patternProperties enforced', () => {
    assert.match(v({ type: 'object', minProperties: 2 }, { الف: 1 }), /دست‌کم 2 فیلد/);
    assert.match(v({ type: 'object', maxProperties: 1 }, { الف: 1, ب: 2 }), /حداکثر 1 فیلد/);
    const dep = { type: 'object', dependentRequired: { نوع: ['توضیح'] } };
    assert.match(v(dep, { نوع: 'تست' }), /الزامی است/);
    assert.equal(v(dep, { نوع: 'تست', توضیح: 'دلیل' }), null);
    assert.equal(v(dep, {}), null);
    const pat = { type: 'object', patternProperties: { '^نمره_': { type: 'integer', minimum: 0 } }, additionalProperties: false };
    assert.match(v(pat, { نمره_الف: -1 }), /کمتر از 0/);
    assert.equal(v(pat, { نمره_الف: 3 }), null);
    assert.match(v(pat, { اضافی: 1 }), /اضافی/);
  });
});
