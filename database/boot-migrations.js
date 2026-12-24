/**
 * رجیستری متمرکز و کش‌شدهٔ مهاجرت‌ها و سیدهای بوت (Phase 2)
 * ---------------------------------------------------------------------------
 * چرا این ماژول وجود دارد:
 * پیش از این، src/app.js در هر بار بالا آمدن Passenger بیش از ۸۵ فایل seed/migrate
 * را به‌صورت همگام require و اجرا می‌کرد که Cold Start را روی cPanel چند ثانیه
 * کند و پرمصرف می‌کرد.
 *
 * حالا جدول `schema_migrations` وضعیت اجرای هر گام را نگه می‌دارد:
 *  - روی دیتابیس جدید یا پس از اضافه شدن مهاجرت جدید: فقط گام‌های اجرا نشده به
 *    ترتیب دقیق اجرا و ثبت می‌شوند.
 *  - روی ری‌استارت‌های بعدی Passenger: یک کوئری سبک SELECT اجرا می‌شود و کل
 *    زنجیره در کمتر از ۵ میلی‌ثانیه رد می‌شود.
 *  - برای اجبار به اجرای مجدد همه گام‌ها (دیباگ/توسعه): FORCE_RUN_SEEDS=1
 */
'use strict';

const { db } = require('../src/config/database-sqlite');

// لیست مرتب‌شدهٔ تمام گام‌های بوت با حفظ دقیق ترتیب وابستگی‌ها
const BOOT_STEPS = [
  { name: '001_seed_committees', load: () => require('./seed-committees').runMigration },
  { name: '002_seed_documents', load: () => require('./seed-documents').runMigration },
  { name: '003_seed_telegram_docs', load: () => require('./seed-telegram-docs').runMigration },
  { name: '004_seed_md_package_c', load: () => require('./seed-md-package-c').runMigration },
  { name: '005_seed_md_missing_tables', load: () => require('./seed-md-missing-tables').runMigration },
  { name: '006_seed_md_missing_data', load: () => require('./seed-md-missing-data').runMigration },
  { name: '007_seed_md_stage2_tables', load: () => require('./seed-md-stage2-tables').runMigration },
  { name: '008_seed_md_stage2_data', load: () => require('./seed-md-stage2-data').runMigration },
  { name: '009_seed_md_stage3', load: () => require('./seed-md-stage3').runMigration },
  { name: '010_seed_md_formulary_full', load: () => require('./seed-md-formulary-full').runMigration },
  { name: '011_seed_md_stage4', load: () => require('./seed-md-stage4').runMigration },
  { name: '012_seed_checklists', load: () => require('./seed-checklists').runMigration },
  { name: '013_seed_sections_documents', load: () => require('./seed-sections-documents').runMigration },
  { name: '014_seed_accreditation_v6', load: () => require('./seed-accreditation-v6').runMigration },
  { name: '015_seed_leadership_sops', load: () => require('./seed-leadership-sops').runMigration },
  { name: '016_migrate_enterprise_core', load: () => require('./migrate-enterprise-core').runMigration },
  { name: '017_seed_leadership_policies', load: () => require('./seed-leadership-policies').runSeed },
  { name: '018_seed_error_reports', load: () => require('./seed-error-reports').runMigration },
  { name: '019_seed_fmea', load: () => require('./seed-fmea').runMigration },
  { name: '020_seed_library', load: () => require('./seed-library').runMigration },
  { name: '021_seed_audits', load: () => require('./seed-audits').runMigration },
  { name: '022_seed_walkarounds', load: () => require('./seed-walkarounds').runMigration },
  { name: '023_seed_processes', load: () => require('./seed-processes').runMigration },
  { name: '024_seed_certifications', load: () => require('./seed-certifications').runMigration },
  { name: '025_seed_facility_assets', load: () => require('./seed-facility-assets').runMigration },
  { name: '026_seed_pharmacy', load: () => require('./seed-pharmacy').runMigration },
  { name: '027_seed_disaster_safety', load: () => require('./seed-disaster-safety').runMigration },
  { name: '028_seed_occupational_health', load: () => require('./seed-occupational-health').runMigration },
  { name: '029_seed_hr_development', load: () => require('./seed-hr-development').runMigration },
  { name: '030_seed_vendors', load: () => require('./seed-vendors').runMigration },
  { name: '031_seed_nursing_supervision', load: () => require('./seed-nursing-supervision').runMigration },
  { name: '032_seed_finance', load: () => require('./seed-finance').runMigration },
  { name: '033_seed_patient_focus', load: () => require('./seed-patient-focus').runMigration },
  { name: '034_seed_education', load: () => require('./seed-education').runMigration },
  { name: '035_seed_gap10', load: () => require('./seed-gap10').runMigration },
  { name: '036_seed_infection_control', load: () => require('./seed-infection-control').runMigration },
  { name: '037_seed_blood_transfusion', load: () => require('./seed-blood-transfusion').runMigration },
  { name: '038_seed_laboratory', load: () => require('./seed-laboratory').runMigration },
  { name: '039_seed_imaging', load: () => require('./seed-imaging').runMigration },
  { name: '040_seed_standard_titles', load: () => require('./seed-standard-titles').runMigration },
  { name: '041_seed_demo_user_names', load: () => require('./seed-demo-user-names').runMigration },
  { name: '042_seed_role_management', load: () => require('./seed-role-management').runMigration },
  { name: '043_seed_admin_role_rename', load: () => require('./seed-admin-role-rename').runMigration },
  { name: '044_seed_measure_overrides', load: () => require('./seed-measure-overrides').runMigration },
  { name: '045_seed_inbox', load: () => require('./seed-inbox').runMigration },
  { name: '046_seed_meetings', load: () => require('./seed-meetings').runMigration },
  { name: '047_seed_committee_minutes', load: () => require('./seed-committee-minutes').runMigration },
  { name: '048_seed_messages', load: () => require('./seed-messages').runMigration },
  { name: '049_seed_section_tree_fix', load: () => require('./seed-section-tree-fix').runMigration },
  { name: '050_seed_examples', load: () => require('./seed-examples').runMigration },
  { name: '051_seed_hospital_rename', load: () => require('./seed-hospital-rename').runMigration },
  { name: '052_seed_hospital_profile', load: () => require('./seed-hospital-profile').runMigration },
  { name: '053_seed_programs', load: () => require('./seed-programs').runMigration },
  { name: '054_seed_bsc', load: () => require('./seed-bsc').runMigration },
  { name: '055_seed_indicators', load: () => require('./seed-indicators').runMigration },
  { name: '056_seed_indicator_values', load: () => require('./seed-indicator-values').runMigration },
  { name: '057_seed_corrective_actions', load: () => require('./seed-corrective-actions').runMigration },
  { name: '058_seed_org_structure', load: () => require('./seed-org-structure').runMigration },
  { name: '059_seed_org_divisions', load: () => require('./seed-org-divisions').runMigration },
  { name: '060_seed_nursing_hierarchy', load: () => require('./seed-nursing-hierarchy').runMigration },
  { name: '061_seed_management_hierarchy', load: () => require('./seed-management-hierarchy').runMigration },
  { name: '062_seed_org_chart_positions', load: () => require('./seed-org-chart-positions').runMigration },
  { name: '063_seed_hospital_one_org_chart', load: () => require('./seed-hospital-one-org-chart').runMigration },
  { name: '064_seed_training', load: () => require('./seed-training').runMigration },
  { name: '065_seed_head_nurse', load: () => require('./seed-head-nurse').runMigration },
  { name: '066_seed_shift_schedule', load: () => require('./seed-shift-schedule').runMigration },
  { name: '067_seed_shift_attendance', load: () => require('./seed-shift-attendance').runMigration },
  { name: '068_seed_accreditation_period', load: () => require('./seed-accreditation-period').runMigration },
  { name: '069_seed_satisfaction', load: () => require('./seed-satisfaction').runMigration },
  { name: '070_seed_doc_review_date', load: () => require('./seed-doc-review-date').runMigration },
  { name: '071_seed_signatures', load: () => require('./seed-signatures').runMigration },
  { name: '072_seed_evidence_files', load: () => require('./seed-evidence-files').runMigration },
  { name: '073_seed_reminders', load: () => require('./seed-reminders').runMigration },
  { name: '074_seed_hospital_three_scenario', demoOnly: true, load: () => require('./seed-hospital-three-scenario').runMigration },
  { name: '075_seed_management_roles', load: () => require('./seed-management-roles').runMigration },
  { name: '076_seed_crm_roles', load: () => require('./seed-crm-roles').run },
  { name: '077_seed_satisfaction_samples', demoOnly: true, load: () => require('./seed-satisfaction-samples').runMigration },
  { name: '078_seed_repair_measure_text', load: () => require('./seed-repair-measure-text').runMigration },
  { name: '079_migrate_roles', load: () => require('./migrate-roles').runMigration },
  { name: '080_seed_measure_na', load: () => require('./seed-measure-na').runMigration },
  // always: این مهاجرت یک بار خطا را بلعیده و «اجرا شده» ثبت شده بود، در حالی که ستون
  // year ساخته نشده بود و دیگر هرگز دوباره تلاش نمی‌شد (تست دیتابیس تازه ۲۰۲۶-۱۲-۲۱).
  // خودش ارزان و idempotent است (PRAGMA و خروج فوری اگر year هست).
  { name: '081_seed_measure_status_year', always: true, load: () => require('./seed-measure-status-year').runMigration },
  { name: '082_seed_eval_methods', load: () => require('./seed-eval-methods').runMigration },
  { name: '083_seed_measure_step_owners', always: true, load: () => require('./seed-measure-step-owners').runMigration },
  { name: '084_seed_measure_three_scores', load: () => require('./seed-measure-three-scores').runMigration },
  { name: '085_seed_role_hierarchy', load: () => require('./seed-role-hierarchy').runMigration },
  { name: '086_seed_tenure_and_editors', load: () => require('./seed-tenure-and-editors').runMigration },
  { name: '087_seed_six_month_demo', load: () => require('./seed-six-month-demo').runMigration },
  { name: '088_seed_assistant', load: () => require('./seed-assistant').runMigration },
  { name: '089_seed_patient_followup', load: () => require('./seed-patient-followup').runMigration },
  { name: '090_seed_quarter_one_sample', demoOnly: true, load: () => require('./seed-quarter-one-sample').seedQuarterOneSample },
  { name: '091_seed_quarter_one_depth', demoOnly: true, load: () => require('./seed-quarter-one-depth').seedQuarterOneDepth },
  { name: '092_seed_range_fill', demoOnly: true, load: () => require('./seed-range-fill').runMigration },
  { name: '093_seed_hospital_logo', demoOnly: true, load: () => require('./seed-hospital-logo').seedHospitalLogo },
  { name: '094_seed_cleanup_mangled_text', load: () => require('./seed-cleanup-mangled-text').runMigration },
  { name: '095_seed_legal_duties', load: () => require('./seed-legal-duties').runMigration },
  { name: '096_seed_platform_settings', load: () => require('./seed-platform-settings').runMigration },
  { name: '097_seed_scoring_weights', load: () => require('./seed-scoring-weights').runMigration },
  { name: '098_seed_user_profile_fields', load: () => require('./seed-user-profile-fields').runMigration },
  { name: '099_seed_guide_timeline', load: () => require('./seed-guide-timeline').runMigration },
  { name: '100_seed_super_audit', load: () => require('./seed-super-audit').runMigration },
  { name: '101_seed_error_log', load: () => require('./seed-error-log').runMigration },
  { name: '102_seed_perf_indexes', load: () => require('./seed-perf-indexes').runMigration },
  { name: '103_seed_shift_sample', load: () => require('./seed-shift-sample').runMigration },
  { name: '104_seed_occhealth_shift_sample', load: () => require('./seed-occhealth-shift-sample').runMigration },
  { name: '105_seed_finance_pf_sample', load: () => require('./seed-finance-pf-sample').runMigration },
  { name: '106_seed_education_gap10_sample', load: () => require('./seed-education-gap10-sample').runMigration },
  // always برای ۱۰۷/۱۰۸/۱۱۰: مسیر دیتابیسشان ثابت بود و با DATA_DIR جداول در فایل
  // دیگری ساخته و «اجرا شده» ثبت شده بودند؛ اجرای دوباره ارزان و idempotent است.
  { name: '107_seed_copilot_tables', always: true, load: () => require('./seed-copilot-tables').runMigration },
  { name: '108_seed_clinical_modules', always: true, load: () => require('./seed-clinical-modules').runMigration },
  { name: '109_migrate_clinical_crm', load: () => require('./migrate-clinical-crm').runMigration },
  { name: '110_seed_gap_analysis', always: true, load: () => require('./seed-gap-analysis').runMigration },
  { name: '111_seed_leadership_instructions', load: () => require('./seed-leadership-instructions').runSeed },
  { name: '112_seed_clinical_accreditation_instructions', load: () => require('./seed-clinical-accreditation-instructions').runSeed },
  { name: '113_seed_emergency_surgery_clinical_instructions', load: () => require('./seed-emergency-surgery-clinical-instructions').runSeed },
  { name: '114_seed_patient_rights_and_outpatient_docs', load: () => require('./seed-patient-rights-and-outpatient-docs').runSeed },
  { name: '115_seed_digital_library_enrichment', load: () => require('./seed-digital-library-enrichment').runSeed },
  { name: '116_seed_standards_titles_fix', load: () => require('./seed-standards-titles-fix').runMigration },
  { name: '117_seed_measure_history', load: () => require('./seed-measure-history').runMigration },
  { name: '118_seed_sample_hr_vendors_nsup', load: () => require('./seed-sample-hr-vendors-nsup').runMigration },
  { name: '119_seed_never_events_28', load: () => require('./seed-never-events-28').runMigration },
  { name: '120_seed_notifications', load: () => require('./seed-notifications').runMigration },
  { name: '121_seed_md_formulary', load: () => require('./seed-md-formulary').runMigration },
  { name: '122_seed_md_documents', load: () => require('./seed-md-documents').runMigration },
  { name: '123_seed_md2_formulary', load: () => require('./seed-md2-formulary').runMigration },
  { name: '124_seed_md2_content', load: () => require('./seed-md2-content').runMigration },
  { name: '125_seed_md3_final', load: () => require('./seed-md3-final').runMigration },
  { name: '126_seed_md_full', load: () => require('./seed-md-full').runMigration },
  { name: '127_seed_enterprise_management_enrichment', load: () => require('./seed-enterprise-management-enrichment').runMigration },
  { name: '128_migrate_document_revisions', load: () => require('./migrate-document-revisions').runMigration },
  { name: '129_seed_indicator_slides', load: () => require('./seed-indicator-slides').runMigration },
  { name: '130_migrate_313_audit', load: () => require('./migrate-313-audit').runMigration },
  { name: '131_seed_assistant_access', load: () => require('./seed-assistant-access').runMigration },
  { name: '132_migrate_merge_alias_roles', load: () => require('./migrate-merge-alias-roles').runMigration },
  { name: '133_seed_rbac_nist_sync', load: () => require('./seed-rbac-nist-sync').runMigration },
  { name: '134_migrate_form_submission_client_token', load: () => require('./migrate-form-submission-client-token').runMigration },
  { name: '135_seed_gen6_governance', load: () => require('./seed-gen6-governance').runMigration },
  { name: '136_seed_measure_steps_progress', load: () => require('./seed-measure-steps-progress').runMigration },
  { name: '137_seed_redistribute_roles_v6', load: () => require('./seed-redistribute-roles-v6').runMigration },
  { name: '138_seed_phase8_psych_and_kpis', load: () => require('./seed-phase8-psych-and-kpis').runMigration },
  { name: '139_seed_learning_progress', load: () => require('./seed-learning-progress').runMigration },
  { name: '140_seed_phase10_role_perms', load: () => require('./seed-phase10-role-perms').runMigration },
  { name: '141_seed_qa_fixes_phase11', load: () => require('./seed-qa-fixes-phase11').runMigration },
  { name: '142_migrate_quality_role_title', load: () => require('./migrate-quality-role-title').runMigration },
  { name: '143_seed_qa_deep_audit_fixes', load: () => require('./seed-qa-deep-audit-fixes').runMigration },
];

function ensureMigrationsTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now')),
      duration_ms INTEGER NOT NULL DEFAULT 0
    )
  `);
}

function getAppliedSet() {
  ensureMigrationsTable();
  const rows = db.prepare('SELECT name FROM schema_migrations').all();
  return new Set(rows.map((r) => r.name));
}

function runBootMigrations({ demoAllowed = false, force = false, onFailure = null } = {}) {
  const t0 = Date.now();
  const forceAll = force || String(process.env.FORCE_RUN_SEEDS || '').trim() === '1';
  const applied = getAppliedSet();
  const record = db.prepare(
    `INSERT OR REPLACE INTO schema_migrations (name, applied_at, duration_ms) VALUES (?, datetime('now'), ?)`
  );

  let ran = 0;
  let skipped = 0;
  let failed = 0;

  for (const step of BOOT_STEPS) {
    if (step.demoOnly && !demoAllowed) {
      skipped++;
      continue;
    }
    // گام‌های always در هر بوت راستی‌آزمایی می‌شوند (خودشان ارزان و idempotent‌اند)؛
    // برای داده‌ای که ممکن است در اسنپ‌شات دیتابیس خالی مانده باشد ولی ثبت شده باشد.
    if (!forceAll && !step.always && applied.has(step.name)) {
      skipped++;
      continue;
    }
    const s0 = Date.now();
    try {
      const fn = step.load();
      if (typeof fn === 'function') fn();
      record.run(step.name, Date.now() - s0);
      ran++;
    } catch (err) {
      failed++;
      if (typeof onFailure === 'function') onFailure(step.name, err);
      else console.error(`[BootMigrations] ❌ ${step.name}:`, err && err.message ? err.message : err);
    }
  }

  const elapsed = Date.now() - t0;
  if (ran === 0 && failed === 0) {
    console.log(`[BootMigrations] ⚡ همه ${skipped} مهاجرت از قبل ثبت شده‌اند (رد شدن فوری در ${elapsed}ms)`);
  } else {
    console.log(`[BootMigrations] ✅ اجرا: ${ran} · ردشده: ${skipped} · ناموفق: ${failed} (${elapsed}ms)`);
  }
  return { ran, skipped, failed, elapsed_ms: elapsed };
}

module.exports = { BOOT_STEPS, runBootMigrations, ensureMigrationsTable };
