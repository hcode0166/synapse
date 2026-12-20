'use strict';
/**
 * Comprehensive End-to-End Verification Suite — Phases 1 to 9 (Gen 6 Hospital Accreditation)
 * Run: npm run test:gen6
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { db, query } = require('../src/config/database-sqlite');
const { ROLE_AXES, axisCodeOf } = require('../src/config/role-axes');
const { runBootMigrations, BOOT_STEPS } = require('../database/boot-migrations');
const { getPersonaForRole } = require('../src/modules/assistant/persona.registry');
const gen6Scoring = require('../src/services/gen6-scoring');
const { getSmartDecisions, ROLE_ACCREDITATION_MAP } = require('../src/services/decision-engine');
const gapAnalysis = require('../src/services/gap-analysis');
const safetySignals = require('../src/services/safety-signals');
const kpiCommitteeBridge = require('../src/services/kpi-committee-bridge');
const frontendBundler = require('../src/services/frontend-bundler');
const { buildMultiSheetXlsx } = require('../src/utils/excel-export');

const HOSPITAL_ID = query('SELECT id FROM hospitals LIMIT 1').rows[0].id;
const YEAR = '1405';

describe('Phase 1 & 2: Backup compatibility, cached boot migrations & clean roles', () => {
  it('better-sqlite3 db.backup() works cleanly without options (nativeBackup patch)', async () => {
    const tmpDest = path.join(os.tmpdir(), `synapse-backup-verify-${Date.now()}.db`);
    try {
      await db.backup(tmpDest);
      assert.ok(fs.existsSync(tmpDest), 'backup file should be created');
      assert.ok(fs.statSync(tmpDest).size > 100000, 'backup file should be non-empty');
    } finally {
      if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest);
    }
  });

  it('boot-migrations skips all recorded migrations rapidly', () => {
    const res = runBootMigrations({ demoAllowed: false });
    assert.equal(res.failed, 0);
    // گام‌های always در هر بوت خودشان را راستی‌آزمایی می‌کنند؛ بقیه باید رد شوند.
    assert.equal(res.ran, BOOT_STEPS.filter((s) => s.always).length);
    assert.ok(res.skipped >= 130, `expected >=130 skipped, got ${res.skipped}`);
  });

  it('duplicate alias roles (nurse, supervisor_clinical) are merged & personas resolve', () => {
    const dup = query("SELECT code FROM roles WHERE code IN ('nurse', 'supervisor_clinical')").rows;
    assert.equal(dup.length, 0);
    const pNurse = getPersonaForRole('staff_nurse');
    const pSup = getPersonaForRole('clinical_supervisor');
    assert.ok(pNurse.system_prompt.includes('پرستار'), 'staff_nurse should get nurse persona');
    assert.ok(pSup.system_prompt.includes('سوپروایزر'), 'clinical_supervisor should get supervisor persona');
  });
});

describe('Phase 3 & 4: Gen6 weighted scoring, governance, simulator & 3-layer modes', () => {
  it('computes Gen6 readiness across all 3 evaluation layers (self, internal, external)', () => {
    for (const mode of ['self', 'internal', 'external']) {
      const rep = gen6Scoring.computeGen6Readiness(HOSPITAL_ID, YEAR, { score_mode: mode });
      assert.equal(rep.edition, 6);
      assert.equal(rep.axes.length, 18);
      assert.equal(rep.overall.total_all, 395);
      assert.ok(rep.scoring.weighted_pct >= 0 && rep.scoring.weighted_pct <= 100);
      assert.ok(rep.predicted_rank && rep.predicted_rank.title_fa);
      assert.ok(rep.governance && typeof rep.governance.advantages_approved === 'number');
    }
  });

  it('rank upgrade simulator runs and returns top candidates & baseline vs simulated', () => {
    const sim = gen6Scoring.simulateGen6Upgrade(HOSPITAL_ID, YEAR, { target_rank: 'excellent' });
    assert.ok(sim.baseline && sim.simulated);
    assert.ok(Array.isArray(sim.top_candidates));
    assert.ok(sim.simulated.weighted_pct >= sim.baseline.weighted_pct);
  });

  it('measure_step_progress table exists and is queryable', () => {
    const r = query('SELECT COUNT(*) AS c FROM measure_step_progress').rows[0];
    assert.equal(typeof r.c, 'number');
  });
});

describe('Phase 5: 395-measure role redistribution & 25-role decision engine', () => {
  it('every measure has a valid responsible_role present in roles and permitted by ROLE_AXES', () => {
    const roleSet = new Set(query('SELECT code FROM roles').rows.map((r) => r.code));
    const measures = query("SELECT code, responsible_role FROM accreditation_sections WHERE level_type='measure'").rows;
    assert.equal(measures.length, 395);

    const assignedRoles = new Set();
    for (const m of measures) {
      assert.ok(roleSet.has(m.responsible_role), `Role ${m.responsible_role} on ${m.code} missing in roles table`);
      const ax = axisCodeOf(m.code);
      const sc = ROLE_AXES[m.responsible_role];
      assert.ok(sc === '*' || (Array.isArray(sc) && sc.includes(ax)),
        `Role ${m.responsible_role} cannot access axis ${ax} for measure ${m.code}`);
      assignedRoles.add(m.responsible_role);
    }
    assert.ok(assignedRoles.size >= 20, `expected >=20 distinct roles, got ${assignedRoles.size}`);
  });

  it('decision-engine generates valid plans for all 25 configured roles', () => {
    const roles = Object.keys(ROLE_ACCREDITATION_MAP);
    assert.ok(roles.length >= 25);
    const anyUser = query('SELECT id FROM users WHERE hospital_id = ? LIMIT 1', [HOSPITAL_ID]).rows[0];
    for (const rc of roles) {
      const dec = getSmartDecisions(rc, HOSPITAL_ID, anyUser ? anyUser.id : 'u-test');
      assert.equal(dec.roleCode, rc);
      assert.ok(dec.roadmap && Array.isArray(dec.roadmap.daily));
      assert.ok(Array.isArray(dec.measuresAtRisk));
    }
  });
});

describe('Phase 6: Gap analysis aligned with Gen6 scoring & CAPA suggestions', () => {
  it('gap-analysis weighted_pct matches gen6-scoring exactly', () => {
    const ready = gen6Scoring.computeGen6Readiness(HOSPITAL_ID, YEAR);
    const gap = gapAnalysis.analyzeGaps(HOSPITAL_ID, YEAR);
    assert.equal(gap.stats.weighted_pct, ready.scoring.weighted_pct);
    assert.equal(gap.stats.safety_weighted_pct, ready.patient_safety.weighted_pct);
    const rep = gapAnalysis.priorityReport(HOSPITAL_ID, YEAR);
    assert.ok(Array.isArray(rep.by_chapter));
    assert.ok(Array.isArray(rep.recommendations));
  });
});

describe('Phase 7: Live operational signals (121 safety measures) & SOP expiry health', () => {
  it('computes live operational signals across 16 modules for patient safety measures', () => {
    const rep = safetySignals.computeSafetySignalsReport(HOSPITAL_ID, YEAR);
    assert.equal(rep.modules.length, 16);
    assert.ok(rep.summary.total_safety_applicable >= 115);
    assert.ok(rep.summary.active_modules >= 12);
    assert.ok(rep.summary.live_coverage_pct >= 80);
  });

  it('computes SOP review expiry buckets', () => {
    const sop = safetySignals.getSopReviewHealth(HOSPITAL_ID);
    assert.ok(sop.summary.total_active > 0);
    assert.equal(
      sop.summary.expired_count + sop.summary.due_30d_count + sop.summary.due_60d_count + sop.summary.unscheduled_count + sop.summary.valid_count,
      sop.summary.total_active
    );
  });
});

describe('Phase 8: Psychiatric guidelines, 100% linked KPIs, committees & 14-pack NA profile', () => {
  it('all 17 psychiatric measures have completed evaluation criteria notes', () => {
    const r = query(`
      SELECT COUNT(*) AS c FROM accreditation_sections
      WHERE level_type='measure' AND detail_text LIKE '%ملاک ارزیابی و شواهد مورد انتظار:%'
    `).rows[0];
    assert.equal(r.c, 17);
  });

  it('100% of active KPIs are linked to Gen6 axes and bridge report succeeds', () => {
    const unlinked = query("SELECT COUNT(*) AS c FROM hospital_kpis WHERE is_active=1 AND (linked_axis_code IS NULL OR linked_axis_code='')").rows[0];
    assert.equal(unlinked.c, 0);
    const rep = kpiCommitteeBridge.getKpiCommitteeAccreditationReport(HOSPITAL_ID, YEAR);
    assert.ok(rep.kpi_summary.total_active >= 100);
    assert.ok(rep.committee_summary.total >= 20);
  });

  it('service profile returns all 14 specialty packs', () => {
    const prof = kpiCommitteeBridge.getServiceProfile(HOSPITAL_ID, YEAR);
    assert.equal(prof.total_packs, 14);
    assert.equal(prof.packs.length, 14);
  });
});

describe('Phase 9: Frontend bundles, media cleanup, routes & 7-sheet Audit Day Excel', () => {
  it('5MB background video is removed and frontend bundles build & validate cleanly', () => {
    const mp4Path = path.resolve(__dirname, '../public/bg/heritage-teal.mp4');
    assert.equal(fs.existsSync(mp4Path), false, 'heritage-teal.mp4 should be deleted');
    const manifest = frontendBundler.ensureBundles();
    assert.equal(manifest.file_count, 116);
    assert.ok(manifest.hashes.css && manifest.hashes.modules && manifest.hashes.app);
    const html = fs.readFileSync(path.resolve(__dirname, '../public/index.html'), 'utf8');
    assert.ok(html.includes('__CSS_HASH__') && html.includes('__MOD_HASH__') && html.includes('__APP_HASH__'));
  });

  it('accreditation and export Express routers load cleanly without runtime errors', () => {
    const accRouter = require('../src/modules/accreditation');
    const expRouter = require('../src/routes/export');
    assert.equal(typeof accRouter, 'function');
    assert.equal(typeof expRouter, 'function');
  });

  it('buildMultiSheetXlsx generates a valid multi-sheet XLSX buffer', async () => {
    const buf = await buildMultiSheetXlsx([
      { sheetName: '۱-خلاصه', title: 'تست', columns: [{ header: 'شاخص', key: 'k' }], rows: [{ k: 'مقدار' }] },
      { sheetName: '۲-محورها', title: 'محور', columns: [{ header: 'کد', key: 'c' }], rows: [{ c: 'الف-1' }] },
    ]);
    assert.ok(buf && buf.length > 3000);
    assert.equal(buf[0], 0x50); // 'P'
    assert.equal(buf[1], 0x4b); // 'K' (ZIP/XLSX magic)
  });
});

describe('Phase 10: Beginner-to-Audit Academy, 26-role guides, Glossary, Quiz & DB Learning Sync', () => {
  it('learning progress & academy state tables exist in SQLite', () => {
    const t1 = query("SELECT name FROM sqlite_master WHERE type='table' AND name='user_learning_progress'").rows;
    const t2 = query("SELECT name FROM sqlite_master WHERE type='table' AND name='user_academy_state'").rows;
    assert.equal(t1.length, 1);
    assert.equal(t2.length, 1);
  });

  it('assistant explain_rule covers Gen6 beginner glossary (CAPA, SOP, NA, FMEA, SBAR, 5 advantages)', async () => {
    const { TOOLS, GEN6_KNOWLEDGE_RULES } = require('../src/modules/assistant/assistant.tools');
    assert.ok(GEN6_KNOWLEDGE_RULES.length >= 16);
    for (const q of ['CAPA چیست', 'SOP یعنی چه', 'NA چیه', 'FMEA چیست', '۵ مزیت', 'ارزیاب در روز ممیزی']) {
      const r = await TOOLS.explain_rule({ topic: q });
      assert.equal(r.matched, true, `Expected explain_rule match for: ${q}`);
      assert.ok(r.explanation.length > 40);
    }
  });

  it('ROLE_GUIDES covers every active role in the roles table (zero fallback to _default)', () => {
    const roles = query('SELECT code FROM roles').rows.map((r) => r.code);
    const src = fs.readFileSync(path.resolve(__dirname, '../public/js/views/users/users-management.js'), 'utf8');
    const missing = roles.filter((code) => {
      const keyRx = new RegExp(`(^|\\n)\\s*${code}\\s*:\\s*\\{`);
      const aliasRx = new RegExp(`ROLE_GUIDES\\.${code}\\s*=`);
      return !keyRx.test(src) && !aliasRx.test(src);
    });
    assert.deepEqual(missing, [], `Roles missing dedicated ROLE_GUIDES entry: ${missing.join(', ')}`);
  });

  it('academy-guide.js defines 6 basics lessons, 36 glossary terms & 10 auditor quiz scenarios', () => {
    const vm = require('vm');
    const code = fs.readFileSync(path.resolve(__dirname, '../public/js/views/accreditation/academy-guide.js'), 'utf8');
    const sandbox = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, document: { getElementById: () => null } };
    sandbox.window = sandbox;
    vm.runInNewContext(code, sandbox);
    assert.ok(sandbox.SynapseAcademy);
    assert.equal(sandbox.SynapseAcademy.ACADEMY_BASICS.length, 6);
    assert.ok(sandbox.SynapseAcademy.ACADEMY_GLOSSARY.length >= 35);
    assert.equal(sandbox.SynapseAcademy.AUDITOR_QUIZ.length, 10);
  });

  it('operational roles have expected accreditation tree permissions (Phase 10.1)', () => {
    const check = (code, perm) => {
      const r = query('SELECT permissions FROM roles WHERE code = ?', [code]).rows[0];
      assert.ok(r, `role ${code} must exist`);
      const list = JSON.parse(r.permissions || '[]');
      assert.ok(list.includes(perm), `role ${code} must include ${perm}`);
    };
    check('social_worker', 'edit_measure_status');
    check('it_manager', 'edit_measure_status');
    check('logistics_manager', 'edit_measure_status');
    check('nursing_office_assistant', 'view_measure_status_readonly');
    check('head_nurse', 'view_measure_status_readonly');
  });
});
