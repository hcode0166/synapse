/* ابزارهای مشترک کاتالوگ — DOM، قالب‌بندی فارسی، اعلان، کپی و درخشش. */
(function () {
  'use strict';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fa(n) { return String(n).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; }); }

  /* نرمال‌سازی جست‌وجوی فارسی: ي/ك عربی، ة/ؤ، ارقام فارسی/عربی،
   * نیم‌فاصله و فاصله‌های تکراری — تا «ب-5-4-1» و «ب-۵-۴-۱» و
   * «مي‌شود» و «می شود» هر دو پیدا شوند. */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/إ|أ|آ/g, 'ا').replace(/ۀ/g, 'ه')
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .replace(/‌/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
  /* تطابق چندواژه‌ای: همه واژه‌های پرس‌وجو باید در متن باشند. */
  function matchQ(hay, q) {
    var h = norm(hay), toks = norm(q).split(' ').filter(Boolean);
    if (!toks.length) return true;
    /* «پیشگیری» و «پیش‌گیری» یکی‌اند: علاوه بر متن عادی، نسخهٔ بدون فاصله هم مقایسه می‌شود */
    var hc = h.replace(/\s+/g, '');
    return toks.every(function (t) { return h.indexOf(t) !== -1 || hc.indexOf(t) !== -1; });
  }
  function faW(w) { return fa(String(w)).replace('.', '٫'); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  }

  function icon(n) {
    try { return (typeof window.ic === 'function') ? window.ic(n) : ''; }
    catch (e) { return ''; }
  }

  function flash(sel) {
    var el = $(sel); if (!el) return;
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 2600);
  }

  function legacyCopy(text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      done();
    } catch (e) { toast('کپی نشد — دستی انتخاب کنید'); }
  }
  function copy(text, msg) {
    function done() { toast(msg || 'کپی شد'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else legacyCopy(text, done);
  }

  window.CatalogUtils = {
    $: $, $$: $$, esc: esc, fa: fa, faW: faW, norm: norm, matchQ: matchQ,
    toast: toast, debounce: debounce, icon: icon, flash: flash, copy: copy
  };
})();
