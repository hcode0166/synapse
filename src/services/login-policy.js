/**
 * login-policy.js — سیاست مرکزی ورود (اصلاح QA نهایی)
 * ---------------------------------------------------------------------------
 * ۱) دستور صریح مالک (۲۰۲۶-۱۲-۲۵): ورود کاربران/سمت‌ها اصلاً رمز ندارد؛
 *    کارفرما هر لحظه با کلیک روی هر سمت وارد می‌شود — در production هم.
 *    تنظیم ذخیره‌شده require_password و متغیر ALLOW_PASSWORDLESS_ROLE_LOGIN
 *    دیگر اثری بر ورود سمت‌ها ندارند. تنها ورود رمزی سامانه پنل
 *    دولوپر/سوپرادمین است (POST /api/auth/super-login) که رمز، قفل حساب
 *    و رد رمز پیش‌فرض عمومی روی آن سر جایش است.
 *
 * ۲) رمزهای پیش‌فرضِ عمومی: رمزهای نمایشیِ داخل seedها و مستندات قدیمی در مخزن عمومی
 *    دیده شده‌اند. در production ورود با هر کدام از آن‌ها رد می‌شود تا مدیر مجبور به
 *    تعویض رمز شود. فقط هش SHA-256 آن‌ها اینجاست، نه خود رمز.
 */
'use strict';
const crypto = require('crypto');
const config = require('../config/app');

const PUBLIC_DEFAULT_PASSWORD_SHA256 = new Set([
  'ef6129290c7d371da2598cd4c1e9725514397d18ebabca118c206df1ec6c5a11',
  'ac0e7d037817094e9e0b4441f9bae3209d67b02fa484917065f71b16109a1a78',
  '6269bdc44514c668efb1ee9442d68ac81c662367fa36c1883e3027ee197f4036',
  '72b50475a82f507581c573605ab80d63be35c2e794fa53248b89ecb564a228db',
  '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92',
  '7ebb03c9d38d6061ae55d9d30f5e4918386a9238a63c6d0b0801eb058c5c6d51',
]);

function isProduction() {
  return !!config.isProduction || process.env.NODE_ENV === 'production';
}

/** ورود بدون رمز سمت‌ها همیشه مجاز است (دستور مالک ۲۰۲۶-۱۲-۲۵)، حتی production. */
function passwordlessAllowedByEnv() {
  return true;
}

/**
 * رمز برای ورود کاشی‌ای لازم است؟
 * @param {string|undefined|null} storedValue مقدار platform_settings.require_password ('1'|'0'|undefined)
 */
function effectivePasswordRequired(storedValue) {
  // سمت‌ها هرگز رمز نمی‌خواهند؛ storedValue فقط برای سازگاری امضا نگه داشته شده.
  void storedValue;
  return false;
}

/** آیا این رمز یکی از رمزهای پیش‌فرضِ منتشرشده است؟ */
function isPublicDefaultPassword(pw) {
  if (typeof pw !== 'string' || !pw) return false;
  return PUBLIC_DEFAULT_PASSWORD_SHA256.has(crypto.createHash('sha256').update(pw, 'utf8').digest('hex'));
}

/** در production ورود با رمز پیش‌فرض عمومی رد شود. */
function rejectPublicDefaultInProduction(pw) {
  return isProduction() && isPublicDefaultPassword(pw);
}

const DEFAULT_PASSWORD_BLOCKED_MESSAGE =
  'این حساب هنوز رمز پیش‌فرض عمومی دارد و در محیط واقعی پذیرفته نمی‌شود. از مدیر سامانه بخواهید رمز را بازنشانی کند.';

module.exports = {
  passwordlessAllowedByEnv,
  effectivePasswordRequired,
  isPublicDefaultPassword,
  rejectPublicDefaultInProduction,
  DEFAULT_PASSWORD_BLOCKED_MESSAGE,
};
