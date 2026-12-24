/** Array/number schema constraints must be enforced; required empty list must not pass. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
describe('validateValue array/number constraints', () => {
  it('required empty array rejected, optional empty array passes', () => {
    assert.match(Engine.validateValue({ title: 'فهرست', type: 'array' }, [], true), /الزامی/);
    assert.equal(Engine.validateValue({ title: 'فهرست', type: 'array' }, [], false), null);
  });
  it('minItems/maxItems/uniqueItems enforced', () => {
    assert.match(Engine.validateValue({ title: 'فهرست', type: 'array', minItems: 2 }, ['الف'], true), /دست‌کم 2/);
    assert.match(Engine.validateValue({ title: 'فهرست', type: 'array', maxItems: 1 }, ['الف', 'ب'], true), /حداکثر 1/);
    assert.match(Engine.validateValue({ title: 'فهرست', type: 'array', uniqueItems: true }, ['الف', 'الف'], true), /تکراری/);
    assert.equal(Engine.validateValue({ title: 'فهرست', type: 'array', minItems: 1, uniqueItems: true }, ['الف', 'ب'], true), null);
  });
  it('array item schema enforced per item', () => {
    assert.match(Engine.validateValue({ title: 'نمره‌ها', type: 'array', items: { type: 'integer', minimum: 0 } }, [1, -2], true), /کمتر از 0/);
    assert.match(Engine.validateValue({ title: 'نام‌ها', type: 'array', items: { type: 'string' } }, ['الف', 3], true), /متن/);
    assert.equal(Engine.validateValue({ title: 'نمره‌ها', type: 'array', items: { type: 'integer', minimum: 0 } }, [1, 2], true), null);
  });
  it('exclusive bounds and multipleOf enforced', () => {
    assert.match(Engine.validateValue({ title: 'درصد', type: 'number', exclusiveMinimum: 0 }, 0, true), /بیشتر از 0/);
    assert.match(Engine.validateValue({ title: 'درصد', type: 'number', exclusiveMaximum: 100 }, 100, true), /کمتر از 100/);
    assert.match(Engine.validateValue({ title: 'گام', type: 'number', multipleOf: 5 }, 7, true), /مضربی از 5/);
    assert.equal(Engine.validateValue({ title: 'گام', type: 'number', multipleOf: 0.1 }, 0.3, true), null);
    assert.equal(Engine.validateValue({ title: 'درصد', type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 100 }, 50, true), null);
  });
});
