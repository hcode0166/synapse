/**
 * گارد رگرسیون: فرم‌ساز باید client_token بفرستد تا گارد ضدتکراری سرور فعال شود.
 * توکن در تلاش دوباره ثابت می‌ماند و فقط بعد از ذخیره موفق تازه می‌شود؛
 * دکمه ثبت هم هنگام ارسال غیرفعال است تا دوبار کلیک رکورد تکراری نسازد.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(
  path.join(__dirname, '..', 'public', 'js', 'views', 'users', 'form-filler.js'),
  'utf8'
);

describe('فرم‌ساز — client_token و جلوگیری از ارسال تکراری', () => {
  it('توکن یکتا ساخته و همراه داده ارسال می‌شود', () => {
    assert.match(src, /crypto\.randomUUID/);
    assert.match(src, /client_token: clientToken/);
  });

  it('توکن فقط بعد از ذخیره موفق تازه می‌شود، نه در خطا', () => {
    const successIdx = src.indexOf('اطلاعات با موفقیت ذخیره شد');
    const rotateIdx = src.indexOf('clientToken = newClientToken()', successIdx);
    const catchIdx = src.indexOf('} catch (e) {', successIdx);
    assert.ok(successIdx > -1 && rotateIdx > successIdx && rotateIdx < catchIdx);
  });

  it('هنگام ارسال، ارسال دوم و دکمه ثبت بسته است', () => {
    assert.match(src, /if \(submitting\) return;/);
    assert.match(src, /btn\.disabled = true/);
    assert.match(src, /btn\.disabled = false/);
  });

  it('پاسخ duplicate سرور به کاربر گفته می‌شود', () => {
    assert.match(src, /res\.duplicate/);
  });
});
