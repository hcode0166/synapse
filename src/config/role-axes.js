/**
 * منبع واحد حقیقت برای دسترسی نقش‌ها به محورهای اعتباربخشی (ویرایش ششم — فاز ۵).
 *
 * اصل حاکم: فهرست محورهای هر نقش باید دربرگیرنده‌ی همه‌ی محورهایی باشد که سنجه‌های
 * آن‌ها در ستون accreditation_sections.responsible_role به همان نقش نسبت داده شده‌اند.
 */
const { canonicalRole } = require('./role-registry');

const ROLE_AXES = {
  // نقش‌های با دید کامل (دارای مجوز view_all_dashboards)
  admin: '*',
  hospital_admin: '*',
  quality_manager: '*',
  quality_control_manager: '*',
  hospital_president: '*',
  accreditation_manager: '*',

  // پست‌های تخصصی و مدیریتی سازمانی — منطبق بر کتاب سنجه‌های ملی نسل ششم
  technical_officer: ['الف-1', 'الف-5', 'الف-6', 'الف-7', 'ب-1', 'ب-2', 'ب-3', 'ب-6', 'ب-7', 'ب-8', 'ب-9'],
  hr_manager: ['الف-1', 'الف-3'],
  occupational_health_officer: ['الف-2', 'الف-3', 'الف-6'],
  environmental_health_officer: ['الف-1', 'الف-6', 'ج-1'],
  nutrition_manager: ['الف-6', 'ب-1', 'ج-1'],
  financial_manager: ['الف-1', 'الف-5', 'ج-1'],
  accounting_manager: ['الف-1'],
  patient_safety_officer: ['الف-1', 'الف-2', 'ب-1', 'ب-2', 'ب-3', 'ب-5', 'ب-6', 'ب-9', 'ج-2'],
  medical_equipment_engineer: ['الف-2', 'الف-7'],
  it_manager: ['الف-5'],
  medical_records_manager: ['الف-5', 'ج-2'],
  social_worker: ['ب-1', 'ج-1', 'ج-2'],
  logistics_manager: ['الف-1', 'الف-2', 'الف-6', 'ج-1'],

  // کادر عالی و سرپرستی پرستاری
  nursing_director: ['الف-1', 'الف-3', 'الف-4', 'ب-1', 'ب-2', 'ب-3', 'ب-4', 'ب-5', 'ب-9', 'ج-1', 'ج-2'],
  nursing_office_assistant: ['الف-3', 'الف-4', 'ب-1'],
  education_supervisor: ['الف-1', 'الف-3', 'الف-4', 'ب-1', 'ب-4', 'ب-9', 'ج-2'],
  clinical_supervisor: ['الف-5', 'ب-1', 'ب-2', 'ب-3', 'ب-8', 'ب-9'],
  supervisor_clinical: ['الف-5', 'ب-1', 'ب-2', 'ب-3', 'ب-8', 'ب-9'],
  infection_control_supervisor: ['الف-6', 'ب-1', 'ب-5', 'ب-9'],
  infection_supervisor: ['الف-6', 'ب-1', 'ب-5', 'ب-9'],
  head_nurse: ['الف-4', 'ب-1', 'ب-2', 'ب-5'],
  breastfeeding_specialist: ['ب-4'],
  breastfeeding: ['ب-4'],

  // نام‌های مستعار سازگاری
  safety_officer: ['الف-1', 'الف-2', 'ب-1'],
  env_health: ['الف-6', 'ج-1'],
  equipment: ['الف-7'],
  pharmacist: ['ب-6'],
  lab_manager: ['ب-8'],
  imaging_manager: ['ب-7'],
  blood_bank: ['ب-8'],
  him_officer: ['الف-5'],
  disaster_officer: ['الف-2'],
  hr_officer: ['الف-3'],

  // کادر بالینی پایه و گزارش‌دهنده
  staff_nurse: ['ب-1', 'ب-5'],
  nurse: ['ب-1', 'ب-5'],
  anonymous_reporter: [],
};

/**
 * دامنه‌ی محورهای یک کاربر. پیش‌فرض «رد» است، نه «همه»:
 * نقشی که در نگاشت نیست فقط در صورت داشتن مجوز view_all_dashboards دید کامل می‌گیرد.
 * @returns {'*'|string[]}
 */
function scopeFor(roleCode, permissions) {
  // کد مستعار باید همان دامنه کد اصلی را بگیرد؛ وگرنه مثلاً
  // safety_officer فقط ۳ محور می‌دید ولی patient_safety_officer هر ۹ محور را.
  const canonical = canonicalRole(roleCode);
  const sc = ROLE_AXES[canonical || roleCode];
  if (sc !== undefined) return sc;
  return (permissions || []).includes('view_all_dashboards') ? '*' : [];
}

/** کد محور را از کد سنجه استخراج می‌کند: «الف-4-1-3» -> «الف-4» */
function axisCodeOf(code) {
  const p = String(code || '').split('-');
  return p.length >= 2 ? p[0] + '-' + p[1] : null;
}

/**
 * آیا کاربر به یک سنجه‌ی مشخص دسترسی دارد؟ لایه‌ی دوم (دسترسی موردی) روی لایه‌ی نقش/محور.
 * قاعده: grant موردی همیشه اجازه می‌دهد؛ deny موردی همیشه رد می‌کند و بر دسترسی نقش می‌چربد.
 */
function measureAllowed(scope, measure, ov) {
  if (ov && ov.grants && ov.grants.has(measure.id)) return true;
  if (ov && ov.denies && ov.denies.has(measure.id)) return false;
  return scope === '*' || scope.includes(axisCodeOf(measure.code));
}

module.exports = { ROLE_AXES, scopeFor, axisCodeOf, measureAllowed };
