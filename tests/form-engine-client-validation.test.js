/** P1: defaults/help wiring + Persian digits + client validation (pure helpers). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Engine = require('../public/js/enterprise-form-engine.js');

describe('form engine client validation', () => {
  it('normalizes Persian and Arabic digits', () => {
    assert.equal(Engine.normalizeDigits('۱۴۰۵'), '1405');
    assert.equal(Engine.normalizeDigits('٠٩١٢'), '0912');
    assert.equal(Engine.normalizeDigits('سال ۱۴۰۵'), 'سال 1405');
  });
  it('required empty fails, optional empty passes, 0/false pass', () => {
    assert.match(Engine.validateValue({title:'سال'}, '', true), /الزامی/);
    assert.equal(Engine.validateValue({title:'سال'}, '', false), null);
    assert.equal(Engine.validateValue({title:'امتیاز',type:'integer'}, 0, true), null);
  });
  it('min/max/integer enforced in Persian', () => {
    assert.match(Engine.validateValue({title:'امتیاز',type:'number',minimum:1,maximum:5}, 9, false), /بیشتر از 5/);
    assert.match(Engine.validateValue({title:'امتیاز',type:'number',minimum:1}, 0, false), /کمتر از 1/);
    assert.match(Engine.validateValue({title:'سال',type:'integer'}, 1405.5, false), /عدد صحیح/);
    assert.match(Engine.validateValue({title:'سال',type:'integer'}, 'abc', false), /باید عدد/);
  });
  it('length/pattern/email/enum enforced', () => {
    assert.match(Engine.validateValue({title:'کد',type:'string',minLength:3}, 'ab', false), /دست‌کم 3/);
    assert.match(Engine.validateValue({title:'کد',type:'string',pattern:'\\d+'}, 'ab', false), /قالب/);
    assert.match(Engine.validateValue({title:'ایمیل',type:'string',format:'email'}, 'x', false), /ایمیل معتبر/);
    assert.match(Engine.validateValue({title:'ماه',enum:['مهر']}, 'تیر', false), /گزینه/);
    assert.equal(Engine.validateValue({title:'ماه',enum:['مهر']}, 'مهر', true), null);
  });
  it('wiring: defaults, ui:help/placeholder, label for, unique ids, aria-invalid', () => {
    const src = fs.readFileSync(require('node:path').join(__dirname,'..','public/js/enterprise-form-engine.js'),'utf8');
    for (const k of ['d.default','ui:help','ui:placeholder',"label.setAttribute('for'",'aria-invalid','inputmode','ef-error']) assert.ok(src.includes(k), k);
    assert.ok(!src.includes('ef-input-${name}'), 'global field ids removed');
  });
});
