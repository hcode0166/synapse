// src/services/gap-analysis.js
// تحلیل شکاف همگام با موتور وزنی نسل ششم (۳۹۵ سنجه · ۱۸ محور · ۱۲۱ سنجه ایمنی) + تبدیل خودکار به CAPA (فاز ۶)
'use strict';

const { query, db } = require('../config/database-sqlite');
const { uuid } = require('../utils/db');
const gen6Scoring = require('./gen6-scoring');
const scoringWeights = require('../../database/seed-scoring-weights');
const { canonicalRole } = require('../config/role-registry');

function normalizeDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]);
}

function deriveAxis(code) {
  const parts = String(code || '').split('-');
  if (parts.length >= 2) return `${parts[0]}-${parts[1]}`;
  return String(code || '');
}

function deriveStandard(code) {
  const parts = String(code || '').split('-');
  if (parts.length >= 3) return parts.slice(0, 3).join('-');
  return deriveAxis(code);
}

function isPatientSafetyRow(measure) {
  if (!measure) return false;
  const v = measure.patient_safety_flag !== undefined ? measure.patient_safety_flag : measure.is_patient_safety;
  return v === 1 || v === '1' || v === true;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function isoDateOffset(days) {
  const d = new Date(Date.now() + (Number(days) || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

// نگاشت کامل اقدامات پیشنهادی برای هر ۱۸ محور اعتباربخشی نسل ششم (بدون بقایای نسل پنجم)
const AXIS_SUGGESTED_ACTIONS = {
  'الف-1': ['بازنگری خط‌مشی‌ها و برنامه عملیاتی کیفیت', 'بررسی اثربخشی کمیته‌ها و کارت امتیازی متوازن (BSC)'],
  'الف-2': ['به‌روزرسانی برنامه EOP و ارزیابی مخاطرات (HVA)', 'اجرای مانور دوره‌ای و پایش ایمنی تأسیسات حیاتی'],
  'الف-3': ['تکمیل پرونده احراز صلاحیت و ارزیابی عملکرد کارکنان', 'پایش معاینات طب کار و کنترل عوامل زیان‌آور شغلی'],
  'الف-4': ['پایش نسبت پرستار به تخت و برنامه شیفت استاندارد', 'ارزیابی صلاحیت بالینی و مستندسازی راندهای پرستاری'],
  'الف-5': ['ممیزی کمی و کیفی پرونده‌های بالینی و کدگذاری ICD', 'پایش امنیت اطلاعات، بکاپ HIS و طرح تداوم سرویس'],
  'الف-6': ['پایش روزانه کلرسنجی آب و مدیریت تفکیک پسماند عفونی', 'تکمیل چک‌لیست بهداشت آشپزخانه، رختشوی‌خانه و محیط'],
  'الف-7': ['به‌روزرسانی شناسنامه تجهیزات و اجرای برنامه PM', 'کنترل اعتبار گواهی‌های کالیبراسیون و ایمنی الکتریکی'],
  'ب-1': ['ممیزی پروتکل‌های مراقبت عمومی، سقوط (Morse) و زخم فشاری (Braden)', 'کنترل شناسایی دوگانه بیمار، تحویل SBAR و آموزش ترخیص'],
  'ب-2': ['پایش شاخص‌های تریاژ، تعیین تکلیف زیر ۶/۱۲ ساعت و ترالی احیا', 'ممیزی کد احیا (CPR) و انتقال ایمن بیماران بدحال'],
  'ب-3': ['تکمیل چک‌لیست جراحی ایمن (WHO) در سه مرحله پیش، حین و پس از عمل', 'پایش ایمنی بیهوشی، ریکاوری و مستندسازی رضایت آگاهانه'],
  'ب-4': ['پایش پروتکل زایمان ایمن، NICU و احیای نوزاد', 'اجرای ده اقدام بیمارستان دوستدار کودک و مشاوره شیردهی'],
  'ب-5': ['ممیزی ۵ موقعیت بهداشت دست و ترصد عفونت‌های بیمارستانی (HAI)', 'پایش تست‌های بیولوژیک CSSD و مصرف منطقی آنتی‌بیوتیک'],
  'ب-6': ['کنترل داروهای پرخطر، LASA، تلفیق دارویی و زنجیره سرد', 'ثبت و تحلیل عوارض دارویی (ADR) و بازنگری فارماکوپه'],
  'ب-7': ['کنترل کیفی دستگاه‌های تصویربرداری و دوزیمتری حفاظت پرتو', 'پایش گزارش‌دهی به‌موقع نتایج بحرانی و رضایت تزریق ماده حاجب'],
  'ب-8': ['پایش کنترل کیفی داخلی/خارجی آزمایشگاه و زمان پاسخ‌دهی (TAT)', 'کنترل زنجیره سرد بانک خون، کراس‌مچ و گزارش‌دهی هموویژیلانس'],
  'ب-9': ['بهبود نوبت‌دهی، کاهش زمان انتظار و ایمنی بیماران سرپایی', 'ممیزی مستندسازی پرونده درمانگاه و ترالی احیای سرپایی'],
  'ج-1': ['بهبود تسهیلات رفاهی، تابلوهای راهنما و دسترسی‌پذیری معلولین', 'پایش تغذیه، مددکاری اجتماعی و زیرساخت آسایش مراجعین'],
  'ج-2': ['پایش رعایت منشور حقوق گیرنده خدمت و حفظ حریم خصوصی', 'تسریع در رسیدگی به شکایات و اقدام اصلاحی بر مبنای رضایت‌سنجی'],
};

function suggestActions(measure, status) {
  const actions = [];
  if (status === 'not_reviewed') {
    actions.push('انجام ارزیابی اولیه و تکمیل گام‌های اجرایی سنجه');
  } else if (status === 'non_compliant' || status === 'partial') {
    actions.push('تحلیل ریشه‌ای عدم انطباق (RCA) و تدوین برنامه اقدام اصلاحی (CAPA)');
  }

  const axisKey = normalizeDigits(deriveAxis(measure.code));
  const axisActions = AXIS_SUGGESTED_ACTIONS[axisKey] || ['بررسی گام‌های کتاب ویرایش ششم و تکمیل مستندات اجرایی'];
  actions.push(...axisActions);

  if (isPatientSafetyRow(measure)) {
    actions.push('اولویت بحرانی ایمنی بیمار (★): بارگذاری مدرک شاهد الکترونیکی و راستی‌آزمایی فوری');
  }
  return actions;
}

/**
 * تحلیل شکاف کامل همگام با موتور وزنی نسل ششم (gen6-scoring)
 */
function analyzeGaps(hospitalId, year, opts = {}) {
  const yr = String(year);
  const scoreMode = ['self', 'internal', 'external'].includes(opts.score_mode) ? opts.score_mode : 'self';
  const scope = (opts.scope === 'general' || opts.scope === 'psychiatric') ? opts.scope : undefined;
  const readiness = gen6Scoring.computeGen6Readiness(hospitalId, yr, { score_mode: scoreMode, scope });

  const axisTitleMap = {};
  (readiness.axes || []).forEach((a) => { axisTitleMap[a.code] = a.title; });
  const blockingSet = new Set((readiness.blocking_axes || []).map((a) => a.code));
  const levelWeights = readiness.level_weights || scoringWeights.read();
  const totalWeight = readiness.scoring.total_weight || 1;

  const measures = query(`
    SELECT
      m.id, m.code, m.title, m.statement,
      m.patient_safety_flag, m.weight_multiplier, m.measure_level, m.responsible_role,
      COALESCE(ms.status, 'not_reviewed') AS status,
      ms.internal_status, ms.external_status, ms.na_reason,
      COALESCE(ev.cnt, 0) AS evidence_count,
      COALESCE(ca.open_cnt, 0) AS open_capa_count
    FROM accreditation_sections m
    LEFT JOIN measure_status ms
      ON m.id = ms.measure_id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = ?
    LEFT JOIN (
      SELECT entity_id, COUNT(*) AS cnt
      FROM evidence_files
      WHERE hospital_id = ? AND entity_type = 'measure'
      GROUP BY entity_id
    ) ev ON ev.entity_id = m.id
    LEFT JOIN (
      SELECT measure_id, COUNT(*) AS open_cnt
      FROM measure_corrective_actions
      WHERE hospital_id = ? AND CAST(year AS TEXT) = ? AND status NOT IN ('بسته‌شده','تأییدشده','closed')
      GROUP BY measure_id
    ) ca ON ca.measure_id = m.id
    WHERE m.level_type = 'measure'
    ORDER BY m.sort_order, m.code
  `, [hospitalId, yr, hospitalId, hospitalId, yr]).rows;

  const gaps = [];
  let gapsWithoutCapa = 0;

  for (const m of measures) {
    const st = scoreMode === 'internal'
      ? (m.status === 'not_applicable' ? 'not_applicable' : (m.internal_status || 'not_reviewed'))
      : (scoreMode === 'external'
        ? (m.status === 'not_applicable' ? 'not_applicable' : (m.external_status || 'not_reviewed'))
        : (m.status || 'not_reviewed'));

    if (st === 'not_applicable' || st === 'full_compliant') continue;

    const isPS = isPatientSafetyRow(m);
    const axis = deriveAxis(m.code);
    const std = deriveStandard(m.code);
    const inBlocking = blockingSet.has(axis);
    const baseW = Number(m.weight_multiplier) > 0 ? Number(m.weight_multiplier) : 1;
    const lvl = [1, 2, 3].includes(Number(m.measure_level)) ? Number(m.measure_level) : 1;
    const lvlW = Number(levelWeights[lvl]) > 0 ? Number(levelWeights[lvl]) : 1;
    const effW = baseW * lvlW;
    const factor = st === 'partial' ? 0.5 : 0;
    const impactPct = round1(((effW * (1 - factor)) / totalWeight) * 100);

    let gapType = 'partial_compliance';
    let severity = 'medium';
    let recPriority = 'متوسط';
    let dueDays = 45;

    if (st === 'non_compliant') {
      gapType = 'non_compliant';
      severity = isPS ? 'critical' : (inBlocking ? 'high' : 'normal');
      recPriority = isPS ? 'بحرانی' : (inBlocking ? 'بالا' : 'متوسط');
      dueDays = isPS ? 14 : (inBlocking ? 21 : 30);
    } else if (st === 'not_reviewed') {
      gapType = 'not_assessed';
      severity = isPS ? 'critical' : 'normal';
      recPriority = isPS ? 'بحرانی' : 'بالا';
      dueDays = isPS ? 14 : 30;
    } else if (st === 'partial') {
      gapType = 'partial_compliance';
      severity = isPS ? 'high' : (inBlocking ? 'high' : 'medium');
      recPriority = isPS ? 'بالا' : (inBlocking ? 'بالا' : 'متوسط');
      dueDays = isPS ? 21 : 30;
    }

    const openCapaCount = Number(m.open_capa_count || 0);
    if (openCapaCount === 0) gapsWithoutCapa++;

    gaps.push({
      measure_id: m.id,
      measure_code: m.code,
      measure_title: m.statement || m.title || m.code,
      chapter: axis,
      axis_code: axis,
      axis_title: axisTitleMap[axis] || axis,
      section: std,
      responsible_role: m.responsible_role || 'quality_control_manager',
      current_status: st,
      gap_type: gapType,
      severity,
      is_patient_safety: isPS,
      in_blocking_axis: inBlocking,
      weight_multiplier: baseW,
      measure_level: lvl,
      impact_pct: impactPct,
      evidence_count: Number(m.evidence_count || 0),
      open_capa_count: openCapaCount,
      has_open_capa: openCapaCount > 0,
      recommended_priority: recPriority,
      recommended_due_days: dueDays,
      suggested_actions: suggestActions(m, st),
    });
  }

  const sevOrder = { critical: 4, high: 3, normal: 2, medium: 1 };
  gaps.sort((a, b) =>
    (sevOrder[b.severity] || 0) - (sevOrder[a.severity] || 0) ||
    (b.is_patient_safety ? 1 : 0) - (a.is_patient_safety ? 1 : 0) ||
    (b.in_blocking_axis ? 1 : 0) - (a.in_blocking_axis ? 1 : 0) ||
    b.impact_pct - a.impact_pct ||
    a.measure_code.localeCompare(b.measure_code, 'fa')
  );

  const stats = {
    total: readiness.overall.total,
    total_all: readiness.overall.total_all,
    full_compliant: readiness.overall.full_compliant,
    partial: readiness.overall.partial,
    non_compliant: readiness.overall.non_compliant,
    not_reviewed: readiness.overall.not_reviewed,
    not_applicable: readiness.overall.not_applicable,
    weighted_pct: readiness.scoring.weighted_pct,
    unweighted_pct: readiness.scoring.unweighted_pct,
    safety_weighted_pct: readiness.patient_safety.weighted_pct,
    min_axis_pct: readiness.scoring.min_axis_pct,
    predicted_rank: readiness.predicted_rank,
    next_rank: readiness.next_rank,
    patient_safety_gaps: gaps.filter((g) => g.is_patient_safety).length,
    critical_gaps: gaps.filter((g) => g.severity === 'critical').length,
    blocking_axis_gaps: gaps.filter((g) => g.in_blocking_axis).length,
    gaps_without_capa: gapsWithoutCapa,
  };

  return {
    hospital_id: hospitalId,
    year: yr,
    score_mode: scoreMode,
    stats,
    gaps,
    priority_gaps: gaps.filter((g) => g.severity === 'critical' || g.is_patient_safety || g.in_blocking_axis),
  };
}

/**
 * تحلیل روند پیشرفت سالانه با فرمول وزنی رسمی نسل ششم (۵۰٪ برای partial، حذف not_applicable)
 */
function analyzeTrends(hospitalId, startYear, endYear) {
  const trends = [];
  const sY = Number(startYear);
  const eY = Number(endYear);

  for (let year = sY; year <= eY; year++) {
    const rep = gen6Scoring.computeGen6Readiness(hospitalId, String(year));
    trends.push({
      year,
      stats: rep.overall,
      weighted_pct: rep.scoring.weighted_pct,
      unweighted_pct: rep.scoring.unweighted_pct,
      safety_weighted_pct: rep.patient_safety.weighted_pct,
      min_axis_pct: rep.scoring.min_axis_pct,
      predicted_rank: rep.predicted_rank,
      readiness_rate: rep.scoring.weighted_pct,
    });
  }

  return trends;
}

function generateRecommendations(analysis) {
  const recommendations = [];
  const st = analysis.stats;

  if (st.patient_safety_gaps > 0) {
    recommendations.push({
      type: 'patient_safety',
      priority: 'critical',
      message: `${st.patient_safety_gaps} سنجه ایمنی بیمار (★) در وضعیت شکاف است (انطباق ایمنی: ${st.safety_weighted_pct}٪). تعریف فوری CAPA برای این سنجه‌ها الزامی است.`,
    });
  }

  if (st.blocking_axis_gaps > 0 && st.next_rank) {
    recommendations.push({
      type: 'blocking_axes',
      priority: 'high',
      message: `${st.blocking_axis_gaps} شکاف در محورهای زیر کف درجه «${st.next_rank.title_fa}» وجود دارد؛ تمرکز روی این محورها سریع‌ترین مسیر ارتقای درجه است.`,
    });
  }

  if (st.gaps_without_capa > 0) {
    recommendations.push({
      type: 'capa_coverage',
      priority: 'high',
      message: `${st.gaps_without_capa} سنجه دارای شکاف هنوز هیچ اقدام اصلاحی (CAPA) باز ندارند. می‌توانید با یک کلیک برای آن‌ها CAPA ثبت کنید.`,
    });
  }

  if (st.not_reviewed > 20) {
    recommendations.push({
      type: 'assessment',
      priority: 'high',
      message: `${st.not_reviewed} سنجه هنوز ارزیابی نشده است. تکمیل خودارزیابی پایه پیش‌نیاز برآورد دقیق درجه است.`,
    });
  }

  if (st.weighted_pct >= 85) {
    recommendations.push({
      type: 'readiness',
      priority: 'low',
      message: `امتیاز وزنی کل ${st.weighted_pct}٪ است (درجه پیش‌بینی‌شده: ${st.predicted_rank?.title_fa || '—'}). تمرکز بر تثبیت شواهد الکترونیکی و ۵ مزیت منحصر‌به‌فرد توصیه می‌شود.`,
    });
  }

  return recommendations;
}

function priorityReport(hospitalId, year, opts = {}) {
  const analysis = analyzeGaps(hospitalId, year, opts);

  const byChapter = {};
  for (const gap of analysis.gaps) {
    const ax = gap.axis_code || 'سایر';
    if (!byChapter[ax]) {
      byChapter[ax] = {
        chapter: ax,
        axis_code: ax,
        axis_title: gap.axis_title || ax,
        in_blocking_axis: !!gap.in_blocking_axis,
        total_gaps: 0,
        critical_gaps: 0,
        patient_safety_gaps: 0,
        without_capa: 0,
        gaps: [],
      };
    }
    byChapter[ax].total_gaps++;
    if (gap.severity === 'critical') byChapter[ax].critical_gaps++;
    if (gap.is_patient_safety) byChapter[ax].patient_safety_gaps++;
    if (!gap.has_open_capa) byChapter[ax].without_capa++;
    byChapter[ax].gaps.push(gap);
  }

  const chapters = Object.values(byChapter).sort((a, b) =>
    (b.in_blocking_axis ? 1 : 0) - (a.in_blocking_axis ? 1 : 0) ||
    b.patient_safety_gaps - a.patient_safety_gaps ||
    b.critical_gaps - a.critical_gaps ||
    b.total_gaps - a.total_gaps
  );

  return {
    year: analysis.year,
    summary: analysis.stats,
    priority_gaps: analysis.priority_gaps.slice(0, 40),
    gaps: analysis.gaps,
    by_chapter: chapters,
    recommendations: generateRecommendations(analysis),
  };
}

/**
 * ذخیره اسنپ‌شات ممیزی تحلیل شکاف با نرخ آمادگی وزنی رسمی
 */
function saveAnalysis(hospitalId, year, userId) {
  const analysis = analyzeGaps(hospitalId, year);
  const id = uuid();
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const readinessRate = analysis.stats.weighted_pct;

  db.prepare(`
    INSERT INTO gap_analysis_reports
      (id, hospital_id, year, total_measures, gaps_count, critical_gaps, patient_safety_gaps, readiness_rate, report_data, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    hospitalId,
    Number(year) || 1405,
    analysis.stats.total,
    analysis.gaps.length,
    analysis.stats.critical_gaps,
    analysis.stats.patient_safety_gaps,
    readinessRate,
    JSON.stringify({ summary: analysis.stats, priority_count: analysis.priority_gaps.length }),
    userId || null,
    now
  );

  return { id, readiness_rate: readinessRate, analysis };
}

function listSavedReports(hospitalId, limit = 15) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 15));
  return query(`
    SELECT r.id, r.year, r.total_measures, r.gaps_count, r.critical_gaps,
           r.patient_safety_gaps, r.readiness_rate, r.created_at, u.full_name AS created_by_name
    FROM gap_analysis_reports r
    LEFT JOIN users u ON u.id = r.created_by
    WHERE r.hospital_id = ?
    ORDER BY r.created_at DESC
    LIMIT ?
  `, [hospitalId, lim]).rows;
}

/**
 * پیدا کردن بهترین کاربر مسئول در بیمارستان بر اساس responsible_role سنجه
 */
function buildRoleUserMap(hospitalId) {
  const rows = query(`
    SELECT u.id, u.full_name, r.code AS role_code
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE u.hospital_id = ? AND COALESCE(u.is_active, 1) = 1
    ORDER BY u.created_at ASC
  `, [hospitalId]).rows;

  const map = {};
  for (const r of rows) {
    // کاربر با کد مستعار (مثل safety_officer) باید زیر کد اصلی هم پیدا شود؛
    // وگرنه تخصیص خودکار CAPA او را نمی‌دید و به کاربر جایگزین می‌افتاد.
    const canonical = canonicalRole(r.role_code);
    if (!map[r.role_code]) map[r.role_code] = r;
    if (canonical && !map[canonical]) map[canonical] = r;
  }
  return map;
}

/**
 * تبدیل خودکار سنجه‌های دارای شکاف به اقدام اصلاحی (CAPA)
 * - تعیین خودکار مسئول از روی responsible_role سنجه
 * - تعیین اولویت (بحرانی/بالا/متوسط) و مهلت اجرا بر اساس ایمنی بیمار و محور مانع
 * - جلوگیری از ایجاد CAPA تکراری برای سنجه‌هایی که اقدام باز دارند
 */
function createCapaFromGaps(hospitalId, year, userId, opts = {}) {
  const yrInt = Number(year) || 1405;
  const analysis = analyzeGaps(hospitalId, String(yrInt));
  const skipExisting = opts.skip_existing_open !== false;
  const maxBatch = Math.min(50, Math.max(1, Number(opts.limit) || 20));
  const mode = String(opts.mode || 'selected');
  const requestedIds = Array.isArray(opts.measure_ids) && opts.measure_ids.length
    ? new Set(opts.measure_ids.map(String))
    : null;

  let targets = analysis.gaps;
  if (requestedIds) {
    targets = targets.filter((g) => requestedIds.has(String(g.measure_id)) || requestedIds.has(String(g.measure_code)));
  } else if (mode === 'safety_critical') {
    targets = targets.filter((g) => g.is_patient_safety && g.current_status !== 'full_compliant');
  } else if (mode === 'blocking_axes') {
    targets = targets.filter((g) => g.in_blocking_axis);
  } else if (mode === 'non_compliant') {
    targets = targets.filter((g) => g.current_status === 'non_compliant');
  }

  const roleUsers = buildRoleUserMap(hospitalId);
  const fallbackUser = roleUsers.quality_control_manager || roleUsers.accreditation_manager || roleUsers.admin || null;
  const startDate = isoDateOffset(0);

  const created = [];
  let skippedExisting = 0;

  const insAction = db.prepare(`
    INSERT INTO measure_corrective_actions
      (id, hospital_id, measure_id, year, title, description, root_cause, action_text,
       responsible_user_id, department, priority, start_date, due_date, status, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'جدید', ?)
  `);
  const insHist = db.prepare(`
    INSERT INTO measure_corrective_action_history (id, action_id, from_status, to_status, changed_by, note)
    VALUES (?, ?, NULL, 'جدید', ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const g of targets) {
      if (created.length >= maxBatch) break;
      if (skipExisting && g.has_open_capa) {
        skippedExisting++;
        continue;
      }

      const assignee = roleUsers[canonicalRole(g.responsible_role) || g.responsible_role] || fallbackUser;
      const dueDate = isoDateOffset(g.recommended_due_days || 30);
      const id = uuid();
      const statusLabel = g.current_status === 'non_compliant' ? 'عدم انطباق' : (g.current_status === 'partial' ? 'انطباق نسبی' : 'بررسی‌نشده');
      const title = `رفع ${statusLabel} سنجه ${g.measure_code}${g.is_patient_safety ? ' (★ ایمنی بیمار)' : ''}`;
      const description = `تولید خودکار از تحلیل شکاف نسل ششم — محور ${g.axis_code} (${g.axis_title}). شرح سنجه: ${g.measure_title}`;
      const rootCause = `نیاز به تکمیل تحلیل ریشه‌ای (RCA) توسط مسئول سنجه — تعداد شواهد فعلی: ${g.evidence_count}`;
      const actionText = (g.suggested_actions || []).map((s, idx) => `${idx + 1}. ${s}`).join('\n');

      insAction.run(
        id,
        hospitalId,
        g.measure_id,
        yrInt,
        title.slice(0, 255),
        description.slice(0, 1500),
        rootCause,
        actionText.slice(0, 2000),
        assignee ? assignee.id : null,
        g.axis_title || g.axis_code,
        g.recommended_priority || 'متوسط',
        startDate,
        dueDate,
        userId || null
      );

      insHist.run(uuid(), id, userId || null, 'ایجاد خودکار از ماژول تحلیل شکاف نسل ششم');

      created.push({
        id,
        measure_id: g.measure_id,
        measure_code: g.measure_code,
        title,
        priority: g.recommended_priority,
        due_date: dueDate,
        responsible_role: g.responsible_role,
        responsible_name: assignee ? assignee.full_name : null,
      });
    }
  });
  tx();

  return {
    year: yrInt,
    created_count: created.length,
    skipped_existing: skippedExisting,
    created,
  };
}

module.exports = {
  analyzeGaps,
  analyzeTrends,
  priorityReport,
  saveAnalysis,
  listSavedReports,
  createCapaFromGaps,
};
