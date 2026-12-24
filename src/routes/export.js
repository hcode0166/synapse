/**
 * مسیرهای خروجی Excel (xlsx) و گزارش‌های پیشرفته
 * ---------------------------------------------------------------
 * چرا فایل جدا: api.js با ۷۲۳KB بزرگ‌ترین فایل پروژه است و تغییر مستقیم آن
 * ریسک merge conflict و باگ‌های ناخواسته دارد. طبق AGENTS.md «کنارش اضافه کن».
 *
 * این router در app.js import و روی /api mount می‌شود — دقیقاً کنار api.js.
 *
 * endpoint ها:
 *   GET /api/export/measures.xlsx      — خروجی سنجه‌ها
 *   GET /api/export/indicators.xlsx    — خروجی شاخص‌ها
 *   GET /api/export/bsc.xlsx           — خروجی BSC
 *   GET /api/export/users.xlsx         — خروجی کاربران
 *   GET /api/export/checklists/:id.xlsx — خروجی چک‌لیست
 *   GET /api/measures/:id/history      — تاریخچه تغییرات وضعیت سنجه
 *   GET /api/measures/:id/trend        — داده‌ی روند (برای نمودار)
 */
'use strict';

const express = require('express');
const router = express.Router();
const { query } = require('../config/database-sqlite');
const { authRequired, requireAnyPermission, requirePermission } = require('../middleware/auth');
const { hospitalScope } = require('../middleware/auth');
const { buildXlsx, buildMultiSheetXlsx } = require('../utils/excel-export');
const gen6Scoring = require('../services/gen6-scoring');
const gapAnalysis = require('../services/gap-analysis');
const safetySignals = require('../services/safety-signals');
const kpiCommitteeBridge = require('../services/kpi-committee-bridge');
const cleanBullet = (v) => (typeof v === 'string' ? v.replace(/[\uf0a7\uf0b7]/g, ' • ') : v);
// چرا: سال سنجه‌ها شمسی است (۱۴۰۴/۱۴۰۵) — پیش‌فرض میلادی خروجی خالی می‌داد.
const { todayJalali, toJalali } = require('../config/jalali');
const { canonicalRole } = require('../config/role-registry');

const ROLE_FA = {
  admin: 'مدیر سیستم / ادمین',
  hospital_president: 'رئیس بیمارستان',
  hospital_manager: 'مدیر بیمارستان',
  quality_manager: 'مسئول بهبود کیفیت',
  accreditation_officer: 'کارشناس اعتباربخشی',
  nursing_director: 'مدیر خدمات پرستاری (مترون)',
  clinical_supervisor: 'سوپروایزر بالینی',
  education_supervisor: 'سوپروایزر آموزشی',
  infection_control_supervisor: 'سوپروایزر کنترل عفونت',
  head_nurse: 'سرپرستار بخش',
  staff_nurse: 'پرستار بخش',
  nurse: 'پرستار',
  nursing_office_assistant: 'کارشناس دفتر پرستاری',
  patient_safety_officer: 'کارشناس ایمنی بیمار',
  medical_equipment_officer: 'مسئول تجهیزات پزشکی',
  environmental_health_officer: 'کارشناس بهداشت محیط',
  occupational_health_officer: 'کارشناس بهداشت حرفه‌ای',
  pharmacy_manager: 'مسئول داروخانه',
  lab_manager: 'مسئول آزمایشگاه',
  imaging_manager: 'مسئول تصویربرداری',
  blood_bank_officer: 'مسئول بانک خون',
  medical_records_manager: 'مسئول مدارک پزشکی و HIM',
  it_manager: 'مسئول فناوری اطلاعات',
  hr_manager: 'مسئول منابع انسانی',
  finance_manager: 'مدیر مالی',
  facilities_manager: 'مسئول تأسیسات و پشتیبانی',
  disaster_manager: 'دبیر بحران و بلایا',
  nutrition_officer: 'مسئول تغذیه',
  social_worker: 'مددکار اجتماعی',
  breastfeeding_specialist: 'کارشناس ترویج تغذیه با شیر مادر',
  public_relations: 'روابط عمومی و شکایات',
  emergency_manager: 'مسئول اورژانس',
  or_supervisor: 'سوپروایزر اتاق عمل',
  maternity_supervisor: 'مسئول زایشگاه و مادر و نوزاد',
  outpatient_manager: 'مسئول درمانگاه و سرپایی',
  cssd_officer: 'مسئول استریلیزاسیون (CSSD)',
  // نقش‌های اصلی رجیستری که در این جدول نبودند و در خروجی اکسل با کد
  // انگلیسی خام چاپ می‌شدند؛ برچسب‌ها هم‌خوان با ROLE_FA فرانت‌اند.
  quality_control_manager: 'مدیر بهبود کیفیت',
  accreditation_manager: 'مدیر اعتباربخشی',
  technical_officer: 'مسئول فنی',
  nutrition_manager: 'مدیر تغذیه',
  financial_manager: 'مدیر مالی',
  accounting_manager: 'مدیر حسابداری',
  medical_equipment_engineer: 'مسئول مهندسی تجهیزات پزشکی',
  logistics_manager: 'مدیر خدمات پشتیبانی',
  pharmacist: 'داروساز',
  blood_bank: 'مسئول بانک خون',
  disaster_officer: 'مسئول بحران و بلایا',
  anonymous_reporter: 'گزارش‌دهنده ناشناس',
  all: 'همه نقش‌ها',
};

function buildRoleMap(hospitalId) {
  const map = { ...ROLE_FA };
  try {
    const rows = query('SELECT code, title_fa FROM roles WHERE hospital_id = ? OR hospital_id IS NULL', [hospitalId]).rows || [];
    for (const r of rows) {
      if (r.code && r.title_fa) map[r.code] = r.title_fa;
    }
  } catch (e) {}
  return map;
}

function roleLabel(code, roleMap) {
  if (!code) return '—';
  const map = roleMap || ROLE_FA;
  return String(code)
    .split(/[,،/|]+/)
    .map((part) => {
      const k = part.trim();
      const canon = canonicalRole(k);
      return map[k] || ROLE_FA[k] || (canon && (map[canon] || ROLE_FA[canon])) || k;
    })
    .filter(Boolean)
    .join('، ') || '—';
}

function toJalaliStr(v) {
  if (!v) return '—';
  const s = String(v).trim();
  if (!s) return '—';
  if (/^1[34]\d{2}[/-]\d{1,2}[/-]\d{1,2}/.test(s)) return s.replace(/-/g, '/').slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const gy = parseInt(m[1], 10);
    const gm = parseInt(m[2], 10);
    const gd = parseInt(m[3], 10);
    if (gy >= 1900 && gy <= 2100) {
      try {
        const j = toJalali(gy, gm, gd);
        const pad = (n) => String(n).padStart(2, '0');
        return `${j.jy}/${pad(j.jm)}/${pad(j.jd)}`;
      } catch (e) {}
    }
  }
  return s;
}

// ========================== خروجی Excel ==========================

// --- سنجه‌ها ---
// گاردِ مجوز (ممیزی AUDIT §9): مصرف‌کننده‌ها UIِ گزارش‌ها (export_reports) و نمای
// اعتباربخشی (درخت)اند — اتحاد سه‌گانه همان الگوی خط ۹۷ در tree.routes.js است.
router.get('/export/measures.xlsx', authRequired,
  requireAnyPermission('export_reports', 'view_accreditation_full_tree', 'view_measure_status_readonly'),
  hospitalScope, async (req, res) => {
  try {
    const year = req.query.year || todayJalali().jy;
    const allRows = query(`
      SELECT s.id, s.code, s.title, s.responsible_role, s.measure_level, s.weight_multiplier,
             CASE WHEN s.patient_safety_flag = 1 THEN 'بله' ELSE 'خیر' END as safety,
             COALESCE(ms.status, 'not_reviewed') as status,
             ms.internal_status, ms.external_status, ms.na_reason, ms.notes
      FROM accreditation_sections s
      LEFT JOIN measure_status ms ON s.id = ms.measure_id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = CAST(? AS TEXT)
      WHERE s.level_type = 'measure'
      ORDER BY s.code
    `, [req.hospitalId, year]).rows;
    // دامنه‌ی سمت: همان قاعده‌ی درخت اعتباربخشی (tree.routes.js) — سمت محدود فقط سنجه‌های خودش را می‌گیرد
    const { scopeFor, measureAllowed, loadOverrides } = require('../modules/common');
    const xScope = scopeFor(req.user.role_code, req.user.permissions);
    const xOv = loadOverrides(req.user.id);
    const rows = allRows.filter(r => measureAllowed(xScope, r, xOv));
    rows.forEach(r => { delete r.id; });
    res.setHeader('X-Export-Row-Count', String(rows.length));

    // ترجمه وضعیت
    const STATUS_FA = {
      'full_compliant': 'تطابق کامل', 'partial': 'تطابق جزئی',
      'non_compliant': 'عدم تطابق', 'not_reviewed': 'بررسی نشده',
      'not_applicable': 'نامرتبط'
    };
    const roleMap = buildRoleMap(req.hospitalId);
    const cleanText = v => typeof v === 'string' ? v.replace(/\uf0a7|\uf0b7/g, '  ') : v;
    rows.forEach(r => {
      r.status = STATUS_FA[r.status] || r.status;
      r.internal_status = STATUS_FA[r.internal_status] || r.internal_status || '';
      r.external_status = STATUS_FA[r.external_status] || r.external_status || '';
      r.responsible_role = roleLabel(r.responsible_role, roleMap);
      r.title = cleanText(r.title);
      r.notes = cleanText(r.notes);
      r.na_reason = cleanText(r.na_reason);
    });

    const buffer = await buildXlsx({
      sheetName: 'سنجه‌ها',
      title: `وضعیت سنجه‌های اعتباربخشی — سال ${year}`,
      columns: [
        { header: 'کد', key: 'code', width: 16 },
        { header: 'عنوان', key: 'title', width: 50 },
        { header: 'مسئول', key: 'responsible_role', width: 22 },
        { header: 'سطح', key: 'measure_level', width: 14 },
        { header: 'ایمنی بیمار', key: 'safety', width: 14 },
        { header: 'وضعیت', key: 'status', width: 18 },
        { header: 'ارزیابی داخلی', key: 'internal_status', width: 16 },
        { header: 'ارزیابی خارجی', key: 'external_status', width: 16 },
        { header: 'دلیل نامرتبط', key: 'na_reason', width: 30 },
        { header: 'یادداشت', key: 'notes', width: 30 },
      ],
      rows,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="measures-${year}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/measures.xlsx]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// --- شاخص‌ها ---
router.get('/export/indicators.xlsx', authRequired, requireAnyPermission('view_indicators', 'manage_indicators'), hospitalScope, async (req, res) => {
  try {
    const rows = query(`
      SELECT k.code, k.title, k.unit, k.target_value, k.bsc_perspective,
             CASE WHEN k.is_active = 1 THEN 'فعال' ELSE 'غیرفعال' END as active_fa,
             CASE WHEN k.safety_related = 1 THEN 'بله' ELSE 'خیر' END as safety_fa,
             k.category, k.linked_axis_code
      FROM hospital_kpis k
      WHERE k.hospital_id = ? AND k.is_active = 1
      ORDER BY k.code
    `, [req.hospitalId]).rows;

    const buffer = await buildXlsx({
      sheetName: 'شاخص‌ها',
      title: 'فهرست شاخص‌های بیمارستان',
      columns: [
        { header: 'کد', key: 'code', width: 14 },
        { header: 'عنوان', key: 'title', width: 45 },
        { header: 'واحد', key: 'unit', width: 14 },
        { header: 'هدف', key: 'target_value', width: 12 },
        { header: 'وجه BSC', key: 'bsc_perspective', width: 18 },
        { header: 'وضعیت', key: 'active_fa', width: 12 },
        { header: 'ایمنی', key: 'safety_fa', width: 10 },
        { header: 'دسته‌بندی', key: 'category', width: 18 },
        { header: 'محور اعتباربخشی', key: 'linked_axis_code', width: 20 },
      ],
      rows,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="indicators.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/indicators.xlsx]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// --- کاربران ---
router.get('/export/users.xlsx', authRequired, requirePermission('manage_users'), hospitalScope, async (req, res) => {
  try {
    const rows = query(`
      SELECT u.full_name, u.username, u.email, u.phone, u.department,
             r.title_fa as role_title,
             CASE WHEN u.is_active = 1 THEN 'فعال' ELSE 'غیرفعال' END as active_fa,
             u.last_login_at
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.hospital_id = ?
      ORDER BY r.title_fa, u.full_name
    `, [req.hospitalId]).rows;

    const buffer = await buildXlsx({
      sheetName: 'کاربران',
      title: 'فهرست کاربران بیمارستان',
      columns: [
        { header: 'نام و نام خانوادگی', key: 'full_name', width: 30 },
        { header: 'نام کاربری', key: 'username', width: 20 },
        { header: 'ایمیل', key: 'email', width: 30 },
        { header: 'تلفن', key: 'phone', width: 16 },
        { header: 'واحد', key: 'department', width: 20 },
        { header: 'نقش', key: 'role_title', width: 22 },
        { header: 'وضعیت', key: 'active_fa', width: 12 },
        { header: 'آخرین ورود', key: 'last_login_at', width: 22 },
      ],
      rows,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="users.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/users.xlsx]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// --- BSC: مقادیر ماهانه + شاخص‌ها ---
// گارد: همان اتحادِ موجزِ خط ۸۲ (view/manage_bsc) — مصرف‌کننده‌ی اصلی، دکمه‌ی خروجی
// در bsc-view.js است که خودش پشت همین مجوزهاست.
router.get('/export/bsc.xlsx', authRequired,
  requireAnyPermission('view_bsc', 'manage_bsc'), hospitalScope, async (req, res) => {
  try {
    const year = parseInt(req.query.year) || todayJalali().jy;
    const rows = query(`
      SELECT k.code, k.title, k.bsc_perspective, k.unit, k.target_value,
             v.jalali_month, v.value, v.note
      FROM hospital_kpis k
      LEFT JOIN bsc_monthly_values v ON v.kpi_id = k.id AND v.jalali_year = ? AND v.hospital_id = ?
      WHERE k.hospital_id = ?
      ORDER BY k.bsc_perspective, k.code, v.jalali_month
    `, [year, req.hospitalId, req.hospitalId]).rows;

    const buffer = await buildXlsx({
      sheetName: 'BSC',
      title: `کارت امتیازی متوازن — سال ${year}`,
      columns: [
        { header: 'کد', key: 'code', width: 14 },
        { header: 'شاخص', key: 'title', width: 45 },
        { header: 'وجه', key: 'bsc_perspective', width: 18 },
        { header: 'واحد', key: 'unit', width: 12 },
        { header: 'هدف', key: 'target_value', width: 12 },
        { header: 'ماه', key: 'jalali_month', width: 10 },
        { header: 'مقدار', key: 'value', width: 12 },
        { header: 'یادداشت', key: 'note', width: 30 },
      ],
      rows,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="bsc-${year}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/bsc.xlsx]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// --- چک‌لیست خاص: اقلام + ارسال‌ها ---
// گارد: دقیقاً همان اتحادِ خروجی CSV چک‌لیست (src/modules/quality/checklists-submissions.routes.js:105)
// تا xlsx و csv یک رفتار داشته باشند.
router.get('/export/checklists/:id.xlsx', authRequired,
  requireAnyPermission('submit_checklists', 'manage_checklists'), hospitalScope, async (req, res) => {
  try {
    const cl = query('SELECT id, title FROM checklists WHERE id = ? AND hospital_id = ?', [req.params.id, req.hospitalId]).rows[0];
    if (!cl) return res.status(404).json({ error: 'چک‌لیست یافت نشد' });
    const items = query(`
      SELECT d.title as domain, i.question_text, i.answer_type, i.weight, i.sort_order
      FROM checklist_items i
      LEFT JOIN checklist_domains d ON i.domain_id = d.id
      WHERE i.checklist_id = ? AND i.hospital_id = ?
      ORDER BY i.sort_order
    `, [req.params.id, req.hospitalId]).rows;

    const buffer = await buildXlsx({
      sheetName: 'چک‌لیست',
      title: `چک‌لیست: ${cl.title}`,
      columns: [
        { header: 'دامنه', key: 'domain', width: 25 },
        { header: 'سوال', key: 'question_text', width: 60 },
        { header: 'نوع پاسخ', key: 'answer_type', width: 16 },
        { header: 'وزن', key: 'weight', width: 10 },
        { header: 'ترتیب', key: 'sort_order', width: 10 },
      ],
      rows: items,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="checklist-${req.params.id}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/checklist.xlsx]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});


// ==================== تاریخچه وضعیت سنجه ====================

function ensureMeasureInRoleScope(req, measureId) {
  const { scopeFor, measureAllowed, loadOverrides } = require('../modules/common');
  const m = query("SELECT id, code FROM accreditation_sections WHERE id = ? AND level_type = 'measure'", [measureId]).rows[0];
  if (!m) return { code: 404, error: 'سنجه یافت نشد' };
  const scope = scopeFor(req.user.role_code, req.user.permissions);
  if (!measureAllowed(scope, m, loadOverrides(req.user.id))) {
    return { code: 403, error: 'این سنجه خارج از دامنه دسترسی سمت شماست' };
  }
  return null;
}

// --- GET /api/measures/:id/history — لیست تغییرات وضعیت یک سنجه ---
router.get('/measures/:id/history', authRequired,
  requireAnyPermission('view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly'),
  hospitalScope, (req, res) => {
  try {
    const bad = ensureMeasureInRoleScope(req, req.params.id);
    if (bad) return res.status(bad.code).json({ error: bad.error });
    const rows = query(`
      SELECT msh.id, msh.old_status, msh.new_status, msh.changed_at, msh.note,
             u.full_name as changed_by_name
      FROM measure_status_history msh
      LEFT JOIN users u ON msh.changed_by = u.id
      WHERE msh.measure_id = ? AND msh.hospital_id = ?
      ORDER BY msh.changed_at DESC
    `, [req.params.id, req.hospitalId]).rows;

    const STATUS_FA = {
      'full_compliant': 'تطابق کامل', 'partial': 'تطابق جزئی',
      'non_compliant': 'عدم تطابق', 'not_reviewed': 'بررسی نشده',
      'not_applicable': 'نامرتبط'
    };
    rows.forEach(r => {
      r.old_status_fa = STATUS_FA[r.old_status] || r.old_status || '—';
      r.new_status_fa = STATUS_FA[r.new_status] || r.new_status;
    });

    res.json({ history: rows });
  } catch (err) {
    console.error('[MeasureHistory]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// --- GET /api/measures/:id/trend — داده‌ی روند ماه‌به‌ماه ---
router.get('/measures/:id/trend', authRequired,
  requireAnyPermission('view_accreditation_full_tree', 'edit_measure_status', 'view_measure_status_readonly'),
  hospitalScope, (req, res) => {
  try {
    const bad = ensureMeasureInRoleScope(req, req.params.id);
    if (bad) return res.status(bad.code).json({ error: bad.error });
    const rows = query(`
      SELECT msh.new_status as status, msh.changed_at,
             strftime('%Y-%m', msh.changed_at) as month
      FROM measure_status_history msh
      WHERE msh.measure_id = ? AND msh.hospital_id = ?
      ORDER BY msh.changed_at ASC
    `, [req.params.id, req.hospitalId]).rows;

    const SCORE = { 'full_compliant': 3, 'partial': 2, 'non_compliant': 1, 'not_reviewed': 0, 'not_applicable': null };
    const trend = rows.map(r => ({
      month: r.month,
      date: r.changed_at,
      status: r.status,
      score: SCORE[r.status] !== undefined ? SCORE[r.status] : 0,
    }));

    res.json({ trend });
  } catch (err) {
    console.error('[MeasureTrend]', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// ==================== بسته جامع اکسل روز ممیزی اعتباربخشی نسل ششم (Phase 9) ====================
// ۷ شیت رسمی RTL آماده تحویل به تیم ارزیاب دانشگاه/وزارت بهداشت
router.get('/export/audit-day-package.xlsx', authRequired,
  requireAnyPermission('export_reports', 'view_accreditation_full_tree', 'view_measure_status_readonly', 'view_all_dashboards'),
  hospitalScope, async (req, res) => {
  try {
    const year = String(req.query.year || todayJalali().jy);
    const mode = ['self', 'internal', 'external'].includes(String(req.query.mode || 'self'))
      ? String(req.query.mode)
      : 'self';
    const reqScope = ['general', 'psychiatric'].includes(String(req.query.scope || ''))
      ? String(req.query.scope)
      : undefined;

    const hospital = query('SELECT id, name FROM hospitals WHERE id = ?', [req.hospitalId]).rows[0] || {};
    const profile = query('SELECT hospital_type, beds_count, province, city, ceo_name, quality_manager_name FROM hospital_profiles WHERE hospital_id = ?', [req.hospitalId]).rows[0] || {};
    const roleMap = buildRoleMap(req.hospitalId);
    const readiness = gen6Scoring.computeGen6Readiness(req.hospitalId, year, { score_mode: mode, scope: reqScope });
    const safetyRep = safetySignals.computeSafetySignalsReport(req.hospitalId, year);
    const sopRep = safetySignals.getSopReviewHealth(req.hospitalId);
    const gapRep = gapAnalysis.analyzeGaps(req.hospitalId, year, { score_mode: mode, scope: reqScope });
    const kcRep = kpiCommitteeBridge.getKpiCommitteeAccreditationReport(req.hospitalId, year);

    const hospName = hospital.name || 'بیمارستان نمونه';
    const STATUS_FA = {
      full_compliant: 'انطباق کامل',
      partial: 'انطباق نسبی',
      non_compliant: 'عدم انطباق',
      not_reviewed: 'بررسی‌نشده',
      not_applicable: 'غیرقابل ارزیابی',
    };
    const MODE_FA = { self: 'خودارزیابی', internal: 'ارزیابی داخلی دانشگاه', external: 'ارزیابی بیرونی وزارت' };
    const HEALTH_FA = { strong: 'شاهد زنده + فایل', file_only: 'فایل شاهد', operational_only: 'فقط رکورد عملیاتی', blind_spot: 'نقطه کور (فاقد شاهد)' };
    const CADENCE_FA = { compliant: 'منظم', overdue: 'دارای تأخیر', never_held: 'بدون صورت‌جلسه' };

    // شیت ۱: خلاصه اجرایی و درجه‌بندی
    const summaryRows = [
      { metric: 'نام مرکز درمانی', value: hospName, note: `${profile.province || ''} ${profile.city || ''}`.trim() },
      { metric: 'سال ارزشیابی / لایه محاسبه', value: `${year} — ${MODE_FA[mode]}`, note: readiness.hospital_scope === 'psychiatric' ? 'بیمارستان روان‌پزشکی (۳۹۵ سنجه)' : 'بیمارستان عمومی (۳۷۸ سنجه)' },
      { metric: 'درجه رسمی پیش‌بینی‌شده (با شروط حاکمیتی)', value: readiness.predicted_rank?.title_fa || '—', note: readiness.raw_rank?.code !== readiness.predicted_rank?.code ? `رتبه عددی خام: ${readiness.raw_rank?.title_fa}` : 'مطابق با نمره عددی', _bold: true, _highlight: 'FFE0F2FE' },
      { metric: 'امتیاز وزنی کل (نسل ششم)', value: `${readiness.scoring.weighted_pct}٪`, note: `${readiness.scoring.earned_weight} از ${readiness.scoring.total_weight} امتیاز وزنی` },
      { metric: 'انطباق سنجه‌های ایمنی بیمار (★)', value: `${readiness.patient_safety.weighted_pct}٪`, note: `${readiness.patient_safety.full_compliant} کامل از ${readiness.patient_safety.total} سنجه ایمنی قابل ارزیابی` },
      { metric: 'کمترین نمره در بین ۱۸ محور (کف محور)', value: `${readiness.scoring.min_axis_pct}٪`, note: readiness.blocking_axes?.length ? `${readiness.blocking_axes.length} محور زیر حدنصاب درجه بعدی` : 'همه محورها بالاتر از کف' },
      { metric: '۵ مزیت منحصر‌به‌فرد تأییدشده', value: `${readiness.governance?.advantages_approved || 0} از ۵`, note: (readiness.governance?.advantages_approved || 0) >= 5 ? 'شرط درجات عالی/برتر محقق است' : `نیاز به ${readiness.governance?.advantages_gap || 0} مزیت تأییدشده دیگر` },
      { metric: 'سوابق نظارتی مؤثر فعال', value: `${readiness.governance?.active_regulatory_count || 0} مورد`, note: (readiness.governance?.active_regulatory_count || 0) === 0 ? 'وضعیت نظارتی پاک' : `موجب تنزل ${readiness.penalty_applied || 1} پله` },
      { metric: 'پوشش سیگنال زنده ۱۲۱ سنجه ایمنی', value: `${safetyRep.summary.live_coverage_pct}٪`, note: `${safetyRep.summary.with_live_signals} سنجه متصل به رکورد زنده · ${safetyRep.summary.blind_spots} نقطه کور` },
      { metric: 'وضعیت خط‌مشی‌ها و SOPها', value: `${sopRep.summary.expired_count} منقضی / ${sopRep.summary.due_30d_count} سررسید ۳۰ روز`, note: `کل اسناد فعال: ${sopRep.summary.total_active} · بدون تاریخ: ${sopRep.summary.unscheduled_count}` },
      { metric: 'وضعیت شاخص‌های عملکردی (KPI)', value: `${kcRep.kpi_summary.compliance_pct}٪ در محدوده هدف`, note: `${kcRep.kpi_summary.off_target_total} شاخص خارج از هدف از ${kcRep.kpi_summary.total_active} شاخص فعال` },
      { metric: 'وضعیت ۲۴ کمیته بیمارستانی', value: `${kcRep.committee_summary.compliant} منظم / ${kcRep.committee_summary.overdue + kcRep.committee_summary.never_held} هشدار`, note: `مصوبات معوق: ${kcRep.committee_summary.overdue_resolutions}` },
      { metric: 'موانع ارتقاء به درجه بعدی', value: readiness.next_rank ? readiness.next_rank.title_fa : 'بالاترین درجه کسب شده', note: (readiness.blockers || []).join(' | ') || 'مانعی ثبت نشده' },
    ];

    // شیت ۲: کارنامه ۱۸ محور
    const axesRows = (readiness.axes || []).map((a) => ({
      code: a.code,
      title: a.title,
      total: a.total,
      full: a.full_compliant,
      partial: a.partial,
      non: a.non_compliant,
      na: a.not_applicable,
      safety_gaps: a.safety_gaps,
      weighted_pct: `${a.weighted_pct}٪`,
      status: a.weighted_pct >= 80 ? 'عالی (۸۰٪+)' : (a.weighted_pct >= 70 ? 'برتر (۷۰٪+)' : 'نیازمند ارتقای فوری'),
      _highlight: a.weighted_pct < 70 ? 'FFFEE2E2' : (a.weighted_pct < 80 ? 'FFFEF3C7' : null),
    }));

    // شیت ۳: سنجه‌های ایمنی بیمار (۱۲۱)
    const safetyRows = (safetyRep.measures || []).map((m) => ({
      code: m.code,
      statement: cleanBullet(m.statement),
      status: STATUS_FA[m.status] || m.status,
      weight: m.weight,
      responsible_role: roleLabel(m.responsible_role, roleMap),
      evidence_count: m.evidence_count,
      live_records: m.live_total_records,
      open_capa: m.open_capa_count,
      health: HEALTH_FA[m.health] || m.health,
      modules: (m.signals || []).map((s) => `${s.label} (${s.count})`).join('، '),
      _highlight: m.status === 'non_compliant' ? 'FFFEE2E2' : (m.health === 'blind_spot' ? 'FFFEF3C7' : null),
    }));

    // شیت ۴: شکاف‌ها و اقدامات اصلاحی (CAPA)
    const openCapas = query(`
      SELECT a.measure_id, m.code AS measure_code, a.title, a.priority, a.status, a.progress_percent,
             a.due_date, u.full_name AS responsible_name
      FROM measure_corrective_actions a
      JOIN accreditation_sections m ON m.id = a.measure_id
      LEFT JOIN users u ON u.id = a.responsible_user_id
      WHERE a.hospital_id = ? AND CAST(a.year AS TEXT) = ? AND a.status NOT IN ('بسته‌شده','closed')
      ORDER BY a.due_date ASC
    `, [req.hospitalId, year]).rows;
    const capaByMeasure = {};
    openCapas.forEach((c) => {
      if (!capaByMeasure[c.measure_id]) capaByMeasure[c.measure_id] = c;
    });

    const gapRows = (gapRep.gaps || []).map((g) => {
      const ca = capaByMeasure[g.measure_id];
      return {
        code: g.measure_code,
        axis: `${g.axis_code} — ${g.axis_title}`,
        title: cleanBullet(g.measure_title),
        status: STATUS_FA[g.current_status] || g.current_status,
        safety: g.is_patient_safety ? '★ ایمنی بیمار' : 'عادی',
        impact: `+${g.impact_pct}٪`,
        role: roleLabel(g.responsible_role, roleMap),
        capa_status: ca ? `${ca.status} (${ca.progress_percent || 0}٪)` : 'فاقد CAPA باز',
        capa_owner: ca ? (ca.responsible_name || '—') : '—',
        capa_due: ca ? toJalaliStr(ca.due_date) : `پیشنهاد: ${g.recommended_due_days} روز`,
        suggestion: (g.suggested_actions || []).slice(0, 2).join(' | '),
      };
    });

    // شیت ۵: ۵ مزیت منحصر‌به‌فرد و سوابق نظارتی
    const govRows = [
      ...(readiness.governance?.advantages || []).map((a) => ({
        kind: 'مزیت منحصر‌به‌فرد',
        title: a.title,
        category: gen6Scoring.ADVANTAGE_CATEGORIES[a.category] || a.category,
        status: a.status === 'approved' ? 'تأییدشده' : (a.status === 'submitted' ? 'در انتظار بررسی' : a.status),
        metric_or_penalty: a.impact_metric || '—',
        evidence_or_note: a.evidence_ref || a.description || '—',
      })),
      ...(readiness.governance?.regulatory || []).map((r) => ({
        kind: 'سابقه نظارتی',
        title: r.title,
        category: r.authority || 'معاونت درمان',
        status: r.status === 'active' ? 'فعال (مؤثر)' : 'رفع‌شده',
        metric_or_penalty: `تنزل ${r.rank_penalty || 0} پله`,
        evidence_or_note: r.resolution_note || toJalaliStr(r.issue_date),
      })),
    ];

    // شیت ۶: شاخص‌های خارج از هدف و وضعیت ۲۴ کمیته
    const kcRows = [
      ...(kcRep.off_target_kpis || []).map((k) => ({
        kind: k.safety_related ? 'شاخص ایمنی (خارج از هدف)' : 'شاخص عملکردی (خارج از هدف)',
        axis: k.axis_code,
        title: k.title,
        status: k.status === 'critical' ? 'انحراف بحرانی' : 'نیازمند پایش',
        current_val: `${k.latest_value} ${k.unit}`,
        target_val: `${k.target_value} (${k.desirability})`,
        detail: k.latest_period ? `آخرین ثبت: ${k.latest_period}` : '—',
      })),
      ...(kcRep.committees || []).map((c) => ({
        kind: 'کمیته بیمارستانی',
        axis: (c.linked_axes || []).join('، '),
        title: c.name,
        status: CADENCE_FA[c.cadence_status] || c.cadence_status,
        current_val: `${c.minutes_count} صورت‌جلسه`,
        target_val: c.meeting_frequency,
        detail: c.overdue_decisions > 0 ? `${c.overdue_decisions} مصوبه معوق` : (c.last_meeting_date ? `آخرین جلسه: ${toJalaliStr(c.last_meeting_date)}` : 'جلسه‌ای ثبت نشده'),
      })),
    ];

    // شیت ۷: پایش بازنگری خط‌مشی‌ها و SOPها
    const sopRows = [...(sopRep.expired || []), ...(sopRep.due_30d || []), ...(sopRep.due_60d || [])].map((d) => ({
      doc_code: d.doc_code || '—',
      title: d.title,
      doc_type: d.doc_type === 'policy' ? 'خط‌مشی' : (d.doc_type === 'procedure' ? 'روش اجرایی (SOP)' : 'دستورالعمل'),
      version: `${d.version_no || 1}.${d.revision_no || 0}`,
      review_date: toJalaliStr(d.review_date),
      state: d.review_state === 'expired' ? `منقضی (${Math.abs(d.days_remaining || 0)} روز گذشته)` : `سررسید تا ${d.days_remaining || 0} روز`,
      _highlight: d.review_state === 'expired' ? 'FFFEE2E2' : (d.review_state === 'due_30d' ? 'FFFEF3C7' : null),
    }));

    const buffer = await buildMultiSheetXlsx([
      {
        sheetName: '۱-خلاصه اجرایی',
        title: `بسته رسمی روز ممیزی اعتباربخشی نسل ششم — ${hospName} (سال ${year})`,
        headerColor: 'FF0F3B66',
        columns: [
          { header: 'شاخص حاکمیتی / اجرایی', key: 'metric', width: 34 },
          { header: 'مقدار / وضعیت فعلی', key: 'value', width: 28 },
          { header: 'توضیحات و مستندات', key: 'note', width: 52 },
        ],
        rows: summaryRows,
      },
      {
        sheetName: '۲-کارنامه ۱۸ محور',
        title: `عملکرد وزنی ۱۸ محور اعتباربخشی — سال ${year}`,
        headerColor: 'FF0D9488',
        columns: [
          { header: 'کد محور', key: 'code', width: 12 },
          { header: 'عنوان محور', key: 'title', width: 38 },
          { header: 'قابل ارزیابی', key: 'total', width: 13 },
          { header: 'کامل', key: 'full', width: 10 },
          { header: 'نسبی', key: 'partial', width: 10 },
          { header: 'عدم انطباق', key: 'non', width: 12 },
          { header: 'NA', key: 'na', width: 10 },
          { header: 'شکاف ایمنی', key: 'safety_gaps', width: 12 },
          { header: 'نمره وزنی', key: 'weighted_pct', width: 14 },
          { header: 'وضعیت', key: 'status', width: 20 },
        ],
        rows: axesRows,
      },
      {
        sheetName: '۳-ایمنی بیمار (۱۲۱)',
        title: `پایش ۱۲۱ سنجه ایمنی بیمار (★) و شواهد زنده عملیاتی — سال ${year}`,
        headerColor: 'FFB91C1C',
        columns: [
          { header: 'کد سنجه', key: 'code', width: 14 },
          { header: 'شرح سنجه ایمنی بیمار', key: 'statement', width: 48 },
          { header: 'وضعیت', key: 'status', width: 15 },
          { header: 'وزن', key: 'weight', width: 8 },
          { header: 'نقش مسئول', key: 'responsible_role', width: 22 },
          { header: 'فایل شاهد', key: 'evidence_count', width: 11 },
          { header: 'رکورد زنده', key: 'live_records', width: 12 },
          { header: 'CAPA باز', key: 'open_capa', width: 10 },
          { header: 'سلامت مستندات', key: 'health', width: 20 },
          { header: 'ماژول‌های متصل', key: 'modules', width: 36 },
        ],
        rows: safetyRows,
      },
      {
        sheetName: '۴-شکاف‌ها و CAPA',
        title: `فهرست شکاف‌های باز و اقدامات اصلاحی (CAPA) — سال ${year}`,
        headerColor: 'FFD97706',
        columns: [
          { header: 'کد', key: 'code', width: 13 },
          { header: 'محور', key: 'axis', width: 26 },
          { header: 'شرح سنجه', key: 'title', width: 42 },
          { header: 'وضعیت', key: 'status', width: 14 },
          { header: 'اهمیت', key: 'safety', width: 14 },
          { header: 'اثر نمره', key: 'impact', width: 11 },
          { header: 'مسئول', key: 'role', width: 20 },
          { header: 'وضعیت CAPA', key: 'capa_status', width: 18 },
          { header: 'مجری CAPA', key: 'capa_owner', width: 20 },
          { header: 'مهلت', key: 'capa_due', width: 16 },
          { header: 'اقدام پیشنهادی', key: 'suggestion', width: 40 },
        ],
        rows: gapRows,
      },
      {
        sheetName: '۵-مزیت و سوابق نظارتی',
        title: `پرونده ۵ مزیت منحصر‌به‌فرد و سوابق نظارتی مؤثر — سال ${year}`,
        headerColor: 'FF4F46E5',
        columns: [
          { header: 'نوع رکورد', key: 'kind', width: 18 },
          { header: 'عنوان', key: 'title', width: 42 },
          { header: 'حوزه / مرجع', key: 'category', width: 24 },
          { header: 'وضعیت', key: 'status', width: 16 },
          { header: 'دستاورد / تنزل', key: 'metric_or_penalty', width: 28 },
          { header: 'مستند / شرح', key: 'evidence_or_note', width: 38 },
        ],
        rows: govRows,
      },
      {
        sheetName: '۶-شاخص‌ها و کمیته‌ها',
        title: `شاخص‌های خارج از هدف (KPI) و وضعیت ۲۴ کمیته بیمارستانی — سال ${year}`,
        headerColor: 'FF0369A1',
        columns: [
          { header: 'نوع', key: 'kind', width: 24 },
          { header: 'محور', key: 'axis', width: 14 },
          { header: 'عنوان شاخص / کمیته', key: 'title', width: 38 },
          { header: 'وضعیت', key: 'status', width: 16 },
          { header: 'مقدار / تعداد', key: 'current_val', width: 18 },
          { header: 'حد هدف / تواتر', key: 'target_val', width: 18 },
          { header: 'جزئیات', key: 'detail', width: 26 },
        ],
        rows: kcRows,
      },
      {
        sheetName: '۷-بازنگری SOPها',
        title: 'خط‌مشی‌ها و روش‌های اجرایی منقضی یا نزدیک به سررسید بازنگری (۶۰ روز آینده)',
        headerColor: 'FF475569',
        columns: [
          { header: 'کد سند', key: 'doc_code', width: 16 },
          { header: 'عنوان سند کنترل‌شده', key: 'title', width: 46 },
          { header: 'نوع', key: 'doc_type', width: 16 },
          { header: 'نسخه', key: 'version', width: 10 },
          { header: 'تاریخ بازنگری', key: 'review_date', width: 16 },
          { header: 'وضعیت اعتبار', key: 'state', width: 24 },
        ],
        rows: sopRows,
      },
    ], { title: `بسته روز ممیزی اعتباربخشی نسل ششم — ${hospName}` });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="audit-day-package-gen6-${year}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('[Export/audit-day-package.xlsx]', err);
    res.status(500).json({ error: 'خطا در تولید بسته اکسل روز ممیزی' });
  }
});

module.exports = router;
