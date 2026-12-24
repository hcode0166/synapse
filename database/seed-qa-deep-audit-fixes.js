/**
 * Migration (Phase 12 — QA Deep Audit Fixes):
 * 1) تضمین ستون created_by در admin_form_submissions
 * 2) تضمین وجود فرم اسکیمایی monthly-program برای همه مراکز فعال + محدودیت سال شمسی (۱۳۹۰..۱۴۵۰) + پوشش همه بخش‌های پرستاری مرکز
 * 3) اعطای مجوز submit_medical_error_report به همه نقش‌های فعال بیمارستانی + همگام‌سازی NIST
 * 4) تکمیل مسئول ۷۰ گام بدون مالک در ۱۷ سنجه روان‌پزشکی (ب-1-10-1..5 و ج-1-5-7..18)
 * 5) بازنگاشت section_id برای اسناد کنترل‌شده و چک‌لیست‌های بدون محور/سنجه (پس از مهاجرت نسل ششم)
 */
'use strict';

const crypto = require('crypto');
const { db } = require('../src/config/database-sqlite');
const { syncAllRoles } = require('../src/services/rbac-sync');

const PSYCH_ROLE_FA = {
  nursing_director: 'مدیر پرستاری',
  nutrition_manager: 'مدیر تغذیه',
  logistics_manager: 'مدیر خدمات پشتیبانی',
};

const DOC_AXIS_PREFIX_MAP = [
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(IC|INF|HAI|CSSD)/i, 'ب-5'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(PHM|DRG|MED|ADR)/i, 'ب-6'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(LAB|BLD|TRN|HEM)/i, 'ب-8'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(IMG|RAD|XRY)/i, 'ب-7'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(NRS|NUR)/i, 'الف-4'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(HRM|HR|OCC|EDU)/i, 'الف-3'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(ENV|WST|GRN)/i, 'الف-6'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(EQP|EQ|BIO|CAL)/i, 'الف-7'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(DIS|CRS|FIR|EMG[-_.]?PLAN)/i, 'الف-2'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(IT|HIM|HIS|REC)/i, 'الف-5'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(PTS|RT|RGT|ETH|CRM)/i, 'ج-2'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(FAC|LOG|NUT|SUP)/i, 'ج-1'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(EMR|ER|TRG|CPR)/i, 'ب-2'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(SRG|OR|ANE)/i, 'ب-3'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(MAT|OBS|NICU|BF)/i, 'ب-4'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(OUT|CLN|AMB)/i, 'ب-9'],
  [/^(POL|SOP|INS|CHK|FRM)?[-_.]?(LDR|QMS|GOV|FIN|ACC|SAFE)/i, 'الف-1'],
];

const KEYWORD_AXIS_MAP = [
  [/عفونت|بهداشت دست|استریل|ایزوله|گندزدا/, 'ب-5'],
  [/دارو|فرمولاری|مخدر|پرخطر|فارماکو/, 'ب-6'],
  [/آزمایشگاه|خون|هموویژ|پلاکت|کراسمچ/, 'ب-8'],
  [/تصویربرداری|رادیولوژی|پرتو|سی‌تی|ام‌آرآی/, 'ب-7'],
  [/پرستار|تحویل شیفت|ترالی احیا/, 'الف-4'],
  [/منابع انسانی|استخدام|صلاحیت|طب کار|نیدل|آموزش کارکنان/, 'الف-3'],
  [/پسماند|بهداشت محیط|کلرسنجی|رختشوی|لاندری|آب/, 'الف-6'],
  [/تجهیزات پزشکی|کالیبراسیون|ونتیلاتور|نگهداشت پیشگیرانه/, 'الف-7'],
  [/بحران|بلایا|مانور|زلزله|اطفای حریق|ژنراتور/, 'الف-2'],
  [/فناوری اطلاعات|پرونده|کدگذاری|بکاپ|مدارک پزشکی|HIS/i, 'الف-5'],
  [/حقوق گیرنده|حقوق بیمار|رضایت آگاهانه|شکایت|منشور/, 'ج-2'],
  [/تسهیلات|تغذیه|آشپزخانه|رفاهی|پذیرش و ترخیص/, 'ج-1'],
  [/اورژانس|تریاژ|احیا|کد ۹۹|کد 99/, 'ب-2'],
  [/جراحی|بیهوشی|اتاق عمل|ریکاوری/, 'ب-3'],
  [/مادر و نوزاد|زایمان|شیر مادر|نوزاد/, 'ب-4'],
  [/سرپایی|درمانگاه|کلینیک/, 'ب-9'],
  [/رهبری|استراتژیک|کیفیت|کمیته|خطا|ایمنی بیمار|شاخص|مالی|بودجه/, 'الف-1'],
];

function normalizeDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function runMigration() {
  // 1. Ensure admin_form_submissions.created_by exists
  try {
    const cols = db.prepare("PRAGMA table_info('admin_form_submissions')").all().map(c => c.name);
    if (cols.length && !cols.includes('created_by')) {
      db.exec('ALTER TABLE admin_form_submissions ADD COLUMN created_by TEXT');
    }
  } catch (e) {}

  // 2. Ensure monthly-program exists for all active hospitals with bounded year_jalali and full ward list
  let formsFixed = 0;
  try {
    const hospitals = db.prepare('SELECT id FROM hospitals WHERE is_active = 1').all();
    const baseWards = ['اورژانس', 'ICU جنرال', 'CCU', 'جراحی مردان', 'جراحی زنان', 'اطفال'];

    for (const h of hospitals) {
      let extraWards = [];
      try {
        extraWards = db.prepare('SELECT title FROM nursing_wards WHERE hospital_id = ? ORDER BY title').all(h.id)
          .map(w => String(w.title || '').trim()).filter(Boolean);
      } catch (e) {}
      const allWards = Array.from(new Set([...baseWards, ...extraWards]));

      const targetSchema = {
        $schema: 'http://json-schema.org/draft-07/schema#',
        title: 'برنامه ماهانه شیفت',
        type: 'object',
        required: ['ward_name', 'month_jalali', 'head_nurse_notes'],
        properties: {
          ward_name: { type: 'string', title: 'نام بخش / واحد', enum: allWards },
          month_jalali: {
            type: 'string',
            title: 'ماه کاری (شمسی)',
            enum: ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
          },
          year_jalali: { type: 'integer', title: 'سال', minimum: 1390, maximum: 1450, default: 1405 },
          head_nurse_notes: { type: 'string', title: 'ملاحظات سرپرستار بخش', maxLength: 1000 },
          has_night_oncall: { type: 'boolean', title: 'آیا شیفت آنکال شبانه نیاز است؟', default: false },
          oncall_contact: {
            type: 'string',
            title: 'شماره تماس آنکال',
            show_if: { field: 'has_night_oncall', equals: true }
          }
        }
      };

      let form = db.prepare("SELECT id FROM forms WHERE hospital_id = ? AND slug = 'monthly-program'").get(h.id);
      if (!form) {
        const formId = crypto.randomUUID();
        const verId = crypto.randomUUID();
        db.prepare(`INSERT INTO forms (id, hospital_id, slug, title, description, category, status)
                    VALUES (?, ?, 'monthly-program', 'برنامه ماهانه شیفت و تفویض وظایف پرسنل', 'ثبت و تأیید برنامه ماهانه شیفت بخش‌ها', 'پرستاری', 'active')`)
          .run(formId, h.id);
        db.prepare(`INSERT INTO form_versions (id, form_id, version_number, schema_json, ui_schema_json, is_published)
                    VALUES (?, ?, 1, ?, '{}', 1)`)
          .run(verId, formId, JSON.stringify(targetSchema));
        form = { id: formId };
        formsFixed++;
      } else {
        const latestVer = db.prepare('SELECT id, schema_json FROM form_versions WHERE form_id = ? ORDER BY version_number DESC LIMIT 1').get(form.id);
        if (latestVer) {
          let cur = null;
          try { cur = JSON.parse(latestVer.schema_json || '{}'); } catch (e) { cur = null; }
          if (cur && cur.properties) {
            const before = JSON.stringify(cur);
            // فقط وصله‌ی حداقلی: بخش‌ها اضافه شوند (هیچ گزینه‌ای حذف نشود) و سال کران‌دار شود
            if (cur.properties.ward_name) {
              const prev = Array.isArray(cur.properties.ward_name.enum) ? cur.properties.ward_name.enum : [];
              cur.properties.ward_name.enum = Array.from(new Set([...prev, ...allWards]));
            }
            if (cur.properties.year_jalali) {
              cur.properties.year_jalali.type = 'integer';
              cur.properties.year_jalali.minimum = 1390;
              cur.properties.year_jalali.maximum = 1450;
            }
            const nextJson = JSON.stringify(cur);
            if (nextJson !== before) {
              db.prepare('UPDATE form_versions SET schema_json = ? WHERE id = ?').run(nextJson, latestVer.id);
              formsFixed++;
            }
          }
        }
      }

    }
  } catch (e) {
    console.error('[Seed QA Fixes] monthly-program error:', e.message);
  }

  // 3. Grant submit_medical_error_report to all hospital roles so all 24 roles can report safety incidents
  let rolesPatched = 0;
  try {
    const allRoles = db.prepare('SELECT id, code, permissions FROM roles').all();
    const updRole = db.prepare('UPDATE roles SET permissions = ? WHERE id = ?');
    for (const r of allRoles) {
      let perms = [];
      try { perms = JSON.parse(r.permissions || '[]'); } catch (e) { perms = []; }
      if (!Array.isArray(perms)) perms = [];
      if (!perms.includes('submit_medical_error_report')) {
        perms.push('submit_medical_error_report');
        updRole.run(JSON.stringify(perms), r.id);
        rolesPatched++;
      }
    }
    syncAllRoles();
  } catch (e) {
    console.error('[Seed QA Fixes] role permissions error:', e.message);
  }

  // 4. Populate step_owners for any measure whose steps have null owners (the 17 psychiatric measures = 70 steps)
  let stepsPatched = 0;
  try {
    const measures = db.prepare("SELECT id, code, responsible_role, step_owners, detail_text FROM accreditation_sections WHERE level_type = 'measure'").all();
    const updSteps = db.prepare('UPDATE accreditation_sections SET step_owners = ? WHERE id = ?');
    for (const m of measures) {
      let arr = [];
      try { arr = JSON.parse(m.step_owners || '[]'); } catch (e) { arr = []; }
      if (!Array.isArray(arr) || arr.length === 0) continue;
      if (arr.some(x => !x || !String(x).trim())) {
        const fallbackFa = PSYCH_ROLE_FA[m.responsible_role] || 'بهبود کیفیت';
        const fixed = arr.map(x => (x && String(x).trim()) ? x : fallbackFa);
        updSteps.run(JSON.stringify(fixed), m.id);
        stepsPatched += arr.filter(x => !x || !String(x).trim()).length;
      }
    }

  } catch (e) {
    console.error('[Seed QA Fixes] step_owners error:', e.message);
  }

  // 5. Re-link orphaned controlled_documents and checklists (section_id IS NULL) to Gen-6 sections
  let docsLinked = 0, chkLinked = 0;
  try {
    const allSecs = db.prepare('SELECT id, code, level_type FROM accreditation_sections').all();
    const byCode = new Map(allSecs.map(s => [normalizeDigits(s.code).trim(), s.id]));

    const resolveSectionId = (codeStr, titleStr, bodyStr) => {
      const text = normalizeDigits(`${titleStr || ''} ${codeStr || ''} ${String(bodyStr || '').slice(0, 400)}`);
      // 1) Exact measure code like ب-1-10-2
      const mMatch = text.match(/(الف|ب|ج)-\d{1,2}-\d{1,2}-\d{1,2}/);
      if (mMatch && byCode.has(mMatch[0])) return byCode.get(mMatch[0]);
      // 2) Exact standard code like الف-5-4
      const sMatch = text.match(/(الف|ب|ج)-\d{1,2}-\d{1,2}/);
      if (sMatch && byCode.has(sMatch[0])) return byCode.get(sMatch[0]);
      // 3) Exact axis code like ب-5
      const aMatch = text.match(/(الف|ب|ج)-\d{1,2}/);
      if (aMatch && byCode.has(aMatch[0])) return byCode.get(aMatch[0]);
      // 4) Doc/checklist code prefix
      for (const [rx, axCode] of DOC_AXIS_PREFIX_MAP) {
        if (rx.test(String(codeStr || '').trim()) && byCode.has(axCode)) return byCode.get(axCode);
      }
      // 5) Persian domain keywords
      for (const [rx, axCode] of KEYWORD_AXIS_MAP) {
        if (rx.test(text) && byCode.has(axCode)) return byCode.get(axCode);
      }
      // بدون نشانه‌ی قطعی، سند را حدسی به محوری نسبت نمی‌دهیم (null می‌ماند و گزارش می‌شود)
      return null;
    };

    const orphanDocs = db.prepare('SELECT id, doc_code, title, purpose FROM controlled_documents WHERE section_id IS NULL').all();
    const updDoc = db.prepare('UPDATE controlled_documents SET section_id = ? WHERE id = ?');
    for (const d of orphanDocs) {
      const sid = resolveSectionId(d.doc_code, d.title, d.purpose);
      if (sid) { updDoc.run(sid, d.id); docsLinked++; }
    }

    const orphanChks = db.prepare('SELECT id, checklist_code, title, purpose FROM checklists WHERE section_id IS NULL').all();
    const updChk = db.prepare('UPDATE checklists SET section_id = ? WHERE id = ?');
    for (const c of orphanChks) {
      const sid = resolveSectionId(c.checklist_code, c.title, c.purpose);
      if (sid) { updChk.run(sid, c.id); chkLinked++; }
    }
  } catch (e) {
    console.error('[Seed QA Fixes] section linkage error:', e.message);
  }

  console.log(`[Seed QA DeepAudit] ✅ forms=${formsFixed} · rolesErrorPerm=+${rolesPatched} · psychSteps=+${stepsPatched} · docsLinked=${docsLinked} · chkLinked=${chkLinked}`);
  return { ok: true, formsFixed, rolesPatched, stepsPatched, docsLinked, chkLinked };
}

module.exports = { runMigration };
if (require.main === module) { runMigration(); process.exit(0); }
