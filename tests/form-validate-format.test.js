/** Standard JSON Schema formats must be enforced client- and server-side;
 * Ajv without ajv-formats silently ignores them. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const { isValidFormat } = require('../src/modules/forms/format-check');
const v = (format, val) => Engine.validateValue({ title: 'فیلد', type: 'string', format }, val, true);
const cases = [
  ['email', 'test@example.ir', 'نه-ایمیل'],
  ['date', '2026-02-28', '2026-02-30'],
  ['time', '23:59:30', '24:00'],
  ['date-time', '2026-12-23T01:16:00+03:30', '2026-12-23 25:00'],
  ['uri', 'https://hsssn.ir/synapse/', 'نشانی بدون پروتکل'],
  ['uuid', '123e4567-e89b-12d3-a456-426614174000', '123e4567'],
  ['ipv4', '192.168.1.1', '999.1.1.1'],
  ['ipv6', '::1', ':::'],
  ['hostname', 'hsssn.ir', '-bad-.ir'],
  ['regex', '^تست+$', '(['],
];
describe('validateValue standard formats', () => {
  for (const [format, good, bad] of cases) {
    it(`${format}: valid accepted, invalid rejected (client + server)`, () => {
      assert.equal(v(format, good), null);
      assert.match(v(format, bad), /باید/);
      assert.equal(isValidFormat(format, good), true);
      assert.equal(isValidFormat(format, bad), false);
    });
  }
  it('unknown/custom format is not rejected here (jalali-date handled separately)', () => {
    assert.equal(v('jalali-date', '۱۴۰۵/۰۱/۰۱'), null);
    assert.equal(isValidFormat('custom-format', 'هر متن'), true);
  });
});
