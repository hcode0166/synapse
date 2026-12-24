/** Object nested schema (required/properties/additionalProperties) and const must be enforced. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const def = { title: 'گروه', type: 'object', required: ['نام'],
  properties: { نام: { title: 'نام', type: 'string', minLength: 3 }, سن: { title: 'سن', type: 'integer', minimum: 0 } },
  additionalProperties: false };
describe('validateValue object/const constraints', () => {
  it('missing nested required rejected', () => {
    assert.match(Engine.validateValue(def, {}, true), /الزامی/);
    assert.match(Engine.validateValue(def, { نام: '  ' }, true), /الزامی/);
  });
  it('nested property constraints enforced', () => {
    assert.match(Engine.validateValue(def, { نام: 'اب' }, true), /دست‌کم 3/);
    assert.match(Engine.validateValue(def, { نام: 'تست', سن: -1 }, true), /کمتر از 0/);
    assert.equal(Engine.validateValue(def, { نام: 'تست', سن: 5 }, true), null);
    assert.equal(Engine.validateValue(def, { نام: 'تست' }, true), null);
  });
  it('additionalProperties false rejects extra keys; schema form validates them', () => {
    assert.match(Engine.validateValue(def, { نام: 'تست', اضافی: 1 }, true), /اضافی/);
    const open = { title: 'نقشه', type: 'object', properties: {}, additionalProperties: { type: 'integer', minimum: 0 } };
    assert.match(Engine.validateValue(open, { الف: -1 }, true), /کمتر از 0/);
    assert.equal(Engine.validateValue(open, { الف: 1 }, true), null);
  });
  it('const enforced, including object const', () => {
    assert.match(Engine.validateValue({ title: 'وضعیت', const: 'فعال' }, 'غیرفعال', true), /ثابت/);
    assert.equal(Engine.validateValue({ title: 'وضعیت', const: 'فعال' }, 'فعال', true), null);
    assert.equal(Engine.validateValue({ title: 'پیکربندی', const: { الف: 1 } }, { الف: 1 }, true), null);
    assert.match(Engine.validateValue({ title: 'پیکربندی', const: { الف: 1 } }, { الف: 2 }, true), /ثابت/);
  });
});
