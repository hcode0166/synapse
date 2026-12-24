/** Required field filled with spaces only, and NaN/Infinity numbers, must not pass validation. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
describe('validateValue blank/NaN guards', () => {
  it('whitespace-only required string is rejected', () => {
    assert.match(Engine.validateValue({title:'نام',type:'string'}, '   ', true), /الزامی/);
    assert.equal(Engine.validateValue({title:'نام',type:'string'}, '   ', false), null);
  });
  it('NaN and Infinity are rejected as numbers', () => {
    assert.match(Engine.validateValue({title:'امتیاز',type:'number'}, NaN, true), /عدد/);
    assert.match(Engine.validateValue({title:'امتیاز',type:'integer'}, Infinity, false), /عدد/);
  });
  it('valid values still pass', () => {
    assert.equal(Engine.validateValue({title:'نام',type:'string'}, ' تست ', true), null);
    assert.equal(Engine.validateValue({title:'امتیاز',type:'integer'}, 0, true), null);
  });
});
