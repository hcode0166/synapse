(function () {
  'use strict';

  function faNum(n) {
    if (typeof fa === 'function') return fa(n);
    return String(n == null ? '' : n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function escHtml(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function showMsg(msg, isErr) {
    if (typeof toast === 'function') toast(msg, !!isErr);
    else alert(msg);
  }

  function getCurTheme() {
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  function updateThemeFab() {
    var btn = document.getElementById('synThemeFab');
    if (!btn) return;
    var isLight = getCurTheme() === 'light';
    btn.innerHTML = isLight ? '🌙 حالت تیره' : '☀️ تم روشن کلینیکی';
    btn.title = isLight ? 'تغییر به نمای تیره' : 'تغییر به نمای روشن کلینیکی (مناسب پرژکتور و کار روزمره)';
  }

  window.toggleSynapseTheme = function () {
    var next = getCurTheme() === 'light' ? 'dark' : 'light';
    if (typeof applyTheme === 'function') applyTheme(next, true);
    else {
      document.documentElement.setAttribute('data-theme', next);
      try {
        var s = JSON.parse(localStorage.getItem('p_visual_prefs') || '{}');
        s.theme = next;
        localStorage.setItem('p_visual_prefs', JSON.stringify(s));
      } catch (e) {}
    }
    updateThemeFab();
  };

  function ensureThemeFab() {
    if (document.getElementById('synThemeFab')) { updateThemeFab(); return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'synThemeFab';
    b.className = 'syn-theme-fab';
    b.addEventListener('click', window.toggleSynapseTheme);
    document.body.appendChild(b);
    updateThemeFab();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureThemeFab);
  else ensureThemeFab();

  window.quickDemoEnter = async function (roleCode, btnEl) {
    var origHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.style.opacity = '0.7'; btnEl.innerHTML = '<b>در حال ورود سریع…</b><span>لطفاً صبر کنید</span>'; }
    try {
      var hRes = await API.publicHospitals();
      var hosps = (hRes && hRes.hospitals) || [];
      if (!hosps.length) throw new Error('مرکز درمانی فعالی یافت نشد');
      var hid = hosps[0].id;
      try { localStorage.setItem('p_last_hospital', hid); } catch (e) {}

      var rRes = await API.hospitalRoles(hid);
      var roles = (rRes && rRes.roles) || [];
      // بدون جایگزین خاموش: اگر سمت خواسته‌شده کاربر ندارد، ورود با سمت دیگر
      // (مثلاً مدیر داخلی) هویت و دسترسی اشتباه می‌دهد؛ خطا نشان داده می‌شود.
      var target = roles.find(function (r) { return r.role_code === roleCode && r.users && r.users.length; });
      if (!target) throw new Error('کاربر نمونه برای این سمت یافت نشد');

      var userId = target.users[0].id;
      var loginRes = await API.roleLogin(userId);
      S.user = loginRes.user;
      await enterApp();
      if (window.RbacGuard) RbacGuard.sync();
    } catch (err) {
      showMsg(err.message || 'خطا در ورود سریع', true);
      if (btnEl) { btnEl.disabled = false; btnEl.style.opacity = ''; btnEl.innerHTML = origHtml; }
    }
  };

  var _lastReport = null;
  var _scoreMode = 'self';
  var _simState = { target_rank: 'excellent', selected: {}, extra_advantages: 0, resolve_regulatory: false, data: null };

  window.loadGen6ExecutivePanel = async function (mode) {
    var box = document.getElementById('gen6ExecPanel');
    if (!box) return;
    if (mode) _scoreMode = mode;
    try {
      var data = await API.readinessReport(_scoreMode);
      if (!data || !data.scoring) { box.style.display = 'none'; return; }
      _lastReport = data;
      renderGen6Panel(box, data);
    } catch (e) { box.style.display = 'none'; }
  };

  window.switchGen6ScoreMode = function (mode) {
    _scoreMode = ['self', 'internal', 'external'].includes(mode) ? mode : 'self';
    window.loadGen6ExecutivePanel(_scoreMode);
  };

  function barClass(pct) { return pct >= 80 ? '' : (pct >= 70 ? 'warn' : 'crit'); }

  function renderGen6Panel(box, d) {
    var sc = d.scoring || {};
    var ov = d.overall || {};
    var ps = d.patient_safety || {};
    var pr = d.predicted_rank || { title_fa: 'در حال بررسی' };
    var rr = d.raw_rank || pr;
    var nr = d.next_rank || null;
    var gov = d.governance || { advantages_approved: 0, advantages_required: 5, active_regulatory_count: 0 };
    var scope = d.hospital_scope || 'general';
    var blocking = d.blocking_axes || [];
    var blockers = d.blockers || [];
    var critAxes = (blocking.length ? blocking : (d.critical_axes || []).slice(0, 4));
    var levels = d.levels || [];
    var sumC = d.summary_counts || {};

    var nextHint = nr
      ? (blockers.length ? ('موانع ارتقاء به «' + nr.title_fa + '»: ' + blockers.slice(0, 2).join(' · ')) : ('فاصله تا درجه «' + nr.title_fa + '»: ' + faNum(d.score_gap_to_next) + '٪'))
      : 'بالاترین درجه رسمی اعتباربخشی نسل ششم کسب شده است';

    var rawDiffHint = (rr && pr && rr.code !== pr.code)
      ? '<span class="gen6-raw-pill" title="رتبه صرفاً بر اساس نمره عددی (قبل از اعمال کف محور، ۵ مزیت و سوابق نظارتی)">نمره عددی: ' + escHtml(rr.title_fa) + '</span>'
      : '';
    var rankExplainHtml = (rr && pr && rr.code !== pr.code)
      ? '<div style="margin-top:4px;font-size:11.5px;color:#b45309;line-height:1.6">نمره عددی معادل «' + escHtml(rr.title_fa) + '» است، اما رتبه رسمی واجدشرایط به‌دلیل ' + escHtml(blockers.length ? blockers.slice(0, 2).join(' و ') : 'شروط حاکمیتی/کف محور') + ' در سطح «' + escHtml(pr.title_fa) + '» قرار دارد.</div>'
      : '';

    var axesHtml = critAxes.map(function (ax) {
      var pct = ax.weighted_pct != null ? ax.weighted_pct : 0;
      var secCode = String(ax.code || '').split('-')[0];
      return '<div class="gen6-axis-row" onclick="openSection(\'' + escHtml(secCode) + '\')" title="مشاهده سنجه‌های این محور">' +
        '<span class="gen6-axis-code">' + escHtml(ax.code) + '</span>' +
        '<span class="gen6-axis-name">' + escHtml(ax.title) + '</span>' +
        '<span class="gen6-bar-track"><span class="gen6-bar-fill ' + barClass(pct) + '" style="width:' + Math.min(100, Math.max(0, pct)) + '%"></span></span>' +
        '<span class="gen6-axis-pct">' + faNum(pct) + '٪</span>' +
      '</div>';
    }).join('');

    var levelsHtml = levels.map(function (lv) {
      return '<div class="gen6-axis-row" style="cursor:default">' +
        '<span class="gen6-axis-name" style="font-weight:700">' + escHtml(lv.label) + ' <small style="color:var(--td);font-weight:500">(' + faNum(lv.full_compliant) + ' از ' + faNum(lv.total) + ')</small></span>' +
        '<span class="gen6-bar-track"><span class="gen6-bar-fill ' + barClass(lv.weighted_pct) + '" style="width:' + Math.min(100, Math.max(0, lv.weighted_pct)) + '%"></span></span>' +
        '<span class="gen6-axis-pct">' + faNum(lv.weighted_pct) + '٪</span>' +
      '</div>';
    }).join('');

    var advOk = (gov.advantages_approved || 0) >= 5;
    var regOk = (gov.active_regulatory_count || 0) === 0;
    var modeLabelMap = { self: 'خودارزیابی', internal: 'ارزیابی داخلی دانشگاه', external: 'ارزیابی بیرونی وزارت' };
    var curMode = d.score_mode || _scoreMode || 'self';

    box.innerHTML =
      '<div class="gen6-exec-wrap">' +
        '<div class="gen6-exec-top">' +
          '<div>' +
            '<div class="gen6-exec-title">🏆 کارنامه اجرایی آمادگی اعتباربخشی — ویرایش ششم (' + faNum(d.year || 1405) + ') · <small style="color:#0d9488">' + escHtml(modeLabelMap[curMode] || 'خودارزیابی') + '</small></div>' +
            '<div class="gen6-exec-sub">محاسبه دقیق وزنی (۱ / ۱.۵ / ۲) + کف ۱۸ محور + ۵ مزیت منحصر‌به‌فرد + سوابق نظارتی · ' + faNum(ov.total || 378) + ' سنجه قابل ارزیابی</div>' +
          '</div>' +
          '<div class="gen6-exec-actions">' +
            '<div class="gen6-scope-pill" role="group" aria-label="لایه ارزیابی">' +
              '<button type="button" class="gen6-scope-btn' + (curMode === 'self' ? ' active' : '') + '" onclick="switchGen6ScoreMode(\'self\')">خودارزیابی</button>' +
              '<button type="button" class="gen6-scope-btn' + (curMode === 'internal' ? ' active' : '') + '" onclick="switchGen6ScoreMode(\'internal\')">داخلی</button>' +
              '<button type="button" class="gen6-scope-btn' + (curMode === 'external' ? ' active' : '') + '" onclick="switchGen6ScoreMode(\'external\')">بیرونی</button>' +
            '</div>' +
            '<div class="gen6-scope-pill" role="group" aria-label="نوع بیمارستان">' +
              '<button type="button" class="gen6-scope-btn' + (scope === 'general' ? ' active' : '') + '" onclick="switchGen6HospitalScope(\'general\')">عمومی (' + faNum(378) + ')</button>' +
              '<button type="button" class="gen6-scope-btn' + (scope === 'psychiatric' ? ' active' : '') + '" onclick="switchGen6HospitalScope(\'psychiatric\')">روان‌پزشکی (' + faNum(395) + ')</button>' +
            '</div>' +
            '<button type="button" class="gen6-tool-btn" title="مقایسه نمره خودارزیابی بخش‌ها با ممیزی داخلی و ارزیابی بیرونی و کشف سنجه‌های بدون فایل شاهد" onclick="openGen6ThreeLayerModal()">📊 تطبیق ۳ لایه و شواهد</button>' +
            '<button type="button" class="gen6-tool-btn" title="پایش ۱۲۱ سنجه ایمنی بیمار (★) با داده‌های زنده بخش‌ها و کنترل تاریخ بازنگری خط‌مشی‌ها و SOPها" onclick="openGen6SafetySopModal(\'safety\')">🛡️ ایمنی بیمار و SOP</button>' +
            '<button type="button" class="gen6-tool-btn" title="شاخص‌های عملکردی (KPI) خارج از حد هدف و وضعیت جلسات و مصوبات معوق کمیته‌های بیمارستانی" onclick="openGen6KpiCommModal(\'kpi\')">📈 شاخص‌ها و کمیته‌ها</button>' +
            '<button type="button" class="gen6-tool-btn" title="انتخاب خدماتی که در بیمارستان شما وجود ندارد (مثل روان‌پزشکی یا رادیوتراپی) تا به‌صورت خودکار غیرقابل ارزیابی (NA) شوند" onclick="openGen6ServiceProfileModal()">🏥 پروفایل خدمات (NA)</button>' +
            '<button type="button" class="gen6-tool-btn" title="فهرست سنجه‌های ناقص به ترتیب اثر روی امتیاز و ساخت خودکار اقدام اصلاحی (CAPA) با یک کلیک" onclick="openGen6GapCapaModal()">🎯 تحلیل شکاف و CAPA</button>' +
            '<button type="button" class="gen6-tool-btn" title="شبیه‌سازی اینکه با تکمیل کدام سنجه‌ها یا ۵ مزیت، درجه بیمارستان سریع‌تر ارتقا پیدا می‌کند" onclick="openGen6SimulatorModal()">🚀 شبیه‌ساز رتبه</button>' +
            '<button type="button" class="gen6-tool-btn" title="دانلود فایل اکسل جامع ۷ شیت آماده تحویل به تیم ارزیاب وزارت بهداشت در روز ممیزی" onclick="downloadGen6AuditPackage(this)">📦 اکسل روز ممیزی</button>' +
            '<button type="button" class="gen6-tool-btn" title="راهنمای ساده برای تازه‌کارها: الفبای ۵ دقیقه‌ای اعتباربخشی و واژه‌نامه ۳۶ اصطلاح (CAPA، SOP، NA، FMEA و...)" onclick="if(typeof openQuickGlossaryModal===\'function\') openQuickGlossaryModal(\'glossary\'); else go(\'learn\')">🎓 راهنما و واژه‌نامه</button>' +
            '<button type="button" class="gen6-print-btn" title="چاپ کارنامه خلاصه مدیریتی برای ارائه به ریاست و هیئت‌مدیره" onclick="printGen6BoardReport()">🖨️ گزارش هیئت‌مدیره</button>' +
          '</div>' +
        '</div>' +
        '<div class="gen6-kpi-grid">' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">رتبه رسمی واجدشرایط ' + rawDiffHint + '</span><span class="gen6-rank-badge">🏅 ' + escHtml(pr.title_fa) + '</span><span class="gen6-kpi-hint">' + escHtml(nextHint) + '</span>' + rankExplainHtml + '</div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">امتیاز وزنی کل (نسل ۶)</span><span class="gen6-kpi-val" style="color:#0f3b66">' + faNum(sc.weighted_pct) + '٪</span><span class="gen6-kpi-hint">' + faNum(sc.earned_weight) + ' از ' + faNum(sc.total_weight) + ' امتیاز · کف محور: ' + faNum(sc.min_axis_pct) + '٪</span></div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">انطباق ایمنی بیمار (' + faNum(ps.total || 0) + ' سنجه)</span><span class="gen6-kpi-val" style="color:' + (ps.weighted_pct >= 80 ? '#059669' : '#d97706') + '">' + faNum(ps.weighted_pct) + '٪</span><span class="gen6-kpi-hint">' + faNum(ps.critical_count || 0) + ' سنجه ایمنی در وضعیت عدم‌انطباق</span></div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">پرونده شواهد و اقدامات اصلاحی</span><span class="gen6-kpi-val" style="color:#0d9488">' + faNum(sumC.evidence_files || 0) + ' <small style="font-size:13px;font-weight:700">شاهد</small></span><span class="gen6-kpi-hint">' + faNum(sumC.open_corrective_actions || 0) + ' اقدام اصلاحی فعال در حال پیگیری</span></div>' +
        '</div>' +
        '<div class="gen6-gov-strip" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
          '<div class="gen6-gov-card ' + (advOk ? 'ok' : 'warn') + '" onclick="openGen6GovernanceModal(\'advantages\')">' +
            '<div><b>✨ مزیت‌های منحصر‌به‌فرد</b><span>' + faNum(gov.advantages_approved || 0) + ' از ' + faNum(gov.advantages_required || 5) + ' مورد تأییدشده' + (advOk ? ' — تکمیل' : '') + '</span></div>' +
            '<span class="gen6-gov-cta">مدیریت ◀</span>' +
          '</div>' +
          '<div class="gen6-gov-card ' + (regOk ? 'ok' : 'crit') + '" onclick="openGen6GovernanceModal(\'regulatory\')">' +
            '<div><b>⚖️ سوابق نظارتی مؤثر</b><span>' + (regOk ? 'پاک — بدون سابقه مؤثر فعال' : (faNum(gov.active_regulatory_count) + ' مورد فعال (تنزل ' + faNum(d.penalty_applied || 1) + ' پله)')) + '</span></div>' +
            '<span class="gen6-gov-cta">بررسی ◀</span>' +
          '</div>' +
          '<div class="gen6-gov-card ' + ((sumC.sop_expired || 0) > 0 ? 'crit' : ((sumC.sop_due_30d || 0) > 0 ? 'warn' : 'ok')) + '" onclick="openGen6SafetySopModal(\'sop\')">' +
            '<div><b>📜 اعتبار بازنگری خط‌مشی/SOP</b><span>' +
              ((sumC.sop_expired || 0) > 0 ? (faNum(sumC.sop_expired) + ' منقضی · ') : '') +
              ((sumC.sop_due_30d || 0) > 0 ? (faNum(sumC.sop_due_30d) + ' سررسید ۳۰ روز') : 'بدون سند منقضی') +
              ((sumC.sop_unscheduled || 0) > 0 ? (' · ' + faNum(sumC.sop_unscheduled) + ' بدون تاریخ') : '') +
            '</span></div>' +
            '<span class="gen6-gov-cta">پایش ◀</span>' +
          '</div>' +
        '</div>' +
        '<div class="gen6-exec-body">' +
          '<div class="gen6-panel"><h4 class="gen6-panel-h"><span>🎯 ' + (blocking.length ? ('محورهای مانع ارتقاء به درجه «' + escHtml(nr.title_fa) + '»') : 'محورهای با اولویت بهبود') + '</span><small style="color:var(--td);font-weight:600">کلیک برای باز کردن محور</small></h4>' + axesHtml + '</div>' +
          '<div class="gen6-panel"><h4 class="gen6-panel-h"><span>📊 عملکرد به تفکیک سطوح سه‌گانه نسل ششم</span></h4>' + levelsHtml + '</div>' +
        '</div>' +
      '</div>';
  }

  function ensureModal(id) {
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = 'gen6-modal-backdrop';
      el.addEventListener('click', function (ev) { if (ev.target === el) el.remove(); });
      document.body.appendChild(el);
    }
    return el;
  }

  /* ===== مودال مدیریت ۵ مزیت منحصر‌به‌فرد و سوابق نظارتی ===== */
  window.openGen6GovernanceModal = async function (tab) {
    var modal = ensureModal('gen6GovModal');
    modal.innerHTML = '<div class="gen6-modal"><div class="gen6-modal-h"><b>در حال بارگذاری اطلاعات حاکمیتی نسل ششم…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var gov = await API.gen6Governance();
      renderGovModal(modal, gov, tab || 'advantages');
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت اطلاعات حاکمیتی', true);
    }
  };

  function renderGovModal(modal, gov, activeTab) {
    var cats = gov.categories || {};
    var advList = gov.advantages || [];
    var regList = gov.regulatory || [];
    var statusFa = { draft: 'پیش‌نویس', submitted: 'ارسال‌شده', approved: 'تأییدشده', rejected: 'ردشده', active: 'فعال (مؤثر)', resolved: 'مختومه/رفع‌شده', dismissed: 'بایگانی' };

    var advRows = advList.length ? advList.map(function (a) {
      var isAppr = a.status === 'approved';
      return '<div class="gen6-item-row">' +
        '<div class="gen6-item-main">' +
          '<b>' + escHtml(a.title) + '</b>' +
          '<div class="gen6-item-meta"><span class="gen6-tag ' + (isAppr ? 'ok' : 'warn') + '">' + escHtml(statusFa[a.status] || a.status) + '</span><span>' + escHtml(cats[a.category] || a.category) + '</span>' + (a.impact_metric ? ('<span>📈 ' + escHtml(a.impact_metric) + '</span>') : '') + '</div>' +
          (a.evidence_ref ? ('<div class="gen6-item-sub">مستند: ' + escHtml(a.evidence_ref) + '</div>') : '') +
        '</div>' +
        '<div class="gen6-item-acts">' +
          '<button type="button" class="gen6-mini-btn" onclick="toggleGen6AdvStatus(\'' + escHtml(a.id) + '\',\'' + (isAppr ? 'submitted' : 'approved') + '\')">' + (isAppr ? 'لغو تأیید' : '✓ تأیید') + '</button>' +
          '<button type="button" class="gen6-mini-btn danger" onclick="deleteGen6Adv(\'' + escHtml(a.id) + '\')">حذف</button>' +
        '</div>' +
      '</div>';
    }).join('') : '<div class="gen6-empty">هنوز مزیت منحصر‌به‌فردی برای این سال ثبت نشده است.</div>';

    var regRows = regList.length ? regList.map(function (r) {
      var isAct = r.status === 'active';
      return '<div class="gen6-item-row">' +
        '<div class="gen6-item-main">' +
          '<b>' + escHtml(r.title) + '</b>' +
          '<div class="gen6-item-meta"><span class="gen6-tag ' + (isAct ? 'crit' : 'ok') + '">' + escHtml(statusFa[r.status] || r.status) + '</span><span>مرجع: ' + escHtml(r.authority) + '</span><span>تنزل: ' + faNum(r.rank_penalty || 0) + ' پله</span></div>' +
          (r.resolution_note ? ('<div class="gen6-item-sub">شرح رفع/پیگیری: ' + escHtml(r.resolution_note) + '</div>') : '') +
        '</div>' +
        '<div class="gen6-item-acts">' +
          '<button type="button" class="gen6-mini-btn" onclick="toggleGen6RegStatus(\'' + escHtml(r.id) + '\',\'' + (isAct ? 'resolved' : 'active') + '\')">' + (isAct ? '✓ رفع شد' : 'بازگشایی') + '</button>' +
          '<button type="button" class="gen6-mini-btn danger" onclick="deleteGen6Reg(\'' + escHtml(r.id) + '\')">حذف</button>' +
        '</div>' +
      '</div>';
    }).join('') : '<div class="gen6-empty">هیچ سابقه نظارتی ثبت نشده است (وضعیت نظارتی مرکز پاک است).</div>';

    var catOpts = Object.keys(cats).map(function (k) { return '<option value="' + escHtml(k) + '">' + escHtml(cats[k]) + '</option>'; }).join('');

    var bodyHtml = activeTab === 'advantages'
      ? '<div class="gen6-summary-bar">تأییدشده: <b>' + faNum(gov.advantages_approved || 0) + '</b> از <b>۵</b> مورد الزامی برای درجات عالی و برتر</div>' +
        '<form class="gen6-inline-form" onsubmit="submitGen6AdvForm(event)">' +
          '<input name="title" required placeholder="عنوان مزیت منحصر‌به‌فرد (مثلاً: مرکز جراحی کم‌تهاجمی هوشمند)" />' +
          '<div class="gen6-form-row">' +
            '<select name="category">' + catOpts + '</select>' +
            '<select name="status"><option value="approved">تأییدشده</option><option value="submitted">در انتظار بررسی</option><option value="draft">پیش‌نویس</option></select>' +
          '</div>' +
          '<div class="gen6-form-row">' +
            '<input name="impact_metric" placeholder="دستاورد کمی (مثلاً: کاهش ۲۵٪ زمان انتظار)" />' +
            '<input name="evidence_ref" placeholder="شماره مستند / مصوبه / گواهی" />' +
          '</div>' +
          '<button type="submit" class="gen6-primary-btn">+ ثبت مزیت جدید</button>' +
        '</form>' +
        '<div class="gen6-items-list">' + advRows + '</div>'
      : '<div class="gen6-summary-bar">سوابق مؤثر فعال: <b>' + faNum(gov.active_regulatory_count || 0) + '</b> مورد (مجموع تنزل فعال: <b>' + faNum(gov.total_rank_penalty || 0) + '</b> پله)</div>' +
        '<form class="gen6-inline-form" onsubmit="submitGen6RegForm(event)">' +
          '<input name="title" required placeholder="شرح سابقه / تذکر نظارتی (مثلاً: اخطار کتبی معاونت درمان)" />' +
          '<div class="gen6-form-row">' +
            '<input name="authority" value="معاونت درمان دانشگاه" placeholder="مرجع صادرکننده" />' +
            '<select name="severity"><option value="effective">مؤثر (تنزل ۱ پله)</option><option value="critical">بحرانی (تنزل ۲ پله)</option><option value="minor">جزئی (بدون تنزل)</option></select>' +
          '</div>' +
          '<button type="submit" class="gen6-primary-btn">+ ثبت سابقه نظارتی</button>' +
        '</form>' +
        '<div class="gen6-items-list">' + regRows + '</div>';

    modal.innerHTML =
      '<div class="gen6-modal">' +
        '<div class="gen6-modal-h">' +
          '<b>🏛️ شروط حاکمیتی اعتباربخشی نسل ششم</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-tabs">' +
          '<button type="button" class="' + (activeTab === 'advantages' ? 'active' : '') + '" onclick="openGen6GovernanceModal(\'advantages\')">✨ ۵ مزیت منحصر‌به‌فرد (' + faNum(gov.advantages_approved || 0) + '/۵)</button>' +
          '<button type="button" class="' + (activeTab === 'regulatory' ? 'active' : '') + '" onclick="openGen6GovernanceModal(\'regulatory\')">⚖️ سوابق نظارتی مؤثر (' + faNum(gov.active_regulatory_count || 0) + ')</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' + bodyHtml + '</div>' +
      '</div>';
  }

  function refreshFromResponse(res) {
    if (res && res.report) {
      _lastReport = Object.assign({}, _lastReport || {}, res.report);
      var box = document.getElementById('gen6ExecPanel');
      if (box) renderGen6Panel(box, _lastReport);
    }
  }

  window.submitGen6AdvForm = async function (ev) {
    ev.preventDefault();
    var fd = new FormData(ev.target);
    try {
      var res = await API.gen6CreateAdvantage({
        title: fd.get('title'), category: fd.get('category'), status: fd.get('status'),
        impact_metric: fd.get('impact_metric'), evidence_ref: fd.get('evidence_ref'),
      });
      refreshFromResponse(res);
      showMsg('مزیت منحصر‌به‌فرد ثبت شد');
      openGen6GovernanceModal('advantages');
    } catch (e) { showMsg(e.message || 'خطا در ثبت مزیت', true); }
  };

  window.toggleGen6AdvStatus = async function (id, nextStatus) {
    try {
      var res = await API.gen6UpdateAdvantage(id, { status: nextStatus });
      refreshFromResponse(res);
      openGen6GovernanceModal('advantages');
    } catch (e) { showMsg(e.message || 'خطا در تغییر وضعیت', true); }
  };

  window.deleteGen6Adv = async function (id) {
    try {
      var res = await API.gen6DeleteAdvantage(id);
      refreshFromResponse(res);
      openGen6GovernanceModal('advantages');
    } catch (e) { showMsg(e.message || 'خطا در حذف مزیت', true); }
  };

  window.submitGen6RegForm = async function (ev) {
    ev.preventDefault();
    var fd = new FormData(ev.target);
    var sev = fd.get('severity');
    try {
      var res = await API.gen6CreateRegulatory({
        title: fd.get('title'), authority: fd.get('authority'), severity: sev,
        rank_penalty: sev === 'critical' ? 2 : (sev === 'effective' ? 1 : 0), status: 'active',
      });
      refreshFromResponse(res);
      showMsg('سابقه نظارتی ثبت شد');
      openGen6GovernanceModal('regulatory');
    } catch (e) { showMsg(e.message || 'خطا در ثبت سابقه', true); }
  };

  window.toggleGen6RegStatus = async function (id, nextStatus) {
    try {
      var res = await API.gen6UpdateRegulatory(id, { status: nextStatus });
      refreshFromResponse(res);
      openGen6GovernanceModal('regulatory');
    } catch (e) { showMsg(e.message || 'خطا در تغییر وضعیت', true); }
  };

  window.deleteGen6Reg = async function (id) {
    try {
      var res = await API.gen6DeleteRegulatory(id);
      refreshFromResponse(res);
      openGen6GovernanceModal('regulatory');
    } catch (e) { showMsg(e.message || 'خطا در حذف رکورد', true); }
  };

  /* ===== مودال گزارش تطبیق ۳ لایه ارزیابی و ممیزی شواهد ایمنی (Phase 4) ===== */
  window.openGen6ThreeLayerModal = async function () {
    var modal = ensureModal('gen6ThreeLayerModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>📊 در حال تحلیل مقایسه ۳ لایه ارزیابی و شواهد…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var d = await API.threeLayerSummary();
      renderThreeLayerModal(modal, d);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت گزارش تطبیق ۳ لایه', true);
    }
  };

  function renderThreeLayerModal(modal, d) {
    var L = d.layers || {};
    var drift = d.audit_drift || {};
    var evA = d.evidence_audit || {};
    var stP = d.steps_progress || {};
    var stFa = { full_compliant: 'انطباق کامل', partial: 'انطباق نسبی', non_compliant: 'عدم انطباق', not_reviewed: 'بررسی‌نشده', not_applicable: 'غیرقابل ارزیابی' };

    var layerCards = ['self', 'internal', 'external'].map(function (k) {
      var x = L[k] || {};
      return '<div class="gen6-sim-box">' +
        '<small>' + escHtml(x.label || k) + '</small>' +
        '<b>' + faNum(x.weighted_pct || 0) + '٪ <small style="display:inline;color:#0d9488">(' + escHtml((x.rank && x.rank.title_fa) || '—') + ')</small></b>' +
        '<span>ایمنی بیمار: ' + faNum(x.safety_pct || 0) + '٪ · کف محور: ' + faNum(x.min_axis_pct || 0) + '٪</span>' +
        '<div class="gen6-item-sub">ارزیابی‌شده: ' + faNum(x.scored_count || 0) + ' از ' + faNum(x.total_applicable || 0) + ' سنجه</div>' +
      '</div>';
    }).join('');

    var discRows = (drift.discrepancies || []).length
      ? (drift.discrepancies || []).map(function (g) {
          var isOver = g.direction === 'over';
          return '<div class="gen6-item-row">' +
            '<div class="gen6-item-main">' +
              '<b><span class="gen6-axis-code">' + escHtml(g.code) + '</span> ' + escHtml(g.statement) + '</b>' +
              '<div class="gen6-item-meta">' +
                '<span class="gen6-tag ' + (isOver ? 'crit' : 'ok') + '">' + (isOver ? 'خوداظهاری خوش‌بینانه‌تر از ارزیاب' : 'نمره ارزیاب بالاتر') + '</span>' +
                '<span>خودارزیابی: <b>' + escHtml(stFa[g.self_status] || g.self_status) + '</b></span>' +
                '<span>' + (g.review_kind === 'external' ? 'بیرونی' : 'داخلی') + ': <b>' + escHtml(stFa[g.review_status] || g.review_status) + '</b></span>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div class="gen6-empty">اختلافی بین خودارزیابی و نمره ارزیابان ثبت نشده است (برای مقایسه، نمره داخلی/بیرونی را روی کارت سنجه‌ها وارد کنید).</div>';

    var evRows = (evA.safety_missing_list || []).length
      ? (evA.safety_missing_list || []).map(function (m) {
          var secCode = String(m.code || '').split('-')[0];
          return '<div class="gen6-item-row">' +
            '<div class="gen6-item-main">' +
              '<b><span class="gen6-axis-code">' + escHtml(m.code) + '</span> ' + escHtml(m.statement) + '</b>' +
              '<div class="gen6-item-meta"><span class="gen6-tag crit">★ ایمنی بیمار · فاقد فایل شاهد</span><span>وزن: ' + faNum(m.weight_multiplier || 1) + '</span></div>' +
            '</div>' +
            '<div class="gen6-item-acts"><button type="button" class="gen6-mini-btn" onclick="document.getElementById(\'gen6ThreeLayerModal\').remove(); openSection(\'' + escHtml(secCode) + '\')">ثبت شاهد ◀</button></div>' +
          '</div>';
        }).join('')
      : '<div class="gen6-empty">تمامی سنجه‌های ایمنی بیمار دارای انطباق کامل، مستند به فایل شاهد الکترونیکی هستند.</div>';

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>📊 تطبیق سه‌لایه ارزیابی، شواهد ایمنی بیمار و پیشرفت گام‌ها (' + faNum(d.year || 1405) + ')</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' +
          '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">' + layerCards + '</div>' +
          '<div class="gen6-summary-bar">' +
            'هم‌نظر با ارزیاب: <b>' + faNum(drift.agreed || 0) + '</b> · ' +
            'خوداظهاری بالاتر (ریسک کسر نمره): <b style="color:#dc2626">' + faNum(drift.over_claimed || 0) + '</b> · ' +
            'سنجه‌های ایمنی کامل بدون فایل شاهد: <b style="color:#d97706">' + faNum(evA.safety_without_evidence_count || 0) + '</b> (از کل ' + faNum(evA.full_without_evidence_count || 0) + ') · ' +
            'گام‌های اجرایی تیک‌خورده: <b>' + faNum(stP.completed_steps_count || 0) + '</b>' +
          '</div>' +
          '<div class="gen6-sim-h">⚖️ اختلاف‌های نمره‌دهی (خودارزیابی در برابر ممیز داخلی/بیرونی):</div>' +
          '<div class="gen6-items-list" style="max-height:190px;overflow-y:auto">' + discRows + '</div>' +
          '<div class="gen6-sim-h">📎 سنجه‌های ایمنی بیمار با ادعای «انطباق کامل» بدون فایل مدرک شاهد (اولویت بارگذاری):</div>' +
          '<div class="gen6-items-list" style="max-height:220px;overflow-y:auto">' + evRows + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ===== مودال پل شاخص‌های عملکردی (KPI) و کمیته‌های بیمارستانی (Phase 8) ===== */
  var _kpiCommState = { tab: 'kpi', data: null };

  window.openGen6KpiCommModal = async function (tab) {
    _kpiCommState.tab = tab || _kpiCommState.tab || 'kpi';
    var modal = ensureModal('gen6KpiCommModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>📈 در حال تحلیل شاخص‌های عملکردی و وضعیت کمیته‌ها…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      _kpiCommState.data = await API.kpiCommitteeBridge();
      renderKpiCommModal(modal);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت گزارش شاخص‌ها و کمیته‌ها', true);
    }
  };

  window.switchKpiCommTab = function (tab) {
    _kpiCommState.tab = tab;
    var modal = document.getElementById('gen6KpiCommModal');
    if (modal) renderKpiCommModal(modal);
  };

  function renderKpiCommModal(modal) {
    var d = _kpiCommState.data || {};
    var ks = d.kpi_summary || {};
    var cs = d.committee_summary || {};
    var tab = _kpiCommState.tab || 'kpi';
    var bodyHtml = '';

    if (tab === 'kpi') {
      var offRows = (d.off_target_kpis || []).slice(0, 50).map(function (k) {
        var secCode = String(k.axis_code || '').split('-')[0];
        return '<div class="gen6-item-row">' +
          '<div class="gen6-item-main">' +
            '<b><span class="gen6-axis-code">' + escHtml(k.axis_code) + '</span> ' + escHtml(k.title) + '</b>' +
            '<div class="gen6-item-meta">' +
              '<span class="gen6-tag ' + (k.status === 'critical' ? 'crit' : 'warn') + '">' + (k.status === 'critical' ? 'انحراف بحرانی' : 'نیازمند پایش') + '</span>' +
              (k.safety_related ? '<span class="gen6-tag crit">★ مرتبط با ایمنی</span>' : '') +
              '<span>مقدار فعلی: <b>' + faNum(k.latest_value) + ' ' + escHtml(k.unit) + '</b></span>' +
              '<span>حد هدف: <b>' + faNum(k.target_value) + '</b> (' + escHtml(k.desirability) + ')</span>' +
              (k.latest_period ? ('<span>دوره: ' + escHtml(k.latest_period) + '</span>') : '') +
            '</div>' +
          '</div>' +
          '<div class="gen6-item-acts"><button type="button" class="gen6-mini-btn" onclick="document.getElementById(\'gen6KpiCommModal\').remove(); openSection(\'' + escHtml(secCode) + '\')">محور ◀</button></div>' +
        '</div>';
      }).join('');

      bodyHtml =
        '<div class="gen6-summary-bar">' +
          'کل شاخص‌های فعال: <b>' + faNum(ks.total_active || 0) + '</b> · ' +
          'در محدوده هدف: <b style="color:#059669">' + faNum(ks.on_target || 0) + ' (' + faNum(ks.compliance_pct || 0) + '٪)</b> · ' +
          'انحراف بحرانی: <b style="color:#dc2626">' + faNum(ks.critical || 0) + '</b> · ' +
          'نیازمند پایش: <b style="color:#d97706">' + faNum(ks.warning || 0) + '</b>' +
        '</div>' +
        '<div class="gen6-sim-h">🚨 شاخص‌های خارج از حد هدف متصل به محورهای نسل ششم (اولویت با شاخص‌های ایمنی):</div>' +
        '<div class="gen6-items-list" style="max-height:360px;overflow-y:auto">' + (offRows || '<div class="gen6-empty">تمام شاخص‌های عملکردی در محدوده هدف قرار دارند.</div>') + '</div>';
    } else {
      var cRows = (d.committees || []).map(function (c) {
        var bCls = c.cadence_status === 'compliant' ? 'ok' : (c.cadence_status === 'overdue' ? 'warn' : 'crit');
        var bLbl = c.cadence_status === 'compliant' ? 'منظم' : (c.cadence_status === 'overdue' ? ('تاخیر (' + faNum(c.days_since_last) + ' روز)') : 'بدون صورت‌جلسه');
        return '<div class="gen6-item-row">' +
          '<div class="gen6-item-main">' +
            '<b>' + escHtml(c.name) + '</b>' +
            '<div class="gen6-item-meta">' +
              '<span class="gen6-tag ' + bCls + '">' + bLbl + '</span>' +
              '<span>تواتر: ' + escHtml(c.meeting_frequency) + '</span>' +
              '<span>صورت‌جلسات: <b>' + faNum(c.minutes_count) + '</b></span>' +
              '<span>محور: <b>' + escHtml((c.linked_axes || []).join('، ')) + '</b></span>' +
              (c.overdue_decisions > 0 ? ('<span class="gen6-tag crit">' + faNum(c.overdue_decisions) + ' مصوبه معوق</span>') : '') +
            '</div>' +
          '</div>' +
          '<div class="gen6-item-acts"><button type="button" class="gen6-mini-btn" onclick="document.getElementById(\'gen6KpiCommModal\').remove(); if(typeof go===\'function\') go(\'committees\')">کمیته‌ها ◀</button></div>' +
        '</div>';
      }).join('');

      bodyHtml =
        '<div class="gen6-summary-bar">' +
          'کل کمیته‌ها: <b>' + faNum(cs.total || 0) + '</b> · ' +
          'منظم: <b style="color:#059669">' + faNum(cs.compliant || 0) + '</b> · ' +
          'دارای تأخیر: <b style="color:#d97706">' + faNum(cs.overdue || 0) + '</b> · ' +
          'بدون جلسه ثبت‌شده: <b style="color:#dc2626">' + faNum(cs.never_held || 0) + '</b> · ' +
          'مصوبات معوق: <b style="color:#dc2626">' + faNum(cs.overdue_resolutions || 0) + '</b>' +
        '</div>' +
        '<div class="gen6-sim-h">🏛️ پایش نظم برگزاری ' + faNum(cs.total || (d.committees || []).length) + ' کمیته بیمارستانی و اتصال به محورهای نسل ششم:</div>' +
        '<div class="gen6-items-list" style="max-height:360px;overflow-y:auto">' + cRows + '</div>';
    }

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>📈 پیوند شاخص‌های عملکردی (KPI) و کمیته‌های بیمارستانی با اعتباربخشی نسل ششم</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-tabs">' +
          '<button type="button" class="' + (tab === 'kpi' ? 'active' : '') + '" onclick="switchKpiCommTab(\'kpi\')">📈 شاخص‌های خارج از هدف (' + faNum(ks.off_target_total || 0) + ')</button>' +
          '<button type="button" class="' + (tab === 'committees' ? 'active' : '') + '" onclick="switchKpiCommTab(\'committees\')">🏛️ وضعیت ' + faNum(cs.total || (d.committees || []).length) + ' کمیته و مصوبات (' + faNum((cs.overdue || 0) + (cs.never_held || 0)) + ' هشدار)</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' + bodyHtml + '</div>' +
      '</div>';
  }

  /* ===== مودال پروفایل خدمات تخصصی بیمارستان و NA هوشمند (Phase 8) ===== */
  var _srvProfileState = {};

  window.openGen6ServiceProfileModal = async function () {
    var modal = ensureModal('gen6SrvProfileModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>🏥 در حال بارگذاری پروفایل خدمات تخصصی بیمارستان…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var prof = await API.serviceProfile();
      _srvProfileState = {};
      (prof.packs || []).forEach(function (p) { _srvProfileState[p.key] = !!p.enabled; });
      renderServiceProfileModal(modal, prof);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت پروفایل خدمات', true);
    }
  };

  window.toggleSrvPackLocal = function (key, checked) {
    _srvProfileState[key] = !!checked;
    var row = document.getElementById('srvpack_' + key);
    if (row) row.classList.toggle('checked', !!checked);
  };

  window.saveGen6ServiceProfile = async function (btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'در حال اعمال و بازمحاسبه نمره…'; }
    try {
      var res = await API.saveServiceProfile(_srvProfileState);
      refreshFromResponse(res);
      if (typeof loadStatuses === 'function') { try { await loadStatuses(); } catch (e) {} }
      showMsg('پروفایل خدمات ذخیره شد · ' + faNum((res && res.marked_na) || 0) + ' سنجه غیرقابل ارزیابی و ' + faNum((res && res.restored_active) || 0) + ' سنجه فعال شد');
      var modal = document.getElementById('gen6SrvProfileModal');
      if (modal) modal.remove();
    } catch (e) {
      showMsg(e.message || 'ذخیره پروفایل خدمات نیاز به مجوز مدیریت دارد', true);
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '💾 اعمال پروفایل و بازمحاسبه نمره نسل ششم'; }
    }
  };

  function renderServiceProfileModal(modal, prof) {
    var packs = prof.packs || [];
    var rows = packs.map(function (p) {
      var on = !!_srvProfileState[p.key];
      return '<label id="srvpack_' + escHtml(p.key) + '" class="gen6-sim-row' + (on ? ' checked' : '') + '">' +
        '<input type="checkbox" ' + (on ? 'checked' : '') + ' onchange="toggleSrvPackLocal(\'' + escHtml(p.key) + '\', this.checked)" />' +
        '<span class="gen6-axis-code">' + escHtml(p.axis) + '</span>' +
        '<span class="gen6-sim-stmt"><b>' + escHtml(p.title) + '</b><br><small style="color:var(--td)">در صورت غیرفعال بودن: ' + escHtml(p.na_reason) + '</small></span>' +
        '<span class="gen6-tag ' + (on ? 'ok' : 'warn') + '">' + faNum(p.measures_count) + ' سنجه</span>' +
      '</label>';
    }).join('');

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>🏥 پروفایل خدمات تخصصی بیمارستان (مدیریت هوشمند غیرقابل ارزیابی / NA)</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' +
          '<div class="gen6-summary-bar">' +
            'تیکِ خدماتی که <b>در بیمارستان شما ارائه نمی‌شود</b> را بردارید تا سنجه‌های متناظر آن‌ها به‌صورت خودکار با دلیل رسمی قابل ممیزی در وضعیت «غیرقابل ارزیابی» قرار گرفته و از مخرج امتیاز نسل ششم خارج شوند.' +
          '</div>' +
          '<div class="gen6-sim-list" style="max-height:360px">' + rows + '</div>' +
          '<div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">' +
            '<button type="button" class="gen6-primary-btn" onclick="saveGen6ServiceProfile(this)">💾 اعمال پروفایل و بازمحاسبه نمره نسل ششم</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ===== مودال پایش زنده ۱۲۱ سنجه ایمنی بیمار و بازنگری خط‌مشی‌ها/SOP (Phase 7) ===== */
  var _safetySopState = { tab: 'safety', safetyData: null, sopData: null, sopFilter: 'due_30d' };

  window.openGen6SafetySopModal = async function (tab) {
    _safetySopState.tab = tab || _safetySopState.tab || 'safety';
    var modal = ensureModal('gen6SafetySopModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>🛡️ در حال دریافت سیگنال‌های زنده ایمنی بیمار و وضعیت بازنگری SOPها…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var res = await Promise.all([API.safetySignals(), API.sopReviewHealth()]);
      _safetySopState.safetyData = res[0];
      _safetySopState.sopData = res[1];
      if (_safetySopState.sopData && _safetySopState.sopData.summary) {
        var sm = _safetySopState.sopData.summary;
        if (sm.expired_count > 0) _safetySopState.sopFilter = 'expired';
        else if (sm.due_30d_count > 0) _safetySopState.sopFilter = 'due_30d';
        else _safetySopState.sopFilter = 'unscheduled';
      }
      renderSafetySopModal(modal);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت داده‌های ایمنی بیمار و SOP', true);
    }
  };

  window.switchSafetySopTab = function (tab) {
    _safetySopState.tab = tab;
    var modal = document.getElementById('gen6SafetySopModal');
    if (modal) renderSafetySopModal(modal);
  };

  window.setSopFilter = function (f) {
    _safetySopState.sopFilter = f;
    var modal = document.getElementById('gen6SafetySopModal');
    if (modal) renderSafetySopModal(modal);
  };

  window.renewSingleSop = async function (docId, btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'در حال ثبت…'; }
    try {
      var res = await API.renewSopReview(docId, { months: 12, activate_draft: true });
      if (res && res.health) _safetySopState.sopData = res.health;
      showMsg('بازنگری سند ثبت و اعتبار آن به مدت یک سال تمدید شد');
      var modal = document.getElementById('gen6SafetySopModal');
      if (modal) renderSafetySopModal(modal);
      window.loadGen6ExecutivePanel(_scoreMode);
    } catch (e) {
      showMsg(e.message || 'خطا در ثبت بازنگری سند', true);
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '✓ ثبت بازنگری (+۱ سال)'; }
    }
  };

  window.scheduleAllMissingSops = async function (btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'در حال زمان‌بندی…'; }
    try {
      var res = await API.scheduleMissingSops();
      if (res && res.health) _safetySopState.sopData = res.health;
      showMsg(faNum((res && res.updated_count) || 0) + ' سند بدون تاریخ، به تقویم بازنگری سالانه اضافه شد');
      var modal = document.getElementById('gen6SafetySopModal');
      if (modal) renderSafetySopModal(modal);
      window.loadGen6ExecutivePanel(_scoreMode);
    } catch (e) {
      showMsg(e.message || 'خطا در زمان‌بندی اسناد', true);
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '📅 زمان‌بندی خودکار اسناد بدون تاریخ'; }
    }
  };

  function renderSafetySopModal(modal) {
    var sd = _safetySopState.safetyData || {};
    var ss = sd.summary || {};
    var sop = _safetySopState.sopData || {};
    var sopS = sop.summary || {};
    var tab = _safetySopState.tab || 'safety';

    var bodyHtml = '';
    if (tab === 'safety') {
      var modCards = (sd.modules || []).map(function (m) {
        return '<div class="gen6-sim-box" style="padding:8px 10px;cursor:pointer" onclick="document.getElementById(\'gen6SafetySopModal\').remove(); if(typeof go===\'function\') go(\'' + escHtml(m.page) + '\')">' +
          '<small>' + escHtml(m.icon + ' ' + m.label) + '</small>' +
          '<b style="font-size:15px">' + faNum(m.count) + ' <small style="display:inline;color:#0d9488">رکورد زنده</small></b>' +
          '<span>۹۰ روز اخیر: ' + faNum(m.recent_90d) + (m.last_activity ? (' · آخرین ثبت: ' + escHtml(m.last_activity)) : '') + '</span>' +
        '</div>';
      }).join('');

      var stFa = { full_compliant: 'انطباق کامل', partial: 'انطباق نسبی', non_compliant: 'عدم انطباق', not_reviewed: 'بررسی‌نشده' };
      var mRows = (sd.measures || []).slice(0, 50).map(function (m) {
        var sigChips = (m.signals || []).map(function (sg) {
          return '<span class="gen6-tag ' + (sg.count > 0 ? 'ok' : 'warn') + '">' + escHtml(sg.icon + ' ' + sg.label) + ': ' + faNum(sg.count) + '</span>';
        }).join('');
        var hBadge = m.health === 'strong'
          ? '<span class="gen6-tag ok">شاهد زنده + فایل</span>'
          : (m.health === 'operational_only'
            ? '<span class="gen6-tag warn">فقط شاهد عملیاتی (نیاز به فایل)</span>'
            : '<span class="gen6-tag crit">نقطه کور (فاقد شاهد)</span>');
        var secCode = String(m.code || '').split('-')[0];
        return '<div class="gen6-item-row">' +
          '<div class="gen6-item-main">' +
            '<b><span class="gen6-axis-code">' + escHtml(m.code) + '</span> ' + escHtml(m.statement) + '</b>' +
            '<div class="gen6-item-meta">' + hBadge + '<span>وضعیت: <b>' + escHtml(stFa[m.status] || m.status) + '</b></span><span>فایل شاهد: ' + faNum(m.evidence_count) + '</span>' + sigChips + '</div>' +
          '</div>' +
          '<div class="gen6-item-acts"><button type="button" class="gen6-mini-btn" onclick="document.getElementById(\'gen6SafetySopModal\').remove(); openSection(\'' + escHtml(secCode) + '\')">سنجه ◀</button></div>' +
        '</div>';
      }).join('');

      bodyHtml =
        '<div class="gen6-summary-bar">' +
          'سنجه‌های ایمنی قابل ارزیابی: <b>' + faNum(ss.total_safety_applicable || 0) + '</b> · ' +
          'دارای شواهد عملیاتی زنده: <b style="color:#059669">' + faNum(ss.with_live_signals || 0) + ' (' + faNum(ss.live_coverage_pct || 0) + '٪)</b> · ' +
          'فقط شاهد عملیاتی (نیاز به پیوست فایل): <b style="color:#d97706">' + faNum(ss.operational_only || 0) + '</b> · ' +
          'نقاط کور: <b style="color:#dc2626">' + faNum(ss.blind_spots || 0) + '</b>' +
        '</div>' +
        '<div class="gen6-sim-h">📡 نبض زنده ۱۶ ماژول عملیاتی متصل به ۱۲۱ سنجه ایمنی بیمار (کلیک برای ورود به ماژول):</div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">' + modCards + '</div>' +
        '<div class="gen6-sim-h">🛡️ فهرست سنجه‌های ایمنی بیمار با اتصال مستقیم به رکوردهای زنده بخش‌ها:</div>' +
        '<div class="gen6-items-list" style="max-height:240px;overflow-y:auto">' + mRows + '</div>';
    } else {
      var fKey = _safetySopState.sopFilter || 'due_30d';
      var list = sop[fKey] || [];
      var typeFa = { policy: 'خط‌مشی', procedure: 'روش اجرایی (SOP)', instruction: 'دستورالعمل' };
      var sopRows = list.length ? list.map(function (d) {
        var badge = d.review_state === 'expired'
          ? '<span class="gen6-tag crit">منقضی (' + faNum(Math.abs(d.days_remaining || 0)) + ' روز گذشته)</span>'
          : (d.review_state === 'due_30d'
            ? '<span class="gen6-tag warn">سررسید تا ' + faNum(d.days_remaining || 0) + ' روز</span>'
            : (d.review_state === 'due_60d'
              ? '<span class="gen6-tag ok">سررسید تا ' + faNum(d.days_remaining || 0) + ' روز</span>'
              : '<span class="gen6-tag warn">بدون تاریخ بازنگری</span>'));
        return '<div class="gen6-item-row">' +
          '<div class="gen6-item-main">' +
            '<b>' + (d.doc_code ? ('<span class="gen6-axis-code">' + escHtml(d.doc_code) + '</span> ') : '') + escHtml(d.title) + '</b>' +
            '<div class="gen6-item-meta">' + badge + '<span>' + escHtml(typeFa[d.doc_type] || d.doc_type) + '</span><span>نسخه ' + faNum(d.version_no || 1) + '.' + faNum(d.revision_no || 0) + '</span>' + (d.review_date ? ('<span>سررسید: ' + escHtml(d.review_date) + '</span>') : '') + '</div>' +
          '</div>' +
          '<div class="gen6-item-acts"><button type="button" class="gen6-mini-btn" onclick="renewSingleSop(\'' + escHtml(d.id) + '\', this)">✓ ثبت بازنگری (+۱ سال)</button></div>' +
        '</div>';
      }).join('') : '<div class="gen6-empty">هیچ سندی در این دسته وجود ندارد.</div>';

      bodyHtml =
        '<div class="gen6-summary-bar">' +
          'کل اسناد فعال: <b>' + faNum(sopS.total_active || 0) + '</b> · ' +
          'منقضی‌شده: <b style="color:#dc2626">' + faNum(sopS.expired_count || 0) + '</b> · ' +
          'سررسید زیر ۳۰ روز: <b style="color:#d97706">' + faNum(sopS.due_30d_count || 0) + '</b> · ' +
          'بدون تاریخ بازنگری: <b>' + faNum(sopS.unscheduled_count || 0) + '</b> · ' +
          'معتبر: <b style="color:#059669">' + faNum(sopS.valid_count || 0) + '</b>' +
        '</div>' +
        '<div class="gen6-sim-controls" style="justify-content:space-between">' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="gen6-mini-btn" style="' + (fKey === 'expired' ? 'border-color:#dc2626;color:#dc2626' : '') + '" onclick="setSopFilter(\'expired\')">منقضی (' + faNum(sopS.expired_count || 0) + ')</button>' +
            '<button type="button" class="gen6-mini-btn" style="' + (fKey === 'due_30d' ? 'border-color:#d97706;color:#d97706' : '') + '" onclick="setSopFilter(\'due_30d\')">سررسید ۳۰ روز (' + faNum(sopS.due_30d_count || 0) + ')</button>' +
            '<button type="button" class="gen6-mini-btn" style="' + (fKey === 'due_60d' ? 'border-color:#0d9488;color:#0d9488' : '') + '" onclick="setSopFilter(\'due_60d\')">۳۱ تا ۶۰ روز (' + faNum(sopS.due_60d_count || 0) + ')</button>' +
            '<button type="button" class="gen6-mini-btn" style="' + (fKey === 'unscheduled' ? 'border-color:#0f3b66;color:#0f3b66' : '') + '" onclick="setSopFilter(\'unscheduled\')">بدون تاریخ (' + faNum(sopS.unscheduled_count || 0) + ')</button>' +
          '</div>' +
          ((sopS.unscheduled_count || 0) > 0 ? '<button type="button" class="gen6-primary-btn" onclick="scheduleAllMissingSops(this)">📅 زمان‌بندی خودکار اسناد بدون تاریخ</button>' : '') +
        '</div>' +
        '<div class="gen6-items-list" style="max-height:340px;overflow-y:auto">' + sopRows + '</div>';
    }

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>🛡️ پایش زنده ۱۲۱ سنجه ایمنی بیمار و چرخه بازنگری خط‌مشی‌ها و SOP</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-tabs">' +
          '<button type="button" class="' + (tab === 'safety' ? 'active' : '') + '" onclick="switchSafetySopTab(\'safety\')">🛡️ سیگنال زنده ۱۲۱ سنجه ایمنی (' + faNum(ss.live_coverage_pct || 0) + '٪)</button>' +
          '<button type="button" class="' + (tab === 'sop' ? 'active' : '') + '" onclick="switchSafetySopTab(\'sop\')">📜 اعتبار و انقضای SOPها (' + faNum(sopS.attention_needed || 0) + ' هشدار)</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' + bodyHtml + '</div>' +
      '</div>';
  }

  /* ===== مودال تحلیل شکاف وزنی نسل ششم و تبدیل خودکار به CAPA (Phase 6) ===== */
  var _gapModalData = null;
  var _gapFilter = 'all';

  window.openGen6GapCapaModal = async function (filter) {
    if (filter) _gapFilter = filter;
    var modal = ensureModal('gen6GapModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>🎯 در حال تحلیل شکاف ۳۹۵ سنجه و پوشش CAPA…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var d = await API.gapAnalysisReport(_scoreMode);
      _gapModalData = d;
      renderGapCapaModal(modal, d);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در دریافت تحلیل شکاف', true);
    }
  };

  window.setGapModalFilter = function (f) {
    _gapFilter = f || 'all';
    var modal = document.getElementById('gen6GapModal');
    if (modal && _gapModalData) renderGapCapaModal(modal, _gapModalData);
  };

  window.createSingleGapCapa = async function (measureId, btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'در حال ثبت…'; }
    try {
      var res = await API.gapAnalysisCreateCapa({ mode: 'selected', measure_ids: [measureId], skip_existing_open: true });
      if (res && res.created_count > 0) {
        showMsg('اقدام اصلاحی (CAPA) با تعیین خودکار مسئول و مهلت ثبت شد');
        window.loadGen6ExecutivePanel(_scoreMode);
        window.openGen6GapCapaModal(_gapFilter);
      } else {
        showMsg('برای این سنجه از قبل اقدام اصلاحی باز وجود دارد');
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = '✓ CAPA باز'; }
      }
    } catch (e) {
      showMsg(e.message || 'خطا در ثبت اقدام اصلاحی', true);
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '+ ساخت CAPA'; }
    }
  };

  window.createBatchGapCapa = async function (mode, btnEl) {
    if (btnEl) { btnEl.disabled = true; }
    try {
      var res = await API.gapAnalysisCreateCapa({ mode: mode, limit: 25, skip_existing_open: true });
      var c = (res && res.created_count) || 0;
      var sk = (res && res.skipped_existing) || 0;
      showMsg(c > 0
        ? (faNum(c) + ' اقدام اصلاحی (CAPA) جدید ایجاد شد' + (sk ? (' · ' + faNum(sk) + ' مورد از قبل باز بود') : ''))
        : 'همه شکاف‌های این دسته از قبل اقدام اصلاحی باز دارند');
      window.loadGen6ExecutivePanel(_scoreMode);
      window.openGen6GapCapaModal(_gapFilter);
    } catch (e) {
      showMsg(e.message || 'خطا در ایجاد گروهی CAPA', true);
      if (btnEl) btnEl.disabled = false;
    }
  };

  window.saveGapSnapshot = async function (btnEl) {
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'در حال ذخیره…'; }
    try {
      var res = await API.gapAnalysisSave();
      showMsg('گزارش ممیزی تحلیل شکاف ذخیره شد (آمادگی وزنی: ' + faNum(res.readiness_rate) + '٪)');
    } catch (e) {
      showMsg(e.message || 'خطا در ذخیره گزارش', true);
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = '💾 ذخیره گزارش ممیزی'; }
    }
  };

  function renderGapCapaModal(modal, d) {
    var st = d.summary || {};
    var allGaps = d.gaps || d.priority_gaps || [];
    var recs = d.recommendations || [];
    var filtered = allGaps.filter(function (g) {
      if (_gapFilter === 'safety') return g.is_patient_safety;
      if (_gapFilter === 'blocking') return g.in_blocking_axis;
      if (_gapFilter === 'no_capa') return !g.has_open_capa;
      return true;
    });
    var stFa = { non_compliant: 'عدم انطباق', partial: 'انطباق نسبی', not_reviewed: 'بررسی‌نشده' };
    var roleFaMap = (typeof ROLE_FA === 'object' && ROLE_FA) ? ROLE_FA : {};

    var recHtml = recs.map(function (r) {
      var cls = r.priority === 'critical' ? 'crit' : (r.priority === 'high' ? 'warn' : 'ok');
      return '<div style="display:flex;align-items:center;gap:8px;font-size:12px"><span class="gen6-tag ' + cls + '">' + (r.priority === 'critical' ? 'بحرانی' : (r.priority === 'high' ? 'مهم' : 'توصیه')) + '</span><span>' + escHtml(r.message) + '</span></div>';
    }).join('');

    var rowsHtml = filtered.slice(0, 60).map(function (g) {
      var rLabel = roleFaMap[g.responsible_role] || g.responsible_role || '—';
      var actionBtn = g.has_open_capa
        ? '<span class="gen6-tag ok">✓ CAPA فعال (' + faNum(g.open_capa_count) + ')</span>'
        : '<button type="button" class="gen6-mini-btn" onclick="createSingleGapCapa(\'' + escHtml(g.measure_id) + '\', this)">+ ساخت CAPA</button>';
      return '<div class="gen6-item-row">' +
        '<div class="gen6-item-main">' +
          '<b><span class="gen6-axis-code">' + escHtml(g.measure_code) + '</span> ' + escHtml(g.measure_title) + '</b>' +
          '<div class="gen6-item-meta">' +
            '<span class="gen6-tag ' + (g.current_status === 'non_compliant' ? 'crit' : 'warn') + '">' + escHtml(stFa[g.current_status] || g.current_status) + '</span>' +
            (g.is_patient_safety ? '<span class="gen6-tag crit">★ ایمنی بیمار</span>' : '') +
            (g.in_blocking_axis ? '<span class="gen6-tag warn">محور مانع</span>' : '') +
            '<span>مسئول: <b>' + escHtml(rLabel) + '</b></span>' +
            '<span>اثر بر نمره: <b>+' + faNum(g.impact_pct) + '٪</b></span>' +
            '<span>مهلت پیشنهادی: ' + faNum(g.recommended_due_days) + ' روز</span>' +
          '</div>' +
          (g.suggested_actions && g.suggested_actions.length ? ('<div class="gen6-item-sub">پیشنهاد: ' + escHtml(g.suggested_actions.slice(0, 2).join(' · ')) + '</div>') : '') +
        '</div>' +
        '<div class="gen6-item-acts">' + actionBtn + '</div>' +
      '</div>';
    }).join('');

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>🎯 تحلیل شکاف وزنی نسل ششم و ایجاد خودکار اقدام اصلاحی (CAPA)</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' +
          '<div class="gen6-summary-bar">' +
            'آمادگی وزنی رسمی: <b>' + faNum(st.weighted_pct || 0) + '٪</b> · ' +
            'کل شکاف‌ها: <b>' + faNum(allGaps.length) + '</b> · ' +
            'شکاف ایمنی بیمار (★): <b style="color:#dc2626">' + faNum(st.patient_safety_gaps || 0) + '</b> · ' +
            'فاقد CAPA باز: <b style="color:#d97706">' + faNum(st.gaps_without_capa || 0) + '</b>' +
          '</div>' +
          (recHtml ? ('<div style="display:flex;flex-direction:column;gap:5px">' + recHtml + '</div>') : '') +
          '<div class="gen6-sim-controls" style="justify-content:space-between">' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="gen6-mini-btn" style="' + (_gapFilter === 'all' ? 'border-color:#0d9488;color:#0d9488' : '') + '" onclick="setGapModalFilter(\'all\')">همه (' + faNum(allGaps.length) + ')</button>' +
              '<button type="button" class="gen6-mini-btn" style="' + (_gapFilter === 'safety' ? 'border-color:#dc2626;color:#dc2626' : '') + '" onclick="setGapModalFilter(\'safety\')">★ ایمنی بیمار (' + faNum(st.patient_safety_gaps || 0) + ')</button>' +
              '<button type="button" class="gen6-mini-btn" style="' + (_gapFilter === 'blocking' ? 'border-color:#d97706;color:#d97706' : '') + '" onclick="setGapModalFilter(\'blocking\')">محورهای مانع (' + faNum(st.blocking_axis_gaps || 0) + ')</button>' +
              '<button type="button" class="gen6-mini-btn" style="' + (_gapFilter === 'no_capa' ? 'border-color:#0f3b66;color:#0f3b66' : '') + '" onclick="setGapModalFilter(\'no_capa\')">فاقد CAPA (' + faNum(st.gaps_without_capa || 0) + ')</button>' +
            '</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="gen6-primary-btn" onclick="createBatchGapCapa(\'safety_critical\', this)">⚡ ساخت CAPA برای شکاف‌های ایمنی</button>' +
              '<button type="button" class="gen6-mini-btn" onclick="saveGapSnapshot(this)">💾 ذخیره گزارش ممیزی</button>' +
            '</div>' +
          '</div>' +
          '<div class="gen6-items-list" style="max-height:330px;overflow-y:auto">' + (rowsHtml || '<div class="gen6-empty">در این فیلتر هیچ شکافی وجود ندارد.</div>') + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ===== مودال شبیه‌ساز هوشمند ارتقای رتبه (What-If Simulator) ===== */
  window.openGen6SimulatorModal = async function (targetRank) {
    var modal = ensureModal('gen6SimModal');
    modal.innerHTML = '<div class="gen6-modal gen6-modal-lg"><div class="gen6-modal-h"><b>🚀 در حال محاسبه نقشه راه ارتقای رتبه…</b><button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button></div></div>';
    try {
      var data = await API.gen6Simulator(targetRank || '');
      _simState = {
        target_rank: (data.target_rank && data.target_rank.code) || 'excellent',
        selected: {},
        extra_advantages: (data.governance_requirements && data.governance_requirements.extra_advantages_needed) || 0,
        resolve_regulatory: ((data.governance_requirements && data.governance_requirements.regulatory_to_resolve) || 0) > 0,
        data: data,
      };
      (data.recommended_measures || []).forEach(function (m) { _simState.selected[m.code] = 'full_compliant'; });
      renderSimModal(modal, data);
    } catch (e) {
      modal.remove();
      showMsg(e.message || 'خطا در اجرای شبیه‌ساز', true);
    }
  };

  window.runGen6WhatIf = async function () {
    var modal = document.getElementById('gen6SimModal');
    if (!modal) return;
    try {
      var data = await API.gen6Simulate({
        target_rank: _simState.target_rank,
        measure_overrides: _simState.selected,
        extra_advantages: _simState.extra_advantages,
        resolve_regulatory: _simState.resolve_regulatory,
      });
      _simState.data = data;
      renderSimModal(modal, data);
    } catch (e) { showMsg(e.message || 'خطا در محاسبه شبیه‌سازی', true); }
  };

  window.toggleSimMeasure = function (code, checked) {
    if (checked) _simState.selected[code] = 'full_compliant';
    else delete _simState.selected[code];
    window.runGen6WhatIf();
  };

  window.setSimAdv = function (val) {
    _simState.extra_advantages = Math.max(0, Math.min(5, Number(val) || 0));
    window.runGen6WhatIf();
  };

  window.setSimReg = function (checked) {
    _simState.resolve_regulatory = !!checked;
    window.runGen6WhatIf();
  };

  function renderSimModal(modal, d) {
    var b = d.baseline || {};
    var s = d.simulated || {};
    var del = d.delta || {};
    var cands = d.top_candidates || [];
    var selCount = Object.keys(_simState.selected).length;

    var candRows = cands.map(function (c) {
      var isChecked = !!_simState.selected[c.code];
      return '<label class="gen6-sim-row' + (isChecked ? ' checked' : '') + '">' +
        '<input type="checkbox" ' + (isChecked ? 'checked' : '') + ' onchange="toggleSimMeasure(\'' + escHtml(c.code) + '\', this.checked)" />' +
        '<span class="gen6-axis-code">' + escHtml(c.code) + '</span>' +
        '<span class="gen6-sim-stmt">' + escHtml(c.statement) + '</span>' +
        (c.patient_safety_flag ? '<span class="gen6-tag crit">★ ایمنی</span>' : '') +
        (c.in_blocking_axis ? '<span class="gen6-tag warn">محور مانع</span>' : '') +
        '<span class="gen6-tag ok">+' + faNum(c.delta_total_pct) + '٪</span>' +
      '</label>';
    }).join('');

    modal.innerHTML =
      '<div class="gen6-modal gen6-modal-lg">' +
        '<div class="gen6-modal-h">' +
          '<b>🚀 شبیه‌ساز هوشمند ارتقای رتبه اعتباربخشی (نسل ششم)</b>' +
          '<button class="gen6-modal-x" onclick="this.closest(\'.gen6-modal-backdrop\').remove()">✕</button>' +
        '</div>' +
        '<div class="gen6-modal-b">' +
          '<div class="gen6-sim-top">' +
            '<div class="gen6-sim-box"><small>رتبه رسمی واجدشرایط فعلی' + (b.raw_rank && b.predicted_rank && b.raw_rank.code !== b.predicted_rank.code ? ' (نمره عددی: ' + escHtml(b.raw_rank.title_fa) + ')' : '') + '</small><b>🏅 ' + escHtml((b.predicted_rank && b.predicted_rank.title_fa) || '—') + '</b><span>کل: ' + faNum(b.weighted_pct) + '٪ · ایمنی: ' + faNum(b.safety_pct) + '٪ · کف محور: ' + faNum(b.min_axis_pct) + '٪</span></div>' +
            '<div class="gen6-sim-arrow">◀</div>' +
            '<div class="gen6-sim-box projected' + (del.rank_upgraded ? ' upgraded' : '') + '"><small>رتبه رسمی پس از اصلاح (' + faNum(selCount) + ' سنجه)' + (s.raw_rank && s.predicted_rank && s.raw_rank.code !== s.predicted_rank.code ? ' · عددی: ' + escHtml(s.raw_rank.title_fa) : '') + '</small><b>🏆 ' + escHtml((s.predicted_rank && s.predicted_rank.title_fa) || '—') + '</b><span>کل: ' + faNum(s.weighted_pct) + '٪ (+' + faNum(del.weighted_pct) + ') · ایمنی: ' + faNum(s.safety_pct) + '٪ · کف محور: ' + faNum(s.min_axis_pct) + '٪</span></div>' +
          '</div>' +
          ((s.blockers && s.blockers.length) ? '<div style="margin:0 0 12px;padding:8px 12px;border-radius:10px;background:rgba(217,119,6,.08);border:1px solid rgba(217,119,6,.28);font-size:12px;color:#92400e"><b>موانع باقی‌مانده برای ارتقاء:</b> ' + escHtml(s.blockers.join(' · ')) + '</div>' : '') +
          '<div class="gen6-sim-controls">' +
            '<label>رتبه هدف: <select onchange="openGen6SimulatorModal(this.value)">' +
              '<option value="excellent"' + (_simState.target_rank === 'excellent' ? ' selected' : '') + '>عالی (۸۵٪ کل / ۸۰٪ ایمنی و محور + ۵ مزیت)</option>' +
              '<option value="superior"' + (_simState.target_rank === 'superior' ? ' selected' : '') + '>برتر (۷۵٪ کل / ۷۰٪ ایمنی و محور + ۵ مزیت)</option>' +
              '<option value="level_1"' + (_simState.target_rank === 'level_1' ? ' selected' : '') + '>سطح یک (۶۵٪ کل / ۶۰٪ ایمنی)</option>' +
            '</select></label>' +
            '<label>تأیید مزیت اضافه: <input type="number" min="0" max="5" value="' + _simState.extra_advantages + '" onchange="setSimAdv(this.value)" style="width:58px" /> (کل: ' + faNum(s.advantages_approved || 0) + '/۵)</label>' +
            '<label><input type="checkbox" ' + (_simState.resolve_regulatory ? 'checked' : '') + ' onchange="setSimReg(this.checked)" /> رفع سوابق نظارتی فعال</label>' +
          '</div>' +
          '<div class="gen6-sim-h">پربازده‌ترین سنجه‌ها برای انطباق کامل (مرتب‌شده بر اساس محور مانع، ایمنی بیمار و ضریب وزنی):</div>' +
          '<div class="gen6-sim-list">' + (candRows || '<div class="gen6-empty">تمام سنجه‌های قابل ارزیابی در وضعیت انطباق کامل هستند.</div>') + '</div>' +
        '</div>' +
      '</div>';
  }

  window.switchGen6HospitalScope = async function (scope) {
    try {
      var res = await API.setHospitalScope(scope);
      if (res && res.report) {
        refreshFromResponse(res);
        if (typeof loadStatuses === 'function') { try { await loadStatuses(); } catch (e) {} }
        showMsg(scope === 'general' ? 'بیمارستان عمومی فعال شد (۱۷ سنجه روان‌پزشکی غیرقابل ارزیابی)' : 'بیمارستان روان‌پزشکی فعال شد (هر ۳۹۵ سنجه فعال)');
      }
    } catch (e) { showMsg(e.message || 'تغییر نوع بیمارستان نیاز به مجوز مدیریت دارد', true); }
  };

  window.downloadGen6AuditPackage = function (btnEl) {
    try {
      var scope = (_lastReport && _lastReport.hospital_scope) ? _lastReport.hospital_scope : undefined;
      var url = API.auditDayPackageUrl(_scoreMode, scope);
      if (btnEl) {
        var orig = btnEl.textContent;
        btnEl.disabled = true;
        btnEl.textContent = 'در حال تولید اکسل…';
        setTimeout(function () { btnEl.disabled = false; btnEl.textContent = orig; }, 3500);
      }
      var a = document.createElement('a');
      a.href = url;
      a.download = 'audit-day-package-gen6.xlsx';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 500);
      showMsg('بسته جامع ۷ شیت اکسل روز ممیزی در حال دانلود است');
    } catch (e) {
      showMsg(e.message || 'خطا در دانلود بسته روز ممیزی', true);
    }
  };

  window.printGen6BoardReport = function () {
    var d = _lastReport;
    if (!d) return;
    var w = window.open('', '_blank');
    if (!w) { showMsg('لطفاً اجازه باز شدن پنجره چاپ را بدهید', true); return; }
    var hName = (d.hospital && d.hospital.name) || (S.user && S.user.hospital_name) || 'بیمارستان نمونه';
    var gov = d.governance || {};
    var axesRows = (d.axes || []).map(function (a) {
      return '<tr><td>' + escHtml(a.code) + '</td><td>' + escHtml(a.title) + '</td><td>' + faNum(a.full_compliant) + ' / ' + faNum(a.total) + '</td><td>' + faNum(a.safety_gaps) + '</td><td><b>' + faNum(a.weighted_pct) + '٪</b></td></tr>';
    }).join('');
    var critRows = ((d.patient_safety && d.patient_safety.critical_list) || []).slice(0, 10).map(function (c) {
      return '<tr><td>' + escHtml(c.code) + '</td><td>' + escHtml(c.axis_title) + '</td><td>' + escHtml(c.statement) + '</td><td>وزن ' + faNum(c.weight) + '</td></tr>';
    }).join('');

    w.document.write('<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>گزارش آمادگی اعتباربخشی نسل ششم — ' + escHtml(hName) + '</title>' +
      '<style>body{font-family:Vazirmatn,Tahoma,sans-serif;color:#0f172a;padding:24px;line-height:1.7;background:#fff}h1{font-size:19px;margin:0 0 6px;color:#0f3b66}.sub{color:#475569;font-size:12.5px;margin-bottom:18px;border-bottom:2px solid #0f3b66;padding-bottom:10px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}.box{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc}.box small{display:block;color:#64748b;font-size:11px}.box b{font-size:16px;color:#0f3b66}h2{font-size:14.5px;color:#0f3b66;margin:18px 0 8px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right}th{background:#f1f5f9}.signs{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:34px;text-align:center;font-size:12.5px}.signs div{border-top:1px solid #94a3b8;padding-top:8px}</style></head><body>' +
      '<h1>گزارش اجرایی آمادگی ممیزی اعتباربخشی ملی — ویرایش ششم</h1>' +
      '<div class="sub">مرکز درمانی: <b>' + escHtml(hName) + '</b> · سال ارزشیابی: <b>' + faNum(d.year || 1405) + '</b> · نوع مرکز: <b>' + (d.hospital_scope === 'psychiatric' ? 'روان‌پزشکی (۳۹۵ سنجه)' : 'عمومی (۳۷۸ سنجه)') + '</b></div>' +
      '<div class="grid">' +
        '<div class="box"><small>درجه رسمی پیش‌بینی‌شده</small><b>' + escHtml((d.predicted_rank && d.predicted_rank.title_fa) || '—') + '</b></div>' +
        '<div class="box"><small>امتیاز وزنی کل</small><b>' + faNum(d.scoring.weighted_pct) + '٪</b></div>' +
        '<div class="box"><small>ایمنی بیمار</small><b>' + faNum(d.patient_safety.weighted_pct) + '٪</b></div>' +
        '<div class="box"><small>کمترین نمره محور</small><b>' + faNum(d.scoring.min_axis_pct) + '٪</b></div>' +
        '<div class="box"><small>۵ مزیت منحصر‌به‌فرد</small><b>' + faNum(gov.advantages_approved || 0) + ' از ۵ تأییدشده</b></div>' +
        '<div class="box"><small>سوابق نظارتی مؤثر</small><b>' + ((gov.active_regulatory_count || 0) === 0 ? 'پاک (۰ فعال)' : (faNum(gov.active_regulatory_count) + ' مورد فعال')) + '</b></div>' +
      '</div>' +
      '<h2>وضعیت ۱۸ محور اعتباربخشی نسل ششم (نمره وزنی)</h2><table><thead><tr><th>کد</th><th>عنوان محور</th><th>انطباق کامل / کل</th><th>شکاف ایمنی</th><th>نمره وزنی</th></tr></thead><tbody>' + axesRows + '</tbody></table>' +
      (critRows ? '<h2>سنجه‌های بحرانی ایمنی بیمار (اولویت اقدام فوری)</h2><table><thead><tr><th>کد</th><th>محور</th><th>شرح سنجه</th><th>ضریب</th></tr></thead><tbody>' + critRows + '</tbody></table>' : '') +
      '<div class="signs"><div>مهر و امضای مدیر بهبود کیفیت و اعتباربخشی</div><div>مهر و امضای ریاست محترم بیمارستان</div></div>' +
      '<script>window.onload=function(){window.print();};<\/script></body></html>');
    w.document.close();
  };
})();
