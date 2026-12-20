'use strict';
/**
 * کمک‌تابع‌های مشترک سیدهای بوت.
 *
 * resolveSeedHospitalId: چند سید محتوایی شناسهٔ بیمارستان دیتابیس قدیمی را
 * ثابت نوشته بودند. روی دیتابیس تازه آن شناسه وجود ندارد و درج با خطای
 * کلید خارجی می‌شکست (گام‌های ۱۲۱، ۱۲۲، ۱۲۴، ۱۲۵ در تست دیتابیس تازه
 * ۲۰۲۶-۱۲-۲۱). اگر شناسهٔ ترجیحی در همین دیتابیس هست همان برگردانده
 * می‌شود تا رفتار دیتابیس موجود عوض نشود؛ وگرنه نخستین بیمارستان فعال
 * همین دیتابیس برگردانده می‌شود. اگر جدول/ردیفی نیست، شناسهٔ ترجیحی
 * برگردانده می‌شود تا رفتار قبلی حفظ شود.
 *
 * ensureColumn: بعضی سیدها ستونی را می‌نویسند که گام دیرتری از زنجیرهٔ
 * بوت می‌سازد (review_date در گام ۰۷۰، is_example در گام ۰۵۰)؛ روی
 * دیتابیس تازه بوت اول آن‌ها را با خطا رد می‌کرد. ساخت ستون پیش از درج،
 * به‌صورت idempotent، همان کاری است که گام سازنده بعداً بی‌خطر تکرار می‌کند.
 */
const { db } = require('../src/config/database-sqlite');

function resolveSeedHospitalId(preferredId) {
  try {
    if (preferredId) {
      const hit = db.prepare('SELECT id FROM hospitals WHERE id = ?').get(preferredId);
      if (hit) return hit.id;
    }
    const first = db.prepare(
      'SELECT id FROM hospitals WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1'
    ).get() || db.prepare('SELECT id FROM hospitals ORDER BY created_at ASC LIMIT 1').get();
    return first ? first.id : preferredId;
  } catch (e) {
    return preferredId;
  }
}

function seedHospitalExists(preferredId) {
  try {
    return !!db.prepare('SELECT id FROM hospitals WHERE id = ?').get(preferredId);
  } catch (e) {
    return false;
  }
}

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (cols.length && !cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

module.exports = { resolveSeedHospitalId, seedHospitalExists, ensureColumn };
