/** تاریخ شمسی موتور فرم: فرم‌ساز jalali-date می‌ساخت ولی موتور/سرور نمی‌شناختند. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/enterprise-form-engine.js');
const { parseJalaliDateStr } = require('../src/config/jalali');

describe('jalali-date form field', () => {
  it('valid dates normalize (Persian digits, separators, leap Esfand 1403)', () => {
    assert.equal(Engine.parseJalaliDate('۱۴۰۵/۰۱/۰۱'), '1405/01/01');
    assert.equal(Engine.parseJalaliDate('1403-12-30'), '1403/12/30'); // 1403 کبیسه
    assert.equal(parseJalaliDateStr('۱۴۰۳/۱۲/۳۰'), '1403/12/30');
    assert.equal(parseJalaliDateStr('1405.6.31'), '1405/06/31');
  });
  it('invalid dates rejected client and server', () => {
    for (const bad of ['1404/12/30', '1405/07/31', '1405/13/01', '1405/01/32', '1405/00/10', 'امروز', '1405/1', '']) {
      assert.equal(Engine.parseJalaliDate(bad), null, bad);
      assert.equal(parseJalaliDateStr(bad), null, bad);
    }
  });
  it('validateValue enforces jalali format/widget in Persian', () => {
    assert.match(Engine.validateValue({ title: 'تاریخ', format: 'jalali-date' }, '1404/12/30', false), /تاریخ شمسی/);
    assert.match(Engine.validateValue({ title: 'تاریخ', 'ui:widget': 'jalali-date' }, 'x', false), /تاریخ شمسی/);
    assert.equal(Engine.validateValue({ title: 'تاریخ', format: 'jalali-date' }, '1405/01/01', true), null);
  });
});
