'use strict';
/**
 * مالکان گام‌های سنجه — منبع مرجع و fallback آموزشی
 * ---------------------------------------------------------------------------
 * ستون step_owners در دیتابیس از JSON مرجع کتاب (ویرایش ششم) سید می‌شود
 * (database/seed-measure-step-owners.js، مهاجرت 083). اگر دیتابیس زنده از
 * اسنپ‌شاتی آمده باشد که آن ستون در آن خالی است ولی schema_migrations اجرای
 * 083 را ثبت کرده باشد، آموزش شخصی برای همهٔ سمت‌ها «۰ سنجه مرتبط» نشان
 * می‌دهد. این ماژول در آن حالت مالکان را مستقیم از همان JSON مرجع و بر اساس
 * کد سنجه می‌خواند؛ متن کتاب دست نمی‌خورد و هیچ داده‌ای در دیتابیس نوشته
 * نمی‌شود. وقتی ستون دیتابیس پر است، همان مقدار دیتابیس ملاک است.
 */
const fs = require('fs');
const path = require('path');

let referenceCache = null;

function referenceOwnersByCode() {
  if (referenceCache) return referenceCache;
  const byCode = new Map();
  try {
    const dataPath = path.join(__dirname, '..', '..', '..', 'database', 'accreditation-standards-data.json');
    const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    for (const sec of Object.values(data)) {
      if (!sec || typeof sec !== 'object' || !sec.axes) continue;
      for (const ax of Object.values(sec.axes)) {
        for (const m of (ax.measures || [])) {
          byCode.set(m.code, (m.steps || []).map(s => (s && s.responsible) || null));
        }
      }
    }
  } catch (err) {
    console.warn('[StepOwnersReference] بارگذاری JSON مرجع ممکن نشد:', err.message);
  }
  referenceCache = byCode;
  return byCode;
}

function parseOwners(raw) {
  if (Array.isArray(raw)) return raw.map(x => (x == null ? null : String(x)));
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(x => (x == null ? null : String(x))) : [];
  } catch (e) { return []; }
}

/**
 * مالکان گام‌های یک سنجه: مقدار دیتابیس اگر مالک واقعی داشته باشد؛ وگرنه
 * (ستون خالی/null/همه null) مقدار JSON مرجع بر اساس کد سنجه.
 */
function ownersForMeasure(measure) {
  const fromDb = parseOwners(measure && measure.step_owners);
  if (fromDb.some(Boolean)) return fromDb;
  const fromReference = referenceOwnersByCode().get(measure && measure.code);
  if (fromReference && fromReference.some(Boolean)) return fromReference.slice();
  return fromDb.length ? fromDb : (fromReference ? fromReference.slice() : []);
}

function normalizeFa(value) {
  return String(value == null ? '' : value)
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .replace(/[()\[\]{}«»"'،؛:.,\/\\\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** آیا کلید نرمال‌شدهٔ سمت/واحد با مالک گام کتاب یکی است؟ */
function ownerHit(key, owner) {
  if (!key || !owner) return false;
  if (key === owner) return true;
  const asciiKey = /^[a-z0-9 ]+$/.test(key);
  const asciiOwner = /^[a-z0-9 ]+$/.test(owner);
  if (asciiKey || asciiOwner) {
    const kt = key.split(' ').filter(Boolean);
    const ot = owner.split(' ').filter(Boolean);
    return kt.some(t => t.length >= 2 && ot.includes(t));
  }
  return key.length >= 4 && (key.includes(owner) || owner.includes(key));
}

module.exports = { referenceOwnersByCode, parseOwners, ownersForMeasure, normalizeFa, ownerHit };
