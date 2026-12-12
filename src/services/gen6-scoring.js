'use strict';

/**
 * موتور رسمی امتیازدهی وزنی، حاکمیت درجه‌بندی و شبیه‌ساز ارتقای اعتباربخشی نسل ششم (ویرایش ششم)
 * - اعمال ضرایب وزنی سنجه (weight_multiplier: 1 / 1.5 / 2) × ضریب سطح (level_weights)
 * - حذف سنجه‌های غیرقابل ارزیابی (not_applicable) از مخرج کسر
 * - محاسبه درصد وزنی کل، ۳ فصل (الف، ب، ج)، ۱۸ محور و ۱۲۱ سنجه ایمنی بیمار
 * - پشتیبانی از ۳ لایه ارزیابی: خودارزیابی (self) / ارزیابی داخلی (internal) / ارزیابی بیرونی (external)
 * - اعمال شروط رسمی gen6_rankings: حداقل کل + ایمنی بیمار + کف محورها + ۵ مزیت منحصر‌به‌فرد + عدم سوابق نظارتی مؤثر
 * - شبیه‌ساز هوشمند ارتقای رتبه (What-If Simulator + نقشه راه حداقل سنجه‌های پربازده برای صعود)
 */

const { query } = require('../config/database-sqlite');
const { uuid } = require('../utils/db');
const scoringWeights = require('../../database/seed-scoring-weights');

const PSYCHIATRIC_CODES = [
  'ب-1-10-1', 'ب-1-10-2', 'ب-1-10-3', 'ب-1-10-4', 'ب-1-10-5',
  'ج-1-5-7', 'ج-1-5-8', 'ج-1-5-9', 'ج-1-5-10', 'ج-1-5-11', 'ج-1-5-12',
  'ج-1-5-13', 'ج-1-5-14', 'ج-1-5-15', 'ج-1-5-16', 'ج-1-5-17', 'ج-1-5-18',
];
const PSYCHIATRIC_SET = new Set(PSYCHIATRIC_CODES);
const PSYCHIATRIC_NA_REASON = 'تخصصی مراکز روان‌پزشکی — غیرمرتبط با بیمارستان عمومی';

const ADVANTAGE_CATEGORIES = {
  clinical_excellence: 'تعالی بالینی و خدمات تخصصی',
  patient_safety: 'نوآوری ایمنی بیمار',
  digital_health: 'سلامت دیجیتال و هوشمندی',
  green_hospital: 'بیمارستان سبز و محیط زیست',
  patient_experience: 'تجربه و رضایت گیرنده خدمت',
  research_edu: 'پژوهش و آموزش بالینی',
  community_health: 'مسئولیت اجتماعی و سلامت جامعه',
};

function getHospitalScope(hospitalId) {
  try {
    const r = query('SELECT value FROM platform_settings WHERE key = ?', [`hospital_scope_${hospitalId}`]).rows[0];
    if (r && (r.value === 'psychiatric' || r.value === 'general')) return r.value;
  } catch (e) {}
  return 'general';
}

function setHospitalScope(hospitalId, scope, year, userId) {
  const yr = String(year);
  const clean = scope === 'psychiatric' ? 'psychiatric' : 'general';
  query('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)', [`hospital_scope_${hospitalId}`, clean]);

  const placeholders = PSYCHIATRIC_CODES.map(() => '?').join(',');
  const measures = query(
    `SELECT id, code FROM accreditation_sections WHERE level_type = 'measure' AND code IN (${placeholders})`,
    PSYCHIATRIC_CODES
  ).rows;

  let updated = 0;
  for (const m of measures) {
    const existing = query(
      'SELECT id, status, na_reason FROM measure_status WHERE hospital_id = ? AND measure_id = ? AND CAST(year AS TEXT) = ?',
      [hospitalId, m.id, yr]
    ).rows[0];

    if (clean === 'general') {
      if (existing) {
        query(
          `UPDATE measure_status SET status = 'not_applicable', na_reason = ?, last_reviewed_by = ?, last_reviewed_at = datetime('now') WHERE id = ?`,
          [PSYCHIATRIC_NA_REASON, userId || null, existing.id]
        );
      } else {
        query(
          `INSERT INTO measure_status (id, hospital_id, measure_id, year, status, na_reason, last_reviewed_by, last_reviewed_at)
           VALUES (?, ?, ?, ?, 'not_applicable', ?, ?, datetime('now'))`,
          [uuid(), hospitalId, m.id, yr, PSYCHIATRIC_NA_REASON, userId || null]
        );
      }
      updated++;
    } else if (existing && existing.status === 'not_applicable') {
      query(
        `UPDATE measure_status SET status = 'not_reviewed', na_reason = NULL, last_reviewed_by = ?, last_reviewed_at = datetime('now') WHERE id = ?`,
        [userId || null, existing.id]
      );
      updated++;
    }
  }
  return { scope: clean, updated };
}

function statusScoreFactor(status) {
  if (status === 'full_compliant') return 1;
  if (status === 'partial') return 0.5;
  return 0;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function faDigitsToLatin(s) {
  return String(s || '').replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
}

function parseAxisFloorFromCondition(rankCode, condText) {
  if (rankCode === 'excellent') return 80;
  if (rankCode === 'superior') return 70;
  const m = faDigitsToLatin(condText).match(/کمتر\s*از\s*(\d+)/);
  return m ? (Number(m[1]) || 0) : 0;
}

function parseRequiredAdvantages(rankCode, condText) {
  if (rankCode === 'excellent' || rankCode === 'superior') {
    const m = faDigitsToLatin(condText).match(/(\d+)\s*مزیت/);
    return m ? (Number(m[1]) || 5) : 5;
  }
  return 0;
}

function getGovernanceSnapshot(hospitalId, year) {
  const yr = String(year);
  let advantages = [];
  let regulatory = [];

  try {
    advantages = query(
      `SELECT id, year, title, category, description, impact_metric, evidence_ref, status, approved_at, created_at
       FROM gen6_unique_advantages
       WHERE hospital_id = ? AND CAST(year AS TEXT) = ?
       ORDER BY CASE status WHEN 'approved' THEN 1 WHEN 'submitted' THEN 2 WHEN 'draft' THEN 3 ELSE 4 END, created_at DESC`,
      [hospitalId, yr]
    ).rows;
  } catch (e) { advantages = []; }

  try {
    regulatory = query(
      `SELECT id, year, title, authority, severity, rank_penalty, issue_date, resolution_note, status, resolved_at, created_at
       FROM gen6_regulatory_records
       WHERE hospital_id = ? AND CAST(year AS TEXT) = ?
       ORDER BY CASE status WHEN 'active' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END, created_at DESC`,
      [hospitalId, yr]
    ).rows;
  } catch (e) { regulatory = []; }

  const approvedAdvantages = advantages.filter((a) => a.status === 'approved').length;
  const activeEffectiveReg = regulatory.filter((r) => r.status === 'active' && (r.severity === 'effective' || r.severity === 'critical'));
  const totalRankPenalty = activeEffectiveReg.reduce((sum, r) => sum + Math.max(0, Number(r.rank_penalty) || 1), 0);

  return {
    advantages_total: advantages.length,
    advantages_approved: approvedAdvantages,
    advantages_required: 5,
    advantages_gap: Math.max(0, 5 - approvedAdvantages),
    advantages,
    regulatory_total: regulatory.length,
    active_regulatory_count: activeEffectiveReg.length,
    total_rank_penalty: totalRankPenalty,
    regulatory,
  };
}

function pickMeasureStatus(measureRow, scoreMode, overrides) {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, measureRow.code)) {
    return overrides[measureRow.code];
  }
  if (scoreMode === 'internal') {
    if (measureRow.status === 'not_applicable') return 'not_applicable';
    return measureRow.internal_status || 'not_reviewed';
  }
  if (scoreMode === 'external') {
    if (measureRow.status === 'not_applicable') return 'not_applicable';
    return measureRow.external_status || 'not_reviewed';
  }
  return measureRow.status || 'not_reviewed';
}

function evaluateRankings(rankings, { weightedPct, safetyWeightedPct, minAxisPct, advantagesApproved, activeRegulatoryCount, totalRankPenalty }) {
  const FALLBACK_RANK = {
    code: 'conditional',
    title_fa: 'مشروط / نیازمند ارتقا',
    min_total_percent: 0,
    min_safety_percent: 0,
    min_axis_percent: 0,
    min_advantages: 0,
    special_conditions: 'ارتقای محورهای بحرانی و سنجه‌های ایمنی بیمار',
  };

  // ۱) رتبه بر اساس نمره خام عددی (کل + ایمنی + کف محور)
  let rawIdx = rankings.length;
  for (let i = 0; i < rankings.length; i++) {
    const r = rankings[i];
    if (
      weightedPct >= r.min_total_percent &&
      safetyWeightedPct >= r.min_safety_percent &&
      (r.min_axis_percent <= 0 || minAxisPct >= r.min_axis_percent)
    ) {
      rawIdx = i;
      break;
    }
  }
  const rawRank = rawIdx < rankings.length ? rankings[rawIdx] : FALLBACK_RANK;

  // ۲) ماتریس تطبیق هر رتبه با ۵ شرط رسمی نسل ششم
  const rankMatrix = rankings.map((r) => {
    const meetsTotal = weightedPct >= r.min_total_percent;
    const meetsSafety = safetyWeightedPct >= r.min_safety_percent;
    const meetsAxisFloor = r.min_axis_percent <= 0 || minAxisPct >= r.min_axis_percent;
    const meetsAdvantages = r.min_advantages <= 0 || advantagesApproved >= r.min_advantages;
    const meetsRegulatory = activeRegulatoryCount === 0;
    return {
      ...r,
      checks: {
        total: meetsTotal,
        safety: meetsSafety,
        axis_floor: meetsAxisFloor,
        advantages: meetsAdvantages,
        regulatory: meetsRegulatory,
      },
      qualified_numerical: meetsTotal && meetsSafety && meetsAxisFloor,
      qualified_full: meetsTotal && meetsSafety && meetsAxisFloor && meetsAdvantages && meetsRegulatory,
    };
  });

  // ۳) رتبه نهایی (ابتدا اعمال شرط ۵ مزیت منحصر‌به‌فرد برای عالی/برتر، سپس تنزل بابت سوابق نظارتی مؤثر)
  let finalIdx = rankings.length;
  for (let i = 0; i < rankMatrix.length; i++) {
    const rm = rankMatrix[i];
    if (rm.checks.total && rm.checks.safety && rm.checks.axis_floor && rm.checks.advantages) {
      finalIdx = i;
      break;
    }
  }

  let penaltyApplied = 0;
  if (activeRegulatoryCount > 0 && finalIdx < rankings.length) {
    // اگر سابقه نظارتی مؤثر فعال باشد، امکان کسب عالی/برتر وجود ندارد و حداقل یک پله تنزل اعمال می‌شود
    const steps = Math.max(1, totalRankPenalty || 1);
    const prevIdx = finalIdx;
    finalIdx = Math.min(rankings.length, finalIdx + steps);
    // اگر هنوز روی excellent/superior ماند، حداقل به level_1 تنزل یابد
    if (finalIdx < rankings.length && (rankings[finalIdx].code === 'excellent' || rankings[finalIdx].code === 'superior')) {
      const lvl1Idx = rankings.findIndex((r) => r.code === 'level_1');
      if (lvl1Idx >= 0) finalIdx = Math.max(finalIdx, lvl1Idx);
    }
    penaltyApplied = finalIdx - prevIdx;
  }

  const predictedRank = finalIdx < rankings.length ? rankings[finalIdx] : FALLBACK_RANK;

  return { rawRank, rawIdx, predictedRank, predictedIdx: finalIdx, penaltyApplied, rankMatrix };
}

function loadRawData(hospitalId, year) {
  const yr = String(year);
  const levelWeights = scoringWeights.read();
  const scope = getHospitalScope(hospitalId);

  const nodes = query(
    `SELECT id, code, level_type, parent_id, title, sort_order
     FROM accreditation_sections
     WHERE level_type IN ('section', 'axis', 'standard')`
  ).rows;

  const measures = query(
    `SELECT
       m.id, m.code, m.parent_id, m.title, m.statement,
       m.measure_level, m.weight_multiplier, m.patient_safety_flag, m.responsible_role,
       COALESCE(ms.status, 'not_reviewed') AS status,
       ms.internal_status, ms.external_status, ms.na_reason
     FROM accreditation_sections m
     LEFT JOIN measure_status ms ON ms.measure_id = m.id AND ms.hospital_id = ? AND CAST(ms.year AS TEXT) = ?
     WHERE m.level_type = 'measure'
     ORDER BY m.sort_order, m.code`,
    [hospitalId, yr]
  ).rows;

  const rankings = query('SELECT * FROM gen6_rankings ORDER BY min_total_percent DESC').rows.map((r) => {
    const code = r.rank_code || r.code || r.id;
    const cond = r.special_conditions || r.extra_requirement || '';
    return {
      code,
      title_fa: r.rank_title_fa || r.title_fa || code,
      min_total_percent: Number(r.min_total_percent || 0),
      min_safety_percent: Number(r.min_safety_percent || 0),
      min_axis_percent: parseAxisFloorFromCondition(code, cond),
      min_advantages: parseRequiredAdvantages(code, cond),
      special_conditions: cond,
    };
  });

  const governance = getGovernanceSnapshot(hospitalId, yr);

  return { yr, levelWeights, scope, nodes, measures, rankings, governance };
}

function computeFromData(raw, opts = {}) {
  const scoreMode = ['self', 'internal', 'external'].includes(opts.score_mode) ? opts.score_mode : 'self';
  const overrides = opts.measure_overrides || null;
  const extraAdvantages = Math.max(0, Number(opts.extra_advantages) || 0);
  const resolveRegulatory = !!opts.resolve_regulatory;

  const { yr, levelWeights, scope: rawScope, nodes, measures, rankings, governance } = raw;
  const scope = (opts.scope === 'general' || opts.scope === 'psychiatric') ? opts.scope : rawScope;

  const sectionByCode = {};
  const axisByCode = {};
  for (const n of nodes) {
    if (n.level_type === 'section') sectionByCode[n.code] = n;
    if (n.level_type === 'axis') axisByCode[n.code] = n;
  }

  const overall = {
    full_compliant: 0,
    partial: 0,
    non_compliant: 0,
    not_reviewed: 0,
    not_applicable: 0,
    total: 0,
    total_all: measures.length,
    psychiatric_excluded_count: 0,
  };

  let earnedWeight = 0;
  let totalWeight = 0;
  let rawEarned = 0;

  const safety = {
    total: 0,
    full_compliant: 0,
    partial: 0,
    non_compliant: 0,
    not_reviewed: 0,
    not_applicable: 0,
    earned_weight: 0,
    total_weight: 0,
    critical_list: [],
  };

  const levelBreakdown = {
    1: { level: 1, label: 'سطح ۱ (پایه)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
    2: { level: 2, label: 'سطح ۲ (توسعه‌ای)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
    3: { level: 3, label: 'سطح ۳ (تعالی)', total: 0, full: 0, partial: 0, non: 0, earned_w: 0, total_w: 0 },
  };

  const sectionBuckets = {};
  const axisBuckets = {};
  const improvableMeasures = [];

  for (const m of measures) {
    const st = pickMeasureStatus(m, scoreMode, overrides);
    const isPsych = PSYCHIATRIC_SET.has(m.code);

    if (st === 'full_compliant') overall.full_compliant++;
    else if (st === 'partial') overall.partial++;
    else if (st === 'non_compliant') overall.non_compliant++;
    else if (st === 'not_applicable') {
      overall.not_applicable++;
      if (isPsych) overall.psychiatric_excluded_count++;
    } else {
      overall.not_reviewed++;
    }

    const parts = String(m.code || '').split('-');
    const secCode = parts[0] || 'الف';
    const axCode = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : secCode;

    if (!sectionBuckets[secCode]) {
      const sNode = sectionByCode[secCode];
      sectionBuckets[secCode] = {
        code: secCode,
        title: (sNode && sNode.title) || secCode,
        sort_order: (sNode && sNode.sort_order) || 99,
        total: 0, full_compliant: 0, partial: 0, non_compliant: 0, not_reviewed: 0, not_applicable: 0,
        earned_weight: 0, total_weight: 0,
      };
    }
    if (!axisBuckets[axCode]) {
      const aNode = axisByCode[axCode];
      axisBuckets[axCode] = {
        code: axCode,
        section_code: secCode,
        title: (aNode && aNode.title) || axCode,
        sort_order: (aNode && aNode.sort_order) || 99,
        total: 0, full_compliant: 0, partial: 0, non_compliant: 0, not_reviewed: 0, not_applicable: 0,
        safety_total: 0, safety_gaps: 0,
        earned_weight: 0, total_weight: 0,
      };
    }

    const sb = sectionBuckets[secCode];
    const ab = axisBuckets[axCode];

    if (st === 'not_applicable') {
      sb.not_applicable++;
      ab.not_applicable++;
      if (m.patient_safety_flag) safety.not_applicable++;
      continue;
    }

    overall.total++;
    const baseW = Number(m.weight_multiplier) > 0 ? Number(m.weight_multiplier) : 1;
    const lvl = [1, 2, 3].includes(Number(m.measure_level)) ? Number(m.measure_level) : 1;
    const lvlW = Number(levelWeights[lvl]) > 0 ? Number(levelWeights[lvl]) : 1;
    const w = baseW * lvlW;
    const factor = statusScoreFactor(st);

    earnedWeight += w * factor;
    totalWeight += w;
    rawEarned += factor;

    sb.total++;
    sb.total_weight += w;
    sb.earned_weight += w * factor;
    if (st === 'full_compliant') sb.full_compliant++;
    else if (st === 'partial') sb.partial++;
    else if (st === 'non_compliant') sb.non_compliant++;
    else sb.not_reviewed++;

    ab.total++;
    ab.total_weight += w;
    ab.earned_weight += w * factor;
    if (st === 'full_compliant') ab.full_compliant++;
    else if (st === 'partial') ab.partial++;
    else if (st === 'non_compliant') ab.non_compliant++;
    else ab.not_reviewed++;

    const lb = levelBreakdown[lvl];
    lb.total++;
    lb.total_w += w;
    lb.earned_w += w * factor;
    if (st === 'full_compliant') lb.full++;
    else if (st === 'partial') lb.partial++;
    else lb.non++;

    if (st !== 'full_compliant') {
      improvableMeasures.push({
        id: m.id,
        code: m.code,
        statement: m.statement || m.title,
        axis_code: axCode,
        axis_title: ab.title,
        status: st,
        weight: baseW,
        effective_weight: w,
        gain_weight: w * (1 - factor),
        level: lvl,
        patient_safety_flag: !!m.patient_safety_flag,
        responsible_role: m.responsible_role,
      });
    }

    if (m.patient_safety_flag) {
      safety.total++;
      safety.total_weight += w;
      safety.earned_weight += w * factor;
      ab.safety_total++;
      if (st === 'full_compliant') safety.full_compliant++;
      else if (st === 'partial') {
        safety.partial++;
        ab.safety_gaps++;
      } else if (st === 'non_compliant') {
        safety.non_compliant++;
        ab.safety_gaps++;
        safety.critical_list.push({
          id: m.id,
          code: m.code,
          statement: m.statement || m.title,
          axis_code: axCode,
          axis_title: ab.title,
          weight: baseW,
          level: lvl,
          status: st,
          responsible_role: m.responsible_role,
        });
      } else {
        safety.not_reviewed++;
        ab.safety_gaps++;
      }
    }
  }

  const weightedPct = totalWeight > 0 ? round1((earnedWeight / totalWeight) * 100) : 0;
  const unweightedPct = overall.total > 0 ? round1((rawEarned / overall.total) * 100) : 0;
  const safetyWeightedPct = safety.total_weight > 0 ? round1((safety.earned_weight / safety.total_weight) * 100) : 0;

  const sections = Object.values(sectionBuckets)
    .map((s) => ({
      ...s,
      weighted_pct: s.total_weight > 0 ? round1((s.earned_weight / s.total_weight) * 100) : 0,
      earned_weight: round1(s.earned_weight),
      total_weight: round1(s.total_weight),
    }))
    .sort((a, b) => a.sort_order - b.sort_order);

  const axes = Object.values(axisBuckets)
    .map((a) => ({
      ...a,
      weighted_pct: a.total_weight > 0 ? round1((a.earned_weight / a.total_weight) * 100) : 0,
      earned_weight: round1(a.earned_weight),
      total_weight: round1(a.total_weight),
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code, 'fa'));

  const applicableAxes = axes.filter((a) => a.total > 0);
  const minAxisPct = applicableAxes.length ? Math.min(...applicableAxes.map((a) => a.weighted_pct)) : 0;

  const effectiveAdvantages = governance.advantages_approved + extraAdvantages;
  const effectiveRegCount = resolveRegulatory ? 0 : governance.active_regulatory_count;
  const effectivePenalty = resolveRegulatory ? 0 : governance.total_rank_penalty;

  const evalRes = evaluateRankings(rankings, {
    weightedPct,
    safetyWeightedPct,
    minAxisPct,
    advantagesApproved: effectiveAdvantages,
    activeRegulatoryCount: effectiveRegCount,
    totalRankPenalty: effectivePenalty,
  });

  let nextRank = null;
  let scoreGapToNext = 0;
  let safetyGapToNext = 0;
  let advantagesGapToNext = 0;
  let blockingAxes = [];
  const blockers = [];

  if (evalRes.predictedIdx > 0 && rankings.length > 0) {
    nextRank = rankings[evalRes.predictedIdx - 1];
    scoreGapToNext = Math.max(0, round1(nextRank.min_total_percent - weightedPct));
    safetyGapToNext = Math.max(0, round1(nextRank.min_safety_percent - safetyWeightedPct));
    advantagesGapToNext = Math.max(0, (nextRank.min_advantages || 0) - effectiveAdvantages);

    if (nextRank.min_axis_percent > 0) {
      blockingAxes = applicableAxes
        .filter((a) => a.weighted_pct < nextRank.min_axis_percent)
        .sort((a, b) => a.weighted_pct - b.weighted_pct)
        .map((a) => ({
          code: a.code,
          title: a.title,
          weighted_pct: a.weighted_pct,
          required_pct: nextRank.min_axis_percent,
          gap_pct: round1(nextRank.min_axis_percent - a.weighted_pct),
          non_compliant: a.non_compliant,
          safety_gaps: a.safety_gaps,
        }));
    }

    if (scoreGapToNext > 0) blockers.push(`کمبود ${scoreGapToNext}٪ در امتیاز وزنی کل (حدنصاب ${nextRank.min_total_percent}٪)`);
    if (safetyGapToNext > 0) blockers.push(`کمبود ${safetyGapToNext}٪ در سنجه‌های ایمنی بیمار (حدنصاب ${nextRank.min_safety_percent}٪)`);
    if (blockingAxes.length > 0) blockers.push(`${blockingAxes.length} محور زیر کف ${nextRank.min_axis_percent}٪`);
    if (advantagesGapToNext > 0) blockers.push(`نیاز به تأیید ${advantagesGapToNext} مزیت منحصر‌به‌فرد دیگر (فعلی ${effectiveAdvantages} از ${nextRank.min_advantages})`);
    if (effectiveRegCount > 0) blockers.push(`وجود ${effectiveRegCount} سابقه نظارتی مؤثر فعال (موجب تنزل ${evalRes.penaltyApplied} پله)`);
  }

  const criticalAxes = [...applicableAxes]
    .sort((a, b) => a.weighted_pct - b.weighted_pct)
    .slice(0, 5);

  const levels = [1, 2, 3].map((k) => {
    const l = levelBreakdown[k];
    return {
      level: l.level,
      label: l.label,
      total: l.total,
      full_compliant: l.full,
      partial: l.partial,
      non_compliant: l.non,
      weighted_pct: l.total_w > 0 ? round1((l.earned_w / l.total_w) * 100) : 0,
    };
  });

  safety.critical_list.sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code, 'fa'));

  return {
    edition: 6,
    year: yr,
    score_mode: scoreMode,
    hospital_scope: scope,
    level_weights: levelWeights,
    overall,
    scoring: {
      weighted_pct: weightedPct,
      unweighted_pct: unweightedPct,
      earned_weight: round1(earnedWeight),
      total_weight: round1(totalWeight),
      min_axis_pct: round1(minAxisPct),
    },
    raw_rank: evalRes.rawRank,
    predicted_rank: evalRes.predictedRank,
    penalty_applied: evalRes.penaltyApplied,
    next_rank: nextRank,
    score_gap_to_next: scoreGapToNext,
    safety_gap_to_next: safetyGapToNext,
    advantages_gap_to_next: advantagesGapToNext,
    blocking_axes: blockingAxes,
    blockers,
    rank_matrix: evalRes.rankMatrix,
    governance: {
      ...governance,
      effective_advantages: effectiveAdvantages,
      effective_regulatory_count: effectiveRegCount,
    },
    rankings,
    sections,
    axes,
    critical_axes: criticalAxes,
    levels,
    patient_safety: {
      total: safety.total,
      full_compliant: safety.full_compliant,
      partial: safety.partial,
      non_compliant: safety.non_compliant,
      not_reviewed: safety.not_reviewed,
      not_applicable: safety.not_applicable,
      weighted_pct: safetyWeightedPct,
      critical_count: safety.critical_list.length,
      critical_list: safety.critical_list.slice(0, 15),
    },
    _improvable: improvableMeasures,
  };
}

function computeGen6Readiness(hospitalId, year, opts = {}) {
  const raw = loadRawData(hospitalId, year);
  const res = computeFromData(raw, opts);
  delete res._improvable;
  return res;
}

/**
 * شبیه‌ساز هوشمند ارتقای رتبه اعتباربخشی نسل ششم
 * - حالت ۱ (نقشه راه پیشنهادی): کمترین مجموعه سنجه‌های پربازده که رفع آن‌ها رتبه را به target_rank می‌رساند.
 * - حالت ۲ (What-If تعاملی): اعمال measure_overrides / extra_advantages / resolve_regulatory و مقایسه قبل و بعد.
 */
function simulateGen6Upgrade(hospitalId, year, opts = {}) {
  const raw = loadRawData(hospitalId, year);
  const baseline = computeFromData(raw, { score_mode: opts.score_mode || 'self' });

  const targetCode = opts.target_rank || (baseline.next_rank && baseline.next_rank.code) || 'excellent';
  const targetRank = raw.rankings.find((r) => r.code === targetCode) || baseline.next_rank || raw.rankings[0];

  // لیست محورهایی که برای رسیدن به targetRank زیر کف هستند
  const targetBlockingSet = new Set(
    baseline.axes
      .filter((a) => a.total > 0 && targetRank && targetRank.min_axis_percent > 0 && a.weighted_pct < targetRank.min_axis_percent)
      .map((a) => a.code)
  );

  // رتبه‌بندی سنجه‌های قابل بهبود بر اساس اثر واقعی بر صعود رتبه
  const rankedCandidates = [...baseline._improvable].sort((a, b) => {
    const aBlock = targetBlockingSet.has(a.axis_code) ? 1 : 0;
    const bBlock = targetBlockingSet.has(b.axis_code) ? 1 : 0;
    if (bBlock !== aBlock) return bBlock - aBlock;
    const aSafe = a.patient_safety_flag ? 1 : 0;
    const bSafe = b.patient_safety_flag ? 1 : 0;
    if (bSafe !== aSafe) return bSafe - aSafe;
    if (b.gain_weight !== a.gain_weight) return b.gain_weight - a.gain_weight;
    return a.code.localeCompare(b.code, 'fa');
  });

  // محاسبه حداقل سنجه‌های لازم برای تحقق عددی targetRank
  const autoOverrides = {};
  const recommendedSteps = [];
  let simCheck = baseline;

  const needsNumerical = (rep) => {
    if (!targetRank) return false;
    if (rep.scoring.weighted_pct < targetRank.min_total_percent) return true;
    if (rep.patient_safety.weighted_pct < targetRank.min_safety_percent) return true;
    if (targetRank.min_axis_percent > 0 && rep.scoring.min_axis_pct < targetRank.min_axis_percent) return true;
    return false;
  };

  if (needsNumerical(baseline)) {
    const totalW = baseline.scoring.total_weight || 1;
    for (const c of rankedCandidates) {
      if (recommendedSteps.length >= 25) break;
      autoOverrides[c.code] = 'full_compliant';
      const deltaPct = round1((c.gain_weight / totalW) * 100);
      recommendedSteps.push({
        ...c,
        delta_total_pct: deltaPct,
        in_blocking_axis: targetBlockingSet.has(c.axis_code),
      });
      simCheck = computeFromData(raw, {
        score_mode: opts.score_mode || 'self',
        measure_overrides: autoOverrides,
        extra_advantages: Math.max(0, (targetRank.min_advantages || 0) - raw.governance.advantages_approved),
        resolve_regulatory: true,
      });
      if (!needsNumerical(simCheck)) break;
    }
  }

  // اجرای شبیه‌سازی تعاملی کاربر (اگر ورودی what-if فرستاده شده باشد)
  const hasCustom = !!(opts.measure_overrides || opts.extra_advantages || opts.resolve_regulatory);
  const simulated = hasCustom
    ? computeFromData(raw, {
        score_mode: opts.score_mode || 'self',
        measure_overrides: opts.measure_overrides || {},
        extra_advantages: Number(opts.extra_advantages) || 0,
        resolve_regulatory: !!opts.resolve_regulatory,
      })
    : simCheck;

  delete baseline._improvable;
  delete simulated._improvable;

  return {
    target_rank: targetRank,
    baseline: {
      predicted_rank: baseline.predicted_rank,
      raw_rank: baseline.raw_rank,
      weighted_pct: baseline.scoring.weighted_pct,
      safety_pct: baseline.patient_safety.weighted_pct,
      min_axis_pct: baseline.scoring.min_axis_pct,
      advantages_approved: baseline.governance.advantages_approved,
      active_regulatory_count: baseline.governance.active_regulatory_count,
      blockers: baseline.blockers,
    },
    simulated: {
      predicted_rank: simulated.predicted_rank,
      raw_rank: simulated.raw_rank,
      weighted_pct: simulated.scoring.weighted_pct,
      safety_pct: simulated.patient_safety.weighted_pct,
      min_axis_pct: simulated.scoring.min_axis_pct,
      advantages_approved: simulated.governance.effective_advantages,
      active_regulatory_count: simulated.governance.effective_regulatory_count,
      blockers: simulated.blockers,
    },
    delta: {
      weighted_pct: round1(simulated.scoring.weighted_pct - baseline.scoring.weighted_pct),
      safety_pct: round1(simulated.patient_safety.weighted_pct - baseline.patient_safety.weighted_pct),
      min_axis_pct: round1(simulated.scoring.min_axis_pct - baseline.scoring.min_axis_pct),
      rank_upgraded: simulated.predicted_rank.code !== baseline.predicted_rank.code,
    },
    recommended_measures: recommendedSteps,
    top_candidates: rankedCandidates.slice(0, 30).map((c) => ({
      ...c,
      delta_total_pct: round1((c.gain_weight / (baseline.scoring.total_weight || 1)) * 100),
      in_blocking_axis: targetBlockingSet.has(c.axis_code),
    })),
    governance_requirements: {
      extra_advantages_needed: Math.max(0, ((targetRank && targetRank.min_advantages) || 0) - raw.governance.advantages_approved),
      regulatory_to_resolve: raw.governance.active_regulatory_count,
    },
  };
}

module.exports = {
  PSYCHIATRIC_CODES,
  ADVANTAGE_CATEGORIES,
  getHospitalScope,
  setHospitalScope,
  getGovernanceSnapshot,
  computeGen6Readiness,
  simulateGen6Upgrade,
};
