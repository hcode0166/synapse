/**
 * موتور هوشمند تصمیم‌گیرنده اعتباربخشی و برنامه‌ریز وظایف سمتی (نسل ششم — فاز ۵)
 * =========================================================================
 * - پوشش کامل تمامی سمت‌های اصلی رجیستری نقش‌ها (۳۱ سمت)
 * - منطبق بر کدهای رسمی ویرایش ششم (۳ فصل الف/ب/ج · ۱۸ محور · ۳۹۵ سنجه)
 * - استخراج سنجه‌های در معرض خطر بر اساس responsible_role واقعی هر سمت + محورهای اصلی
 * - تشخیص دقیق «انطباق کامل فاقد مدرک شاهد» (رفع باگ وضعیت compliant -> full_compliant)
 */
'use strict';

const { query } = require('../config/database-sqlite');
const { canonicalRole: registryCanonicalRole, codesForCanonical } = require('../config/role-registry');
const { todayJalali, jalaliYearRange, jalaliMonthRange, tehranNow, tehranTodayStr } = require('../config/jalali');

function countSafe(sql, params) {
  try {
    const r = query(sql, params);
    return (r && r.rows && r.rows[0]) ? (r.rows[0].c || 0) : 0;
  } catch (e) {
    return 0;
  }
}

function getPeriodStarts() {
  const t = todayJalali();
  const now = tehranNow();
  const backToSat = (now.getUTCDay() + 1) % 7;
  const satDate = new Date(now.getTime() - backToSat * 86400000);

  const mRange = jalaliMonthRange(t.jy, t.jm);
  const qStartMonth = Math.floor((t.jm - 1) / 3) * 3 + 1;
  const qRange = jalaliMonthRange(t.jy, qStartMonth);
  const yRange = jalaliYearRange(t.jy);

  return {
    daily: tehranTodayStr(),
    weekly: satDate.toISOString().slice(0, 10),
    monthly: mRange.start,
    quarterly: qRange.start,
    yearly: yRange.start,
  };
}

// کاتالوگ کامل نقشه‌برداری سنجه‌های نسل ششم به تمام سمت‌های عملیاتی بیمارستان
const ROLE_ACCREDITATION_MAP = {
  admin: {
    title: 'مدیر داخلی',
    primaryAxes: ['الف-1', 'الف-2', 'الف-6'],
    dailyDuties: [
      { key: 'adm_daily_triage', title: 'مرور کارتابل خطاهای بحرانی و هشدارهای فعال', desc: 'بررسی وقایع ناخواسته ۲۴ ساعت گذشته و پیگیری ارجاعات فوری (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-2', priority: 'critical' },
      { key: 'adm_daily_disaster_ready', title: 'پایش آمادگی بحران و وضعیت تأسیسات حیاتی', desc: 'کنترل گزارش کشیک پشتیبانی و اختلالات احتمالی خدمات حیاتی (الف-2-1).', page: 'disaster', measureCode: 'الف-2-1-1', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'adm_weekly_walkaround', title: 'اجرای بازدید مدیریتی ایمنی بیمار (واکراند)', desc: 'مشارکت در راند مدیریتی هفتگی، ثبت یافته‌ها و تعیین مهلت پیگیری (الف-1-5).', page: 'walkarounds', measureCode: 'الف-1-5-1', priority: 'high' },
      { key: 'adm_weekly_errors_review', title: 'بازبینی خطاها و تحلیل ریشه‌ای وقایع هفته', desc: 'پیگیری اجرای اقدامات اصلاحی خطاهای ثبت‌شده در هفته جاری (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-3', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'adm_monthly_committee_track', title: 'پیگیری مصوبات معوق کمیته‌های بیمارستانی', desc: 'ارزیابی درصد اجرای مصوبات سررسیدشده کمیته‌ها (الف-1-4).', page: 'committees', measureCode: 'الف-1-4-3', priority: 'high' },
      { key: 'adm_monthly_measure_audit', title: 'پایش سنجه‌های محور مدیریت خطر حوادث و بلایا', desc: 'تکمیل شواهد و بررسی شکاف‌های محور الف-2 و مانورها (الف-2-3).', page: 'measures', measureCode: 'الف-2-3-1', priority: 'medium' },
    ],
    yearlyDuties: [
      { key: 'adm_yearly_eop', title: 'بازنگری سالانه برنامه EOP و تحلیل مخاطرات (HVA)', desc: 'به‌روزرسانی برنامه واکنش در بلایا و برگزاری مانور سالانه (الف-2-1).', page: 'disaster', measureCode: 'الف-2-1-5', priority: 'critical' },
    ],
  },

  hospital_president: {
    title: 'ریاست بیمارستان',
    primaryAxes: ['الف-1', 'الف-2', 'ج-2'],
    dailyDuties: [
      { key: 'pres_daily_brief', title: 'مرور رخدادهای بحرانی و Never Events', desc: 'اطلاع از وقایع تهدیدکننده ایمنی بیمار و صدور دستور فوری (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-2', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'pres_weekly_round', title: 'راند مدیریتی ایمنی و گفت‌وگو با کارکنان و بیماران', desc: 'پایش میدانی فرهنگ ایمنی بیمار و تجربه گیرندگان خدمت (الف-1-5).', page: 'walkarounds', measureCode: 'الف-1-5-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'pres_monthly_committee', title: 'ریاست کمیته راهبردی و پایش کیفیت', desc: 'تصویب مصوبات کلان کیفیت و تأیید صورت‌جلسه ماهانه (الف-1-4).', page: 'committees', measureCode: 'الف-1-4-1', priority: 'critical' },
      { key: 'pres_monthly_score_eval', title: 'ارزیابی کارنامه وزنی و رتبه اعتباربخشی نسل ششم', desc: 'بررسی کف ۱۸ محور، ۵ مزیت منحصر‌به‌فرد و سوابق نظارتی (الف-1-3).', page: 'dash', measureCode: 'الف-1-3-3', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'pres_yearly_plan_sign', title: 'تصویب و ابلاغ برنامه استراتژیک و عملیاتی سالانه', desc: 'بازنگری سیاست‌های اصلی و ابلاغ برنامه جامع ارتقای کیفیت (الف-1-1).', page: 'programs', measureCode: 'الف-1-1-1', priority: 'critical' },
    ],
  },

  accreditation_manager: {
    title: 'مدیر اعتباربخشی',
    primaryAxes: ['الف-1', 'ج-2', 'ج-1'],
    dailyDuties: [
      { key: 'acc_daily_complaints', title: 'پایش کارتابل شکایات و حقوق گیرنده خدمت', desc: 'پیگیری شکایات ثبت‌شده بیماران در مهلت پاسخ‌گویی (ج-2-2).', page: 'patientfocus', measureCode: 'ج-2-2-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'acc_weekly_evidence', title: 'ممیزی شواهد الکترونیکی سنجه‌های ایمنی بیمار', desc: 'کنترل بارگذاری فایل شاهد برای سنجه‌های دارای ادعای انطباق کامل (الف-1-5).', page: 'measures', measureCode: 'الف-1-5-6', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'acc_monthly_internal_audit', title: 'اجرای ارزیابی داخلی و تطبیق ۳ لایه نمره', desc: 'ثبت نمره ارزیابی داخلی و رفع انحراف خودارزیابی (الف-1-3).', page: 'audits', measureCode: 'الف-1-3-1', priority: 'critical' },
      { key: 'acc_monthly_satisfaction', title: 'تحلیل نتایج نظرسنجی رضایت بیماران و کارکنان', desc: 'استخراج مداخلات بهبود از داده‌های رضایت‌سنجی ماهانه (ج-2-2).', page: 'satisfaction', measureCode: 'ج-2-2-3', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'acc_yearly_advantages', title: 'تکمیل پرونده ۵ مزیت منحصر‌به‌فرد و خوداظهاری رسمی', desc: 'بستن پرونده جامع ارزیابی دور ششم پیش از ممیزی بیرونی (الف-1-1).', page: 'dash', measureCode: 'الف-1-1-2', priority: 'critical' },
    ],
  },

  quality_control_manager: {
    title: 'مدیر بهبود کیفیت',
    primaryAxes: ['الف-1', 'الف-2', 'ج-2'],
    dailyDuties: [
      { key: 'qc_daily_indicators', title: 'پایش خطاهای پزشکی و هشدارهای شاخص‌های کلیدی', desc: 'تریاژ خطاهای ارسالی و بررسی انحراف فوری شاخص‌ها (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-2', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'qc_weekly_gap_check', title: 'پیگیری اقدامات اصلاحی (CAPA) و سنجه‌های دارای شکاف', desc: 'رصد سررسید اقدامات اصلاحی باز و تماس با مسئولین سنجه‌ها (الف-1-1).', page: 'measures', measureCode: 'الف-1-1-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'qc_monthly_committee', title: 'برگزاری کمیته پایش و سنجش کیفیت و ثبت صورت‌جلسه', desc: 'تنظیم دستورکار، ارائه گزارش شاخص‌ها و پیگیری مصوبات (الف-1-4).', page: 'committees', measureCode: 'الف-1-4-2', priority: 'critical' },
      { key: 'qc_monthly_kpi_entry', title: 'به‌روزرسانی کارت امتیازی متوازن (BSC) و شاخص‌ها', desc: 'تحلیل روند ۶۷ شاخص کلیدی و ثبت مداخلات بهبود (الف-1-3).', page: 'bsc', measureCode: 'الف-1-3-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'qc_yearly_program', title: 'تدوین و ارزشیابی اثربخشی برنامه جامع ارتقای کیفیت', desc: 'سنجش تحقق اهداف عملیاتی و طراحی پروژه‌های بهبود سال آتی (الف-1-1).', page: 'programs', measureCode: 'الف-1-1-1', priority: 'critical' },
    ],
  },

  patient_safety_officer: {
    title: 'مسئول ایمنی بیمار',
    primaryAxes: ['الف-1', 'ب-1', 'ب-2', 'ب-3', 'ب-6'],
    dailyDuties: [
      { key: 'pso_daily_errors', title: 'بررسی و طبقه‌بندی گزارش خطاها و Never Events', desc: 'پایش سامانه خطاهای بدون سرزنش و آغاز تحلیل فوری موارد بحرانی (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-2', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'pso_weekly_walkaround', title: 'هماهنگی و مستندسازی بازدید مدیریتی ایمنی بیمار', desc: 'ثبت یافته‌های راند ایمنی و پیگیری رفع خطرات بخش‌ها (الف-1-5).', page: 'walkarounds', measureCode: 'الف-1-5-1', priority: 'high' },
      { key: 'pso_weekly_fmea', title: 'پایش فرآیندهای پرخطر و امتیاز RPN در FMEA', desc: 'بازبینی اقدامات کاهنده ریسک در بخش‌های ویژه و اورژانس (الف-1-5).', page: 'fmea', measureCode: 'الف-1-5-4', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'pso_monthly_rca', title: 'گزارش تحلیل ریشه‌ای (RCA) و درس‌آموخته‌های ایمنی', desc: 'انتشار درس‌آموخته‌های ایمنی بیمار برای تمام بخش‌های بالینی (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-3', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'pso_yearly_culture', title: 'سنجش سالانه فرهنگ ایمنی بیمار و بازنگری ۱۲۱ سنجه ایمنی', desc: 'ارزیابی شکاف تمام سنجه‌های ایمنی بیمار (★) و تدوین برنامه بهبود (الف-1-5).', page: 'measures', measureCode: 'الف-1-5-5', priority: 'critical' },
    ],
  },

  technical_officer: {
    title: 'مسئول فنی',
    primaryAxes: ['ب-6', 'ب-7', 'ب-8', 'ب-1', 'ب-3'],
    dailyDuties: [
      { key: 'to_daily_critical', title: 'پایش مقادیر بحرانی آزمایشگاه و تصویربرداری', desc: 'اطمینان از گزارش‌دهی به‌موقع نتایج بحرانی به پزشک معالج (ب-8-3 و ب-7-3).', page: 'lab', measureCode: 'ب-8-3-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'to_weekly_pharmacy', title: 'نظارت بر مدیریت دارو، کمبودها و عوارض دارویی (ADR)', desc: 'بررسی داروهای پرخطر، فراخوان‌ها و زنجیره سرد داروخانه (ب-6-1).', page: 'pharmacy', measureCode: 'ب-6-1-1', priority: 'high' },
      { key: 'to_weekly_blood', title: 'پایش هموویژیلانس و کنترل کیفی بانک خون', desc: 'بررسی دمای یخچال خون، کراس‌مچ و عوارض انتقال خون (ب-8-4 و ب-8-6).', page: 'blood', measureCode: 'ب-8-6-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'to_monthly_qc', title: 'بررسی کنترل کیفی داخلی/خارجی آزمایشگاه و تصویربرداری', desc: 'تأیید گزارش QC ماهانه آزمایشگاه و ایمنی پرتو تصویربرداری (ب-8-2 و ب-7-2).', page: 'imaging', measureCode: 'ب-7-2-1', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'to_yearly_formulary', title: 'تصویب فارماکوپه سالانه و ارزیابی صلاحیت حرفه‌ای پزشکان', desc: 'بازنگری کمیته دارو و درمان و پروانه‌های تخصصی کادر درمان (ب-6-1).', page: 'pharmacy', measureCode: 'ب-6-1-2', priority: 'critical' },
    ],
  },

  nursing_director: {
    title: 'مدیر پرستاری (مترون)',
    primaryAxes: ['الف-4', 'ب-1', 'ب-2'],
    dailyDuties: [
      { key: 'nd_daily_handover', title: 'پایش گزارش ۲۴ ساعته و تحویل شیفت پرستاری', desc: 'بررسی ضریب اشغال تخت، بیماران بدحال و گزارش شیفت شب (الف-4-1 و ب-1-1).', page: 'nursing', measureCode: 'الف-4-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'nd_weekly_coverage', title: 'پایش کفایت نیرو و تناسب پرستار به تخت', desc: 'کنترل شیفت‌های هفته و پوشش بخش‌های ویژه و اورژانس (الف-4-1).', page: 'staffshift', measureCode: 'الف-4-1-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'nd_monthly_round', title: 'ممیزی مراقبت بالینی، سقوط، زخم فشاری و ایمنی دارو', desc: 'بررسی چک‌لیست‌های مراقبت بالینی و ثبت پرونده پرستاری (ب-1-1).', page: 'checklists', measureCode: 'ب-1-1-1', priority: 'high' },
      { key: 'nd_monthly_head_meeting', title: 'برگزاری جلسه ماهانه سرپرستاران و ثبت مصوبات', desc: 'پایش شاخص‌های پرستاری و پیگیری برنامه‌های بهبود بخش‌ها (الف-4-2).', page: 'committees', measureCode: 'الف-4-2-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'nd_yearly_skills', title: 'ارزیابی صلاحیت بالینی سالانه کادر پرستاری', desc: 'تکمیل شناسنامه مهارت‌های تخصصی و بازنگری شرح وظایف (الف-4-2).', page: 'training', measureCode: 'الف-4-2-4', priority: 'critical' },
    ],
  },

  clinical_supervisor: {
    title: 'سوپروایزر بالینی',
    primaryAxes: ['ب-1', 'ب-2', 'ب-3', 'ب-9'],
    dailyDuties: [
      { key: 'cs_daily_round', title: 'راند بالینی شبانه‌روزی و پایش اورژانس و اتاق عمل', desc: 'کنترل تریاژ، ترالی احیا، تعیین تکلیف بیماران اورژانس و چک‌لیست جراحی ایمن (ب-2-1 و ب-3-1).', page: 'nsupervision', measureCode: 'ب-2-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'cs_weekly_outpatient', title: 'بازرسی خدمات سرپایی، درمانگاه و فیزیوتراپی', desc: 'پایش نوبت‌دهی، ایمنی مراجعین و مستندات کلینیک‌ها (ب-9-1).', page: 'checklists', measureCode: 'ب-9-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'cs_monthly_surgery_audit', title: 'ممیزی چک‌لیست جراحی ایمن و زمان انتظار اورژانس', desc: 'تحلیل گزارش‌های شیفت و انطباق پروتکل‌های جراحی/بیهوشی (ب-3-2).', page: 'measures', measureCode: 'ب-3-2-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'cs_yearly_protocols', title: 'بازنگری سالانه پروتکل‌های تریاژ و مراقبت‌های حاد', desc: 'به‌روزرسانی دستورالعمل‌های بالینی بخش‌های حاد و سرپایی (ب-2-2).', page: 'documents', measureCode: 'ب-2-2-1', priority: 'high' },
    ],
  },

  education_supervisor: {
    title: 'سوپروایزر آموزشی',
    primaryAxes: ['الف-1', 'الف-3', 'الف-4', 'ب-1'],
    dailyDuties: [
      { key: 'edu_daily_sessions', title: 'پایش برنامه‌های آموزش حین خدمت و آموزش به بیمار', desc: 'ثبت کلاس‌های روزانه و نظارت بر مستندسازی آموزش بدو ورود و ترخیص (الف-4-2 و ب-1-9).', page: 'education', measureCode: 'الف-4-2-6', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'edu_weekly_needs', title: 'بررسی درخواست‌های نیازسنجی آموزشی بخش‌ها', desc: 'تأیید و زمان‌بندی دوره‌های اولویت‌دار بالینی و ایمنی (الف-3-2).', page: 'training', measureCode: 'الف-3-2-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'edu_monthly_effect', title: 'سنجش اثربخشی دوره‌های آموزشی برگزارشده', desc: 'تحلیل پیش‌آزمون/پس‌آزمون و اثر آموزش بر کاهش خطاها (الف-1-2).', page: 'education', measureCode: 'الف-1-2-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'edu_yearly_plan', title: 'تدوین تقویم آموزشی سالانه و بسته آموزش سلامت', desc: 'بازنگری پمفلت‌های آموزش به بیمار و برنامه آموزش کارکنان (الف-1-7).', page: 'education', measureCode: 'الف-1-7-1', priority: 'critical' },
    ],
  },

  infection_control_supervisor: {
    title: 'سوپروایزر کنترل عفونت',
    primaryAxes: ['ب-5'],
    dailyDuties: [
      { key: 'ic_daily_surveillance', title: 'راند روزانه پایش عفونت‌های بیمارستانی (HAI)', desc: 'پایش بیماران دارای کاتتر مرکزی، ونتیلاتور و سوند ادراری (ب-5-1).', page: 'infection', measureCode: 'ب-5-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'ic_weekly_hand_audit', title: 'ممیزی ۵ موقعیت بهداشت دست کارکنان بر بالین', desc: 'ثبت مشاهدات انطباق بهداشت دست طبق استاندارد WHO (ب-5-2).', page: 'infection', measureCode: 'ب-5-2-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'ic_monthly_committee', title: 'ثبت صورت‌جلسه و گزارش تحلیلی کمیته کنترل عفونت', desc: 'ارائه آمار عفونت‌های بیمارستانی و مقاومت‌های میکروبی (ب-5-1).', page: 'committees', measureCode: 'ب-5-1-2', priority: 'critical' },
      { key: 'ic_monthly_cssd_audit', title: 'ممیزی استریلیزاسیون، CSSD و تست بیولوژیک اتوکلاو', desc: 'پایش نشانگرهای شیمیایی/بیولوژیک و بسته‌بندی ست‌های جراحی (ب-5-3).', page: 'checklists', measureCode: 'ب-5-3-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'ic_yearly_antibiogram', title: 'تحلیل سالانه آنتی‌بیوگرام و راهنمای مصرف منطقی آنتی‌بیوتیک', desc: 'به‌روزرسانی الگوی مقاومت آنتی‌بیوتیکی مرکز (ب-5-4).', page: 'infection', measureCode: 'ب-5-4-1', priority: 'critical' },
    ],
  },

  head_nurse: {
    title: 'سرپرستار',
    primaryAxes: ['الف-4', 'ب-1', 'ب-2', 'ب-5'],
    dailyDuties: [
      { key: 'hn_daily_shift', title: 'کنترل تحویل شیفت، ترالی احیا و دمای یخچال دارویی بخش', desc: 'تأیید چک‌لیست روزانه ترالی کد، یخچال و حضور پرسنل بخش (ب-1-1).', page: 'headnurse', measureCode: 'ب-1-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'hn_weekly_fall_braden', title: 'ممیزی ارزیابی خطر سقوط (Morse) و زخم فشاری (Braden)', desc: 'کنترل ثبت کامل فرم‌های ایمنی بیمار در پرونده بستری بخش (ب-1-4).', page: 'clinical', measureCode: 'ب-1-4-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'hn_monthly_roster', title: 'تدوین و تأیید برنامه شیفت ماهانه پرسنل بخش', desc: 'توزیع متوازن شیفت‌ها و رسیدگی به درخواست‌های مرخصی (الف-4-1).', page: 'staffshift', measureCode: 'الف-4-1-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'hn_yearly_eval', title: 'ارزیابی عملکرد و نیازسنجی آموزشی پرسنل بخش', desc: 'تکمیل فرم صلاحیت بالینی پرستاران بخش (الف-4-2).', page: 'training', measureCode: 'الف-4-2-4', priority: 'high' },
    ],
  },

  nursing_office_assistant: {
    title: 'مسئول دفتر پرستاری',
    primaryAxes: ['الف-3', 'الف-4', 'ب-1'],
    dailyDuties: [
      { key: 'noa_daily_attendance', title: 'ثبت و کنترل حضور و غیاب شیفتی کادر پرستاری', desc: 'تجمیع گزارش حضور بخش‌ها و پیگیری جابه‌جایی‌های اضطراری (الف-4-1).', page: 'shiftattendance', measureCode: 'الف-4-1-2', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'noa_weekly_records', title: 'بایگانی منظم صورت‌جلسات و چک‌لیست‌های دفتر پرستاری', desc: 'پیگیری ارسال گزارش‌های هفتگی سرپرستاران (الف-4-2).', page: 'documents', measureCode: 'الف-4-2-1', priority: 'medium' },
    ],
    monthlyDuties: [
      { key: 'noa_monthly_stats', title: 'تجمیع آمار عملکرد ماهانه بخش‌های پرستاری', desc: 'آماده‌سازی گزارش شاخص‌های پرستاری برای مترون (الف-4-2).', page: 'indicators', measureCode: 'الف-4-2-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'noa_yearly_archive', title: 'مرتب‌سازی پرونده صلاحیت‌های پرستاری برای روز ممیزی', desc: 'کنترل تکمیل مدارک پرسنلی کادر پرستاری (الف-4-2).', page: 'measures', measureCode: 'الف-4-2-4', priority: 'high' },
    ],
  },

  staff_nurse: {
    title: 'پرستار',
    primaryAxes: ['ب-1', 'ب-5'],
    dailyDuties: [
      { key: 'sn_daily_safety', title: 'رعایت شناسایی دوگانه، ایمنی دارو و ثبت گزارش شیفت', desc: 'اجرای ۵ موقعیت بهداشت دست و تحویل ایمن بیمار با روش SBAR (ب-1-1 و ب-5-2).', page: 'activities', measureCode: 'ب-1-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'sn_weekly_checklists', title: 'تکمیل چک‌لیست‌های مراقبت بالینی و گزارش خطا در صورت بروز', desc: 'مشارکت فعال در ثبت خطاها و پیشنهادهای بهبود بخش (ب-1-4).', page: 'errors', measureCode: 'ب-1-4-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'sn_monthly_learning', title: 'مطالعه مسیر آموزشی سنجه‌های پرستاری نسل ششم', desc: 'مرور نکات کلیدی سنجه‌های بالینی و ایمنی بیمار (ب-1-1).', page: 'learning', measureCode: 'ب-1-1-2', priority: 'medium' },
    ],
    yearlyDuties: [
      { key: 'sn_yearly_training', title: 'ثبت نیازسنجی آموزشی فردی و گذراندن دوره‌های الزامی', desc: 'تکمیل دوره‌های احیا، کنترل عفونت و ایمنی بیمار (الف-4-2).', page: 'training', measureCode: 'الف-4-2-4', priority: 'high' },
    ],
  },

  breastfeeding_specialist: {
    title: 'کارشناس شیر مادر',
    primaryAxes: ['ب-4'],
    dailyDuties: [
      { key: 'bf_daily_consult', title: 'مشاوره تغذیه با شیر مادر و پیگیری مادران پرخطر', desc: 'ثبت مشاوره‌های شیردهی، تماس پوست‌به‌پوست و پیگیری نوزادان (ب-4-3).', page: 'patientfollowup', measureCode: 'ب-4-3-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'bf_weekly_audit', title: 'پایش رعایت ده اقدام بیمارستان دوستدار کودک در بلوک زایمان و NICU', desc: 'تکمیل چک‌لیست مراقبت مادر و نوزاد (ب-4-1 و ب-4-2).', page: 'checklists', measureCode: 'ب-4-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'bf_monthly_committee', title: 'گزارش شاخص‌های زایمان ایمن، NICU و ترویج تغذیه با شیر مادر', desc: 'ارائه آمار سزارین، شیردهی ساعت اول و احیای نوزاد (ب-4-4).', page: 'committees', measureCode: 'ب-4-4-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'bf_yearly_cert', title: 'بازآموزی کادر مامایی و نگهداری گواهینامه دوستدار کودک', desc: 'به‌روزرسانی آموزش‌ها و مستندات محور ب-4 (ب-4-3).', page: 'measures', measureCode: 'ب-4-3-2', priority: 'high' },
    ],
  },

  hr_manager: {
    title: 'مدیر منابع انسانی',
    primaryAxes: ['الف-3', 'الف-1'],
    dailyDuties: [
      { key: 'hr_daily_checks', title: 'پایش پرونده استخدام، احراز صلاحیت و حضور کارکنان', desc: 'کنترل استعلام مدارک، گواهی سوءپیشینه و شرح وظایف بدو خدمت (الف-3-1).', page: 'hrdev', measureCode: 'الف-3-1-1', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'hr_weekly_contracts', title: 'پایش قراردادهای پیمانکاران و تأمین نیروی انسانی', desc: 'بررسی انطباق عملکرد پیمانکاران با مفاد قرارداد (الف-1-6).', page: 'vendors', measureCode: 'الف-1-6-12', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'hr_monthly_appraisals', title: 'رصد ارزیابی عملکرد، تشویق کارکنان نمونه و جانشین‌پروری', desc: 'ثبت گزارش‌های انضباطی، تقدیر و شکایات کارکنان (الف-3-3 و الف-3-4).', page: 'hrdev', measureCode: 'الف-3-3-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'hr_yearly_staffing', title: 'برآورد نیروی انسانی استاندارد و بازنگری شرح وظایف', desc: 'تطبیق ترکیب نیروی انسانی با استاندارد تخت فعال (الف-3-1).', page: 'hrdev', measureCode: 'الف-3-1-2', priority: 'critical' },
    ],
  },

  occupational_health_officer: {
    title: 'مسئول بهداشت حرفه‌ای',
    primaryAxes: ['الف-3', 'الف-2'],
    dailyDuties: [
      { key: 'oh_daily_incidents', title: 'ثبت و پیگیری مواجهات شغلی (نیدل‌استیک و حوادث کار)', desc: 'پیگیری فوری واکسیناسیون، پروفیلاکسی و تحلیل حوادث شغلی (الف-3-5).', page: 'occhealth', measureCode: 'الف-3-5-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'oh_weekly_hazards', title: 'بازرسی عوامل زیان‌آور محیط کار و تجهیزات حفاظت فردی (PPE)', desc: 'پایش ارگونومی، روشنایی، صدا و ایمنی شیمیایی بخش‌ها (الف-3-6).', page: 'occhealth', measureCode: 'الف-3-6-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'oh_monthly_exams', title: 'پایش پوشش معاینات بدو استخدام و ادواری طب کار', desc: 'به‌روزرسانی پرونده سلامت شغلی کارکنان پرخطر (الف-3-5).', page: 'occhealth', measureCode: 'الف-3-5-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'oh_yearly_measure', title: 'اندازه‌گیری سالانه عوامل زیان‌آور و گزارش کمیته حفاظت فنی', desc: 'ثبت نتایج سنجش‌های محیط کار و برنامه کنترلی سال آتی (الف-3-6).', page: 'occhealth', measureCode: 'الف-3-6-3', priority: 'critical' },
    ],
  },

  environmental_health_officer: {
    title: 'مسئول بهداشت محیط',
    primaryAxes: ['الف-6', 'ج-1'],
    dailyDuties: [
      { key: 'env_daily_water_waste', title: 'کلرسنجی روزانه آب و پایش تفکیک پسماندهای عفونی', desc: 'ثبت کلر باقیمانده، وضعیت سپتیک و جمع‌آوری ایمن پسماند (الف-6-2 و الف-6-4).', page: 'waste', measureCode: 'الف-6-4-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'env_weekly_kitchen_audit', title: 'بازرسی بهداشت آشپزخانه، رختشوی‌خانه و سرویس‌ها', desc: 'کنترل دمای یخچال‌ها، کارت سلامت پرسنل و گندزدایی سطوح (الف-6-1 و الف-6-3).', page: 'checklists', measureCode: 'الف-6-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'env_monthly_autoclave_test', title: 'آزمایش میکروبی آب، هوا و دستگاه بی‌خطرساز پسماند', desc: 'بارگذاری نتایج تست اسپور اتوکلاو/هیدروکلاو پسماند (الف-6-4).', page: 'measures', measureCode: 'الف-6-4-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'env_yearly_green', title: 'بازنگری مجوزهای زیست‌محیطی و برنامه بیمارستان سبز', desc: 'تمدید قراردادهای امحا و ارزیابی شاخص‌های سبز (الف-1-7 و الف-6-1).', page: 'documents', measureCode: 'الف-1-7-3', priority: 'critical' },
    ],
  },

  medical_equipment_engineer: {
    title: 'مسئول مهندسی تجهیزات پزشکی',
    primaryAxes: ['الف-7', 'الف-2'],
    dailyDuties: [
      { key: 'me_daily_failures', title: 'رسیدگی به خرابی‌های فوری تجهیزات سرمایه‌ای و حیاتی', desc: 'پایش ونتیلاتور، الکتروشوک، ماشین بیهوشی و تجهیزات اتاق عمل (الف-7-2).', page: 'assets', measureCode: 'الف-7-2-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'me_weekly_pm', title: 'اجرای برنامه نگهداشت پیشگیرانه (PM) تجهیزات پزشکی', desc: 'ثبت چک‌لیست‌های PM هفتگی و کنترل برچسب وضعیت دستگاه‌ها (الف-7-2).', page: 'assets', measureCode: 'الف-7-2-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'me_monthly_calib', title: 'پایش سررسید کالیبراسیون و ایمنی الکتریکی تجهیزات', desc: 'بررسی گواهی‌های کالیبراسیون منقضی‌شده و گزارش خرابی‌های تکراری (الف-7-2).', page: 'assets', measureCode: 'الف-7-2-3', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'me_yearly_inventory', title: 'به‌روزرسانی شناسنامه جامع تجهیزات و نیازسنجی خرید/اسقاط', desc: 'تطبیق موجودی سامانه با بخش‌ها و آموزش کاربری ایمن (الف-7-1).', page: 'assets', measureCode: 'الف-7-1-1', priority: 'critical' },
    ],
  },

  it_manager: {
    title: 'مدیر فناوری اطلاعات (IT)',
    primaryAxes: ['الف-5'],
    dailyDuties: [
      { key: 'it_daily_backup', title: 'پایش سلامت سرورها، HIS و پشتیبان‌گیری روزانه', desc: 'کنترل پایداری شبکه، بکاپ دیتابیس‌ها و تیکت‌های فنی بخش‌ها (الف-5-1).', page: 'measures', measureCode: 'الف-5-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'it_weekly_security', title: 'پایش امنیت سایبری، سطوح دسترسی و لاگ‌های ممیزی', desc: 'کنترل دسترسی کاربران غیرفعال و به‌روزرسانی‌های امنیتی (الف-5-2).', page: 'measures', measureCode: 'الف-5-2-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'it_monthly_dr', title: 'تست بازیابی بکاپ و پایش زمان ازکارافتادگی (Downtime)', desc: 'مستندسازی تست بازیابی اطلاعات و گزارش کمیته فناوری اطلاعات (الف-5-3).', page: 'committees', measureCode: 'الف-5-3-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'it_yearly_bcp', title: 'بازنگری طرح تداوم کسب‌وکار IT و امنیت اطلاعات', desc: 'به‌روزرسانی سیاست‌های امنیت شبکه و محرمانگی داده‌های سلامت (الف-5-2).', page: 'documents', measureCode: 'الف-5-2-2', priority: 'critical' },
    ],
  },

  medical_records_manager: {
    title: 'مسئول مدارک پزشکی و فناوری اطلاعات سلامت',
    primaryAxes: ['الف-5', 'ج-2'],
    dailyDuties: [
      { key: 'mr_daily_coding', title: 'کنترل تکمیل پرونده‌های ترخیصی و کدگذاری ICD', desc: 'پایش برگه‌های امضاشده، خلاصه پرونده و گزارش‌های عمل (الف-5-4).', page: 'measures', measureCode: 'الف-5-4-1', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'mr_weekly_audit', title: 'ممیزی کمی و کیفی پرونده‌های بالینی بخش‌ها', desc: 'ثبت نواقص مستندسازی پزشکان و پرستاران و ارجاع برای رفع نقص (الف-5-4).', page: 'checklists', measureCode: 'الف-5-4-3', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'mr_monthly_stats', title: 'ارائه گزارش آماری بیمارستان و کمیته مدارک پزشکی', desc: 'محاسبه ضریب اشغال تخت، متوسط اقامت و گزارش به معاونت درمان (الف-5-4).', page: 'indicators', measureCode: 'الف-5-4-5', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'mr_yearly_privacy', title: 'پایش محرمانگی، امحا و نگهداری قانونی پرونده‌ها', desc: 'انطباق بایگانی فیزیکی و الکترونیکی با دستورالعمل‌های وزارت بهداشت (الف-5-4).', page: 'documents', measureCode: 'الف-5-4-8', priority: 'high' },
    ],
  },

  financial_manager: {
    title: 'مدیر مالی',
    primaryAxes: ['الف-1', 'ج-1'],
    dailyDuties: [
      { key: 'fin_daily_flow', title: 'پایش جریان نقدینگی و اولویت تخصیص منابع ایمنی بیمار', desc: 'اطمینان از تأمین به‌موقع اقلام حیاتی دارو و تجهیزات (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-6', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'fin_weekly_cost', title: 'پایش بهای تمام‌شده، کسورات بیمه و مدیریت هزینه', desc: 'تحلیل علل کسورات و گزارش‌های اقتصاد درمان (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'fin_monthly_report', title: 'ارائه گزارش تراز عملکرد و انحراف بودجه به مدیریت', desc: 'ثبت گزارش ماهانه مالی و شفاف‌سازی کمک‌های مردمی/خیرین (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-7', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'fin_yearly_budget', title: 'تدوین بودجه عملیاتی همسو با برنامه استراتژیک', desc: 'تخصیص ردیف بودجه اختصاصی برای پروژه‌های کیفیت و ایمنی (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-8', priority: 'critical' },
    ],
  },

  accounting_manager: {
    title: 'مدیر حسابداری',
    primaryAxes: ['الف-1'],
    dailyDuties: [
      { key: 'accg_daily_vouchers', title: 'کنترل اسناد مالی، درآمد و پرداخت‌های روزانه', desc: 'تطبیق اسناد هزینه‌ای و درآمدی مرکز (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-6', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'accg_weekly_recon', title: 'مغایرت‌گیری حساب‌های بیمه و تأمین‌کنندگان', desc: 'کنترل مطالبات و بدهی‌های سررسیدشده (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-7', priority: 'medium' },
    ],
    monthlyDuties: [
      { key: 'accg_monthly_close', title: 'بستن حساب‌های ماهانه و تهیه گزارش هزینه بخش‌ها', desc: 'ارائه داده هزینه به واحد اقتصاد درمان (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'accg_yearly_audit', title: 'آماده‌سازی صورت‌های مالی سالانه برای حسابرسی', desc: 'تکمیل مستندات مالی اعتباربخشی (الف-1-6).', page: 'finance', measureCode: 'الف-1-6-9', priority: 'high' },
    ],
  },

  nutrition_manager: {
    title: 'مدیر تغذیه',
    primaryAxes: ['ب-1', 'ج-1', 'الف-6'],
    dailyDuties: [
      { key: 'nut_daily_trays', title: 'پایش کیفیت، دما و تطابق رژیم غذایی بیماران بستری', desc: 'کنترل برچسب رژیم درمانی و سلامت مواد غذایی آشپزخانه (ب-1-7).', page: 'checklists', measureCode: 'ب-1-7-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'nut_weekly_screen', title: 'ممیزی غربالگری تغذیه بیماران در ۲۴ ساعت اول بستری', desc: 'بررسی مشاوره‌های تغذیه بیماران پرخطر و سوءتغذیه (ب-1-7).', page: 'measures', measureCode: 'ب-1-7-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'nut_monthly_sat', title: 'تحلیل رضایت بیماران از تغذیه و بازنگری منو', desc: 'ثبت گزارش کنترل کیفی آشپزخانه و کمیته تغذیه (ج-1-3).', page: 'committees', measureCode: 'ج-1-3-1', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'nut_yearly_protocols', title: 'بازنگری پروتکل‌های تغذیه بالینی و آموزش پرسنل آشپزخانه', desc: 'به‌روزرسانی راهنمای رژیم‌های تخصصی (ب-1-7).', page: 'documents', measureCode: 'ب-1-7-3', priority: 'high' },
    ],
  },

  social_worker: {
    title: 'مددکار اجتماعی',
    primaryAxes: ['ج-1', 'ج-2', 'ب-1'],
    dailyDuties: [
      { key: 'sw_daily_cases', title: 'رسیدگی به بیماران بی‌بضاعت، آسیب‌پذیر و موارد ارجاعی', desc: 'ثبت پرونده مددکاری و هماهنگی حمایت‌های اجتماعی/مالی (ج-1-4 و ج-2-1).', page: 'patientfocus', measureCode: 'ج-1-4-1', priority: 'high' },
    ],
    weeklyDuties: [
      { key: 'sw_weekly_discharge', title: 'همراهی در برنامه‌ریزی ترخیص بیماران نیازمند حمایت', desc: 'هماهنگی با خانواده و مراکز حمایتی برای تداوم مراقبت (ب-1-9).', page: 'patientfollowup', measureCode: 'ج-2-1-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'sw_monthly_report', title: 'گزارش حمایت‌های اجتماعی و تخفیفات بیماران نیازمند', desc: 'ارائه گزارش عملکرد واحد مددکاری به مدیریت و خیرین (ج-1-4).', page: 'finance', measureCode: 'ج-1-4-2', priority: 'medium' },
    ],
    yearlyDuties: [
      { key: 'sw_yearly_network', title: 'به‌روزرسانی شبکه نهادهای حمایتی و پروتکل حمایت از آسیب‌پذیران', desc: 'تکمیل مستندات حقوق بیمار و مددکاری (ج-2-1).', page: 'measures', measureCode: 'ج-2-1-3', priority: 'high' },
    ],
  },

  logistics_manager: {
    title: 'مدیر خدمات پشتیبانی',
    primaryAxes: ['الف-2', 'الف-6', 'ج-1'],
    dailyDuties: [
      { key: 'log_daily_utilities', title: 'پایش تأسیسات حیاتی (برق اضطراری، اکسیژن، آب و تهویه)', desc: 'کنترل ژنراتور، مخازن اکسیژن و فشار مثبت/منفی بخش‌ها (الف-2-2).', page: 'assets', measureCode: 'الف-2-2-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'log_weekly_facilities', title: 'بازرسی ایمنی فیزیکی، آسانسورها و تسهیلات رفاهی مراجعین', desc: 'رفع نواقص فضاهای عمومی، تابلوهای راهنما و دسترسی معلولین (ج-1-1).', page: 'assets', measureCode: 'ج-1-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'log_monthly_pm', title: 'تست دوره‌ای سیستم اعلام/اطفای حریق و نگهداشت تأسیسات', desc: 'ثبت نتایج تست ژنراتور، کپسول‌های آتش‌نشانی و موجودی انبار (الف-2-2).', page: 'assets', measureCode: 'الف-2-2-2', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'log_yearly_safety', title: 'ارزیابی ایمنی غیرسازه‌ای و بازنگری قراردادهای پشتیبانی', desc: 'تکمیل چک‌لیست ایمنی ساختمان و تأییدیه آتش‌نشانی (الف-2-2).', page: 'disaster', measureCode: 'الف-2-2-4', priority: 'critical' },
    ],
  },

  // شش سمت اصلی زیر در نقشه نبودند و به نقشه مدیر داخلی می‌افتادند
  // (عنوان، محور و وظایف مدیر داخلی)؛ محور اصلی هرکدام همان دامنه
  // role-axes خودش است.
  pharmacist: {
    title: 'داروساز',
    primaryAxes: ['ب-6'],
    dailyDuties: [
      { key: 'pha_daily_highalert', title: 'پایش داروهای پرخطر و مشابه‌نام/مشابه‌شکل', desc: 'کنترل انبارش، برچسب‌گذاری و دسترسی داروهای پرخطر و زنجیره سرد داروخانه (ب-6-1).', page: 'pharmacy', measureCode: 'ب-6-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'pha_weekly_adr', title: 'بررسی عوارض دارویی (ADR) و فراخوان‌های دارویی', desc: 'ثبت و پیگیری عوارض ناخواسته دارو و اجرای فراخوان‌های ابلاغی (ب-6-1).', page: 'pharmacy', measureCode: 'ب-6-1-2', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'pha_monthly_formulary', title: 'بازبینی فرمولاری و کمبودهای دارویی', desc: 'به‌روزرسانی فهرست فرمولاری و پیگیری تأمین داروهای کمبودی (ب-6-1).', page: 'pharmacy', measureCode: 'ب-6-1-3', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'pha_yearly_measures', title: 'به‌روزرسانی سنجه‌های مدیریت دارویی و شواهد آن', desc: 'ثبت وضعیت سنجه‌های محور دارو و بارگذاری شواهد انبارش و توزیع ایمن (ب-6).', page: 'measures', measureCode: 'ب-6-1-4', priority: 'medium' },
    ],
  },

  lab_manager: {
    title: 'مسئول آزمایشگاه',
    primaryAxes: ['ب-8'],
    dailyDuties: [
      { key: 'lab_daily_critical', title: 'پایش مقادیر بحرانی و گزارش‌دهی به‌موقع نتایج', desc: 'اطمینان از اطلاع‌رسانی نتایج بحرانی آزمایش به پزشک معالج در مهلت مقرر (ب-8-3).', page: 'lab', measureCode: 'ب-8-3-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'lab_weekly_sampling', title: 'ممیزی نمونه‌گیری و پذیرش نمونه‌های آزمایشگاه', desc: 'بررسی رد نمونه، برچسب‌گذاری و شرایط انتقال نمونه‌ها (ب-8-1).', page: 'lab', measureCode: 'ب-8-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'lab_monthly_qc', title: 'ثبت کنترل کیفی داخلی و خارجی آزمایشگاه', desc: 'ثبت نتایج کنترل کیفی ماه و اقدام اصلاحی موارد خارج از محدوده (ب-8-2).', page: 'lab', measureCode: 'ب-8-2-1', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'lab_yearly_calibration', title: 'کالیبراسیون تجهیزات و به‌روزرسانی سنجه‌های آزمایشگاه', desc: 'تکمیل سوابق کالیبراسیون و ثبت وضعیت سنجه‌های محور آزمایشگاه (ب-8).', page: 'measures', measureCode: 'ب-8-2-2', priority: 'medium' },
    ],
  },

  imaging_manager: {
    title: 'مسئول تصویربرداری',
    primaryAxes: ['ب-7'],
    dailyDuties: [
      { key: 'img_daily_safety', title: 'پایش ایمنی پرتو بیماران و کارکنان تصویربرداری', desc: 'کنترل حفاظ‌گذاری، علائم هشدار و رعایت اصول ایمنی پرتو در شیفت (ب-7-1).', page: 'imaging', measureCode: 'ب-7-1-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'img_weekly_readiness', title: 'ممیزی آمادگی بیماران برای تصویربرداری', desc: 'بررسی آموزش و آماده‌سازی بیمار پیش از انجام تصویربرداری (ب-7-2).', page: 'imaging', measureCode: 'ب-7-2-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'img_monthly_qc', title: 'ثبت کنترل کیفی دستگاه‌ها و دزیمتری پرسنل', desc: 'ثبت کنترل کیفی دستگاه‌ها و خوانش دزیمتری ماهانه پرسنل و پیگیری موارد غیرمجاز (ب-7-3).', page: 'imaging', measureCode: 'ب-7-3-1', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'img_yearly_measures', title: 'به‌روزرسانی سنجه‌های تصویربرداری و ایمنی پرتو', desc: 'ثبت وضعیت سنجه‌های محور تصویربرداری و بارگذاری شواهد ایمنی پرتو (ب-7).', page: 'measures', measureCode: 'ب-7-3-2', priority: 'medium' },
    ],
  },

  blood_bank: {
    title: 'مسئول بانک خون',
    primaryAxes: ['ب-8'],
    dailyDuties: [
      { key: 'bb_daily_coldchain', title: 'کنترل زنجیره سرد و موجودی کیسه‌های خون', desc: 'کنترل دمای یخچال خون، موجودی و تاریخ انقضای فرآورده‌ها (ب-8-4).', page: 'blood', measureCode: 'ب-8-4-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'bb_weekly_crossmatch', title: 'ممیزی کراس‌مچ و تحویل خون به بخش‌ها', desc: 'بررسی تطابق نمونه و کیسه و مستندسازی تحویل فرآورده‌های خونی (ب-8-5).', page: 'blood', measureCode: 'ب-8-5-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'bb_monthly_hemovigilance', title: 'گزارش هموویژیلانس و عوارض انتقال خون', desc: 'ثبت و تحلیل عوارض تزریق خون و اقدامات اصلاحی آن (ب-8-6).', page: 'blood', measureCode: 'ب-8-6-1', priority: 'critical' },
    ],
    yearlyDuties: [
      { key: 'bb_yearly_measures', title: 'به‌روزرسانی سنجه‌های طب انتقال خون', desc: 'ثبت وضعیت سنجه‌های محور انتقال خون و تکمیل شواهد نظام مراقبت از خون (ب-8).', page: 'measures', measureCode: 'ب-8-6-2', priority: 'medium' },
    ],
  },

  disaster_officer: {
    title: 'مسئول بحران و بلایا',
    primaryAxes: ['الف-2'],
    dailyDuties: [
      { key: 'dis_daily_readiness', title: 'پایش آمادگی پاسخ به حوادث و بلایا', desc: 'کنترل آماده‌به‌کاری تیم واکنش، تجهیزات بحران و مسیرهای تخلیه (الف-2-3).', page: 'disaster', measureCode: 'الف-2-3-1', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'dis_weekly_hazards', title: 'پیگیری مخاطرات شناسایی‌شده و اقدامات پیشگیرانه', desc: 'بازبینی ارزیابی خطر و وضعیت رفع مخاطرات ثبت‌شده (الف-2-1).', page: 'disaster', measureCode: 'الف-2-1-1', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'dis_monthly_eop', title: 'بازبینی برنامه واکنش در بلایا (EOP) و فهرست تماس‌ها', desc: 'به‌روزرسانی برنامه آمادگی، پاسخ و بازیابی و زنجیره فراخوان (الف-2-3).', page: 'disaster', measureCode: 'الف-2-3-2', priority: 'high' },
    ],
    yearlyDuties: [
      { key: 'dis_yearly_drill', title: 'برگزاری مانور آمادگی در بلایا و تحلیل مخاطرات (HVA)', desc: 'اجرای و مستندسازی مانور سالانه و بازنگری تحلیل مخاطرات (الف-2-1).', page: 'disaster', measureCode: 'الف-2-1-5', priority: 'critical' },
    ],
  },

  anonymous_reporter: {
    title: 'گزارش‌دهنده ناشناس',
    primaryAxes: [],
    dailyDuties: [
      { key: 'anon_daily_report', title: 'گزارش ناشناس خطا و وقایع ناخواسته', desc: 'ثبت هر خطا یا واقعه ناخواسته در «گزارش خطا»؛ هدف یافتن علت است، نه مقصر (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-2', priority: 'critical' },
    ],
    weeklyDuties: [
      { key: 'anon_weekly_lessons', title: 'مرور درس‌آموخته‌های ایمنی بیمار', desc: 'مطالعه درس‌آموخته‌های منتشرشده از تحلیل وقایع و به‌کارگیری آن‌ها در شیفت (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-3', priority: 'high' },
    ],
    monthlyDuties: [
      { key: 'anon_monthly_culture', title: 'مشارکت در فرهنگ گزارش‌دهی بدون سرزنش', desc: 'تشویق همکاران به گزارش‌دهی ناشناس و ثبت پیشنهادهای ایمنی (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-5', priority: 'medium' },
    ],
    yearlyDuties: [
      { key: 'anon_yearly_review', title: 'بازبینی سالانه روند گزارش‌دهی خطا', desc: 'مرور روند گزارش‌های ایمنی و مشارکت در سنجش فرهنگ ایمنی بیمار (الف-1-5).', page: 'errors', measureCode: 'الف-1-5-6', priority: 'medium' },
    ],
  },
};

// حل کد سمت از رجیستری واحد نقش‌ها؛ نقشه محلی قبلی ۳ کد مستعار
// (hospital_admin/env_health/hr_officer) را نداشت و آن سمت‌ها به
// نقشه مدیر سیستم می‌افتادند.
function resolveDecisionRole(roleCode) {
  return registryCanonicalRole(roleCode) || roleCode;
}

function getSmartDecisions(roleCode, hospitalId, userId) {
  const periodStarts = getPeriodStarts();
  const canonicalRole = resolveDecisionRole(roleCode);
  const ownerCodes = codesForCanonical(canonicalRole).length ? codesForCanonical(canonicalRole) : [canonicalRole];
  const ownerPlaceholders = ownerCodes.map(() => '?').join(',');
  const roleCfg = ROLE_ACCREDITATION_MAP[canonicalRole] || ROLE_ACCREDITATION_MAP.admin;

  const primaryAxes = roleCfg.primaryAxes || ['الف-1'];
  // سمتی بدون محور (گزارش‌دهنده ناشناس) نباید فیلتر خالی «OR ()» بسازد.
  const axisFilters = primaryAxes.length
    ? primaryAxes.map((a) => `m.code LIKE '${String(a).replace(/'/g, '')}-%'`).join(' OR ')
    : '0';

  // ۱. سنجه‌های در معرض خطر: اولویت با سنجه‌های منتسب به responsible_role خود سمت، سپس محورهای اصلی
  const measuresAtRisk = [];
  try {
    const riskQuery = `
      SELECT m.id, m.code, COALESCE(m.statement, m.title, m.code) AS title,
             m.patient_safety_flag, m.weight_multiplier, m.responsible_role,
             COALESCE(ms.status, 'not_reviewed') AS status,
             (SELECT COUNT(*) FROM evidence_files ef
              WHERE ef.entity_type = 'measure' AND ef.entity_id = m.id AND ef.hospital_id = ?) AS evidence_count
      FROM accreditation_sections m
      LEFT JOIN measure_status ms ON ms.measure_id = m.id AND ms.hospital_id = ?
      WHERE m.level_type = 'measure'
        AND COALESCE(ms.status, 'not_reviewed') <> 'not_applicable'
        AND (m.responsible_role IN (${ownerPlaceholders}) OR (${axisFilters}))
      ORDER BY
        CASE WHEN m.responsible_role IN (${ownerPlaceholders}) THEN 0 ELSE 1 END,
        CASE
          WHEN ms.status = 'non_compliant' THEN 1
          WHEN ms.status = 'not_reviewed' OR ms.status IS NULL THEN 2
          WHEN ms.status = 'partial' THEN 3
          WHEN ms.status = 'full_compliant' AND (
            SELECT COUNT(*) FROM evidence_files ef
            WHERE ef.entity_type = 'measure' AND ef.entity_id = m.id AND ef.hospital_id = ?
          ) = 0 THEN 4
          ELSE 5
        END,
        m.patient_safety_flag DESC,
        m.weight_multiplier DESC,
        m.code ASC
      LIMIT 8
    `;
    const rows = query(riskQuery, [hospitalId, hospitalId, ...ownerCodes, ...ownerCodes, hospitalId]).rows || [];
    rows.forEach((r) => {
      let riskLabel = 'بررسی‌نشده';
      let riskClass = 'warn';
      if (r.status === 'non_compliant') {
        riskLabel = r.patient_safety_flag ? 'عدم انطباق (ایمنی بیمار ★)' : 'عدم انطباق';
        riskClass = 'danger';
      } else if (r.status === 'partial') {
        riskLabel = 'انطباق نسبی';
        riskClass = 'warn';
      } else if (r.status === 'full_compliant' && Number(r.evidence_count || 0) === 0) {
        riskLabel = r.patient_safety_flag ? 'ایمنی بیمار بدون مدرک شاهد' : 'فاقد مدرک شاهد';
        riskClass = r.patient_safety_flag ? 'danger' : 'warn';
      } else if (r.status === 'full_compliant') {
        riskLabel = 'منطبق و مستند';
        riskClass = 'ok';
      }
      measuresAtRisk.push({
        id: r.id,
        code: r.code,
        title: r.title,
        status: r.status,
        patientSafety: !!r.patient_safety_flag,
        weight: Number(r.weight_multiplier) || 1,
        isDirectOwner: ownerCodes.includes(r.responsible_role),
        evidenceCount: Number(r.evidence_count || 0),
        riskLabel,
        riskClass,
      });
    });
  } catch (e) {
    // در صورت خطا آرایه خالی برگردد
  }

  // ۲. شمارش فعالیت‌های واقعی ثبت‌شده در بازه‌های جاری
  const dailyDoneCount = countSafe(
    `SELECT COUNT(*) c FROM activity_records
     WHERE hospital_id = ? AND recorded_by = ? AND date(COALESCE(occurred_at, created_at)) >= date(?)`,
    [hospitalId, userId, periodStarts.daily]
  );

  const weeklyErrorsCount = countSafe(
    `SELECT COUNT(*) c FROM medical_error_reports
     WHERE hospital_id = ? AND date(created_at) >= date(?)`,
    [hospitalId, periodStarts.weekly]
  );

  const monthlyWalksCount = countSafe(
    `SELECT COUNT(*) c FROM management_walkarounds
     WHERE hospital_id = ? AND date(visit_date) >= date(?)`,
    [hospitalId, periodStarts.monthly]
  );

  const monthlyMinutesCount = countSafe(
    `SELECT COUNT(*) c FROM committee_meeting_minutes m
     JOIN committees c ON c.id = m.committee_id
     WHERE c.hospital_id = ? AND date(m.meeting_date) >= date(?)`,
    [hospitalId, periodStarts.monthly]
  );

  const dailyDuties = (roleCfg.dailyDuties || []).map((d, i) => ({
    ...d,
    cadence: 'daily',
    cadenceLabel: 'امروز / روزانه',
    done: dailyDoneCount > i,
  }));

  const weeklyDuties = (roleCfg.weeklyDuties || []).map((d) => ({
    ...d,
    cadence: 'weekly',
    cadenceLabel: 'هفتگی',
    done: (weeklyErrorsCount > 0 && d.page === 'errors') || (dailyDoneCount >= 3),
  }));

  const monthlyDuties = (roleCfg.monthlyDuties || []).map((d) => ({
    ...d,
    cadence: 'monthly',
    cadenceLabel: 'ماهانه',
    done: (d.page === 'committees' && monthlyMinutesCount > 0) ||
          (d.page === 'walkarounds' && monthlyWalksCount > 0),
  }));

  const yearlyDuties = (roleCfg.yearlyDuties || []).map((d) => ({
    ...d,
    cadence: 'yearly',
    cadenceLabel: 'سالانه',
    done: false,
  }));

  // ۳. تعیین اولویت طلایی امروز
  let topPriority = dailyDuties.find((d) => !d.done)
    || weeklyDuties.find((d) => !d.done)
    || monthlyDuties.find((d) => !d.done);
  if (!topPriority && dailyDuties.length > 0) {
    topPriority = { ...dailyDuties[0], isCompletedRecheck: true };
  }

  const topAction = topPriority ? {
    key: topPriority.key,
    title: topPriority.title,
    desc: topPriority.desc,
    measureCode: topPriority.measureCode,
    page: topPriority.page,
    priority: topPriority.priority || 'critical',
    cadenceLabel: topPriority.cadenceLabel,
    done: !!topPriority.done,
    aiRecommendation: `بر اساس ارزیابی هوشمند سنجه ${topPriority.measureCode} (ویرایش ششم)، انجام این اقدام در شیفت جاری بیشترین اثر را بر حفظ ایمنی بیمار و ارتقای رتبه اعتباربخشی دارد.`,
  } : null;

  return {
    roleCode: canonicalRole,
    roleTitle: roleCfg.title,
    primaryAxes,
    topAction,
    roadmap: {
      daily: dailyDuties,
      weekly: weeklyDuties,
      monthly: monthlyDuties,
      yearly: yearlyDuties,
    },
    measuresAtRisk,
    stats: {
      totalDaily: dailyDuties.length,
      doneDaily: dailyDuties.filter((d) => d.done).length,
      totalWeekly: weeklyDuties.length,
      doneWeekly: weeklyDuties.filter((d) => d.done).length,
      totalMonthly: monthlyDuties.length,
      doneMonthly: monthlyDuties.filter((d) => d.done).length,
    },
  };
}

module.exports = {
  getSmartDecisions,
  resolveDecisionRole,
  ROLE_ACCREDITATION_MAP,
};
