/**
 * Security middleware - simplified (no external CDN deps)
 */
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('../config/app');

function setupSecurity(app) {
  app.use(helmet({
    // CSP فعال طبق الزام بخش ۵ PROJECT_SPEC.md - سخت‌گیرانه اما سازگار با SPA فعلی
    // توجه: چون این SPA از onclick inline در HTML تولیدشده استفاده می‌کند، فعلاً 'unsafe-inline'
    // برای script-src لازم است؛ در فاز بعدی توصیه می‌شود onclick ها به addEventListener منتقل شوند
    // تا بشود 'unsafe-inline' را کامل حذف کرد. تا آن زمان، دادهٔ سروری داخل رشتهٔ onclick
    // با jsArg (نه esc) فرار می‌کند تا unsafe-inline راه سوءاستفادهٔ قابل‌توجهی نداشته باشد.
    // نکته مهم: helmet به‌صورت پیش‌فرض script-src-attr را جدا از script-src به 'none' تنظیم می‌کند
    // (حتی وقتی script-src شامل unsafe-inline باشد) و چون این SPA کاملاً روی onclick تکیه دارد،
    // بدون این خط صریح، هیچ‌کدام از دکمه‌ها/فرم‌ها در مرورگرهای امروزی کار نمی‌کردند.
    // نکته دوم: helmet به‌صورت پیش‌فرض دستور upgrade-insecure-requests را به CSP اضافه می‌کند که
    // مرورگر را وادار می‌کند همه زیرمنابع (js/css) را حتی روی دامنه HTTP-only به HTTPS ارتقا دهد.
    // وقتی سایت پشت HTTPS واقعی نیست (مثلاً اجرای مستقیم روی IP:Port بدون گواهی SSL)، این باعث
    // خطای ERR_SSL_PROTOCOL_ERROR روی app.js/app.css می‌شود و کل صفحه در حال «بارگذاری» گیر می‌کند.
    // پس این دستور فقط در production (پشت HTTPS واقعی مثل Railway) فعال است.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameSrc: ["'none'"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: (config.isProduction && (process.env.RAILWAY_ENVIRONMENT || process.env.FORCE_HTTPS === '1')) ? [] : null,
      },
    },
    hsts: config.isProduction ? undefined : false,
    crossOriginEmbedderPolicy: false,
  }));

  const jwt = require('jsonwebtoken');
  const limiterOpts = {
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    message: { error: 'درخواست زیاد. صبر کنید' },
    standardHeaders: true,
    legacyHeaders: false,
  };

  // فقط کوکی دارای امضای معتبر JWT وارد سطل کاربر می‌شود تا کوکی جعلی تصادفی نتواند سطل IP را دور بزند.
  const perUserLimiter = rateLimit({
    ...limiterOpts,
    keyGenerator: req => 'u:' + (req._verifiedRateUid || 'anon'),
  });

  const perIpLimiter = rateLimit(limiterOpts);

  app.use('/api/', (req, res, next) => {
    const token = (req.cookies && req.cookies[config.jwt.cookieName]) ||
      (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    if (token) {
      try {
        const p = jwt.verify(token, config.jwt.secret);
        if (p && p.id) {
          req._verifiedRateUid = String(p.id);
          return perUserLimiter(req, res, next);
        }
      } catch (e) { /* invalid token falls back to perIpLimiter */ }
    }
    return perIpLimiter(req, res, next);
  });

  const loginLimiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.loginMax,
    message: { error: 'تلاش‌های زیاد. ۱۵ دقیقه صبر کنید' },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
  });
  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth/super-login', loginLimiter);

  const tileLoginLimiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.tileLoginMax,
    message: { error: 'تلاش‌های زیاد. ۱۵ دقیقه صبر کنید' },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
  });
  app.use('/api/entry/role-login', tileLoginLimiter);
  app.use('/api/auth/dev-login', tileLoginLimiter);

  const publicFormLimiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.publicFormMax,
    message: { error: 'ارسال‌های زیاد. کمی بعد دوباره تلاش کنید' },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/public/', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    return publicFormLimiter(req, res, next);
  });

  const allowedExtra = String(process.env.CSRF_TRUSTED_ORIGINS || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  app.use('/api/', (req, res, next) => {
    try {
      if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
      const origin = req.headers.origin || null;
      const referer = req.headers.referer || req.headers.referrer || null;
      if (!origin && !referer) return next();
      const want = origin || referer;
      let wantHost = null;
      try { wantHost = new URL(want).host.toLowerCase(); } catch (e) { return res.status(403).json({ error: 'مبدأ درخواست نامعتبر است' }); }
      const hostNow = String(req.headers.host || '').toLowerCase();
      const baseHost = (() => { try { return new URL(config.baseUrl).host.toLowerCase(); } catch (e) { return null; } })();
      const devHosts = config.isProduction ? [] : ['localhost:3000', '127.0.0.1:3000'];
      const ok = [hostNow, baseHost]
        .concat(devHosts)
        .concat(allowedExtra.map(s => s.toLowerCase()))
        .filter(Boolean)
        .some(h => wantHost === h);
      if (!ok) return res.status(403).json({ error: 'مبدأ درخواست مجاز نیست' });
      return next();
    } catch (e) { return next(); }
  });
}

module.exports = { setupSecurity };
