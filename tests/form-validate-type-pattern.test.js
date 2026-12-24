/** Wrong-typed values must not pass; an invalid schema pattern must not crash validation. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
describe('validateValue type/pattern guards', () => {
  it('object/array/boolean rejected for string field', () => {
    assert.match(Engine.validateValue({title:'نام',type:'string'}, {}, true), /متن/);
    assert.match(Engine.validateValue({title:'نام',type:'string'}, [], true), /متن/);
    assert.match(Engine.validateValue({title:'نام',type:'string'}, true, true), /متن/);
  });
  it('boolean/array/object types enforced, valid values pass', () => {
    assert.match(Engine.validateValue({title:'تأیید',type:'boolean'}, 'بله', true), /بله\/خیر/);
    assert.equal(Engine.validateValue({title:'تأیید',type:'boolean'}, false, true), null);
    assert.match(Engine.validateValue({title:'فهرست',type:'array'}, 'x', true), /فهرست/);
    assert.equal(Engine.validateValue({title:'فهرست',type:'array'}, [], false), null);
    assert.match(Engine.validateValue({title:'داده',type:'object'}, [], true), /قالب/);
  });
  it('invalid pattern returns error instead of throwing', () => {
    assert.match(Engine.validateValue({title:'کد',type:'string',pattern:'['}, 'x', true), /قالب/);
    assert.equal(Engine.validateValue({title:'کد',type:'string',pattern:'[0-9]+'}, '123', true), null);
  });
});
