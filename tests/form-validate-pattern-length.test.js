/** pattern is unanchored in JSON Schema (partial match, like server Ajv) and
 * string length counts Unicode code points, not UTF-16 units. The client
 * anchored pattern fully and used String.length, rejecting values the
 * server accepts (e.g. digits inside text, emoji within maxLength). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const v = (def, val) => Engine.validateValue({ title: 'فیلد', ...def }, val, true);
describe('validateValue pattern/length semantics', () => {
  it('pattern matches partially like Ajv, anchors still work when written', () => {
    assert.equal(v({ type: 'string', pattern: '\\d+' }, 'ab12cd'), null);
    assert.match(v({ type: 'string', pattern: '\\d+' }, 'abcd'), /قالب/);
    assert.match(v({ type: 'string', pattern: '^\\d+$' }, 'ab12'), /قالب/);
    assert.equal(v({ type: 'string', pattern: '^\\d+$' }, '123'), null);
  });
  it('minLength/maxLength count code points, not UTF-16 units', () => {
    assert.equal(v({ type: 'string', maxLength: 2 }, '😀😀'), null);
    assert.match(v({ type: 'string', maxLength: 1 }, '😀😀'), /حداکثر/);
    assert.match(v({ type: 'string', minLength: 3 }, '😀😀'), /دست‌کم/);
    assert.equal(v({ type: 'string', minLength: 2, maxLength: 5 }, 'سلام'), null);
  });
});
