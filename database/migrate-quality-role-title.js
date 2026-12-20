'use strict';
/**
 * یکسان‌سازی عنوان سمت کیفیت: «مدیر بهبود کیفیت»
 * ---------------------------------------------------------------------------
 * عنوان این سمت در بعضی سیدها «مدیر بهبود کیفیت» بود و در منو/راهنما «مدیر
 * بهبود کیفیت»؛ کاشی ورود و عنوان آموزش از roles.title_fa می‌خوانند. این
 * مهاجرت روی دیتابیس موجود عنوان را اصلاح می‌کند؛ کد نقش
 * quality_control_manager عوض نمی‌شود. Idempotent است.
 * Run: node database/migrate-quality-role-title.js
 */
const { query } = require('../src/config/database');

function runMigration() {
  const res = query(
    `UPDATE roles SET title_fa = 'مدیر بهبود کیفیت'
      WHERE code = 'quality_control_manager' AND title_fa <> 'مدیر بهبود کیفیت'`
  );
  const changed = (res && (res.changes != null ? res.changes : res.rowCount)) || 0;
  if (changed) console.log(`[QualityRoleTitle] عنوان ${changed} نقش به «مدیر بهبود کیفیت» اصلاح شد`);
  return { changed };
}

module.exports = { runMigration };
if (require.main === module) runMigration();
