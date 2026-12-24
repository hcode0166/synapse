/**
 * Hospital Accreditation Platform - Main App (SQLite)
 */
const express = require('express');
require('express-async-errors');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const config = require('./config/app');
const { setupSecurity } = require('./middleware/security');

function logProcessError(kind, err) {
  console.error(`[Process] ${kind}:`, err && err.stack ? err.stack : err);
  try {
    const { query } = require('./config/database-sqlite');
    const { uuid } = require('./utils/db');
    query(
      `INSERT INTO error_log (id, hospital_id, user_id, method, route, status_code, message, stack, ip_address)
       VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, NULL)`,
      [uuid(), 'PROCESS', kind, 0, String((err && err.message) || err).slice(0, 2000), String((err && err.stack) || '').slice(0, 4000)]
    );
  } catch (logErr) {
    console.error('[Process] Failed to persist process-level error log:', logErr.message);
  }
}

process.on('unhandledRejection', (reason) => {
  logProcessError('unhandledRejection', reason);
});

process.on('uncaughtException', (err) => {
  logProcessError('uncaughtException', err);
  console.error('[Process] uncaughtException — در حال خروج کنترل‌شده...');
  process.exit(1);
});

const app = express();

// [SYNAPSE_SUBPATH_MIDDLEWARE]
// پشتیبانی هم‌زمان از مسیر ریشه (/) و زیرمسیر (/synapse) حتی زمانی که BASE_PATH تنظیم نشده است
// تا ارجاع‌های استاتیک /synapse/dist/* در index.html و catalog.html روی اجرای پیش‌فرض npm start خطای ۴۰۴ ندهند.
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const SUBPATH_PREFIXES = Array.from(new Set([BASE_PATH, '/synapse'].filter(Boolean)));
app.use((req, res, next) => {
  for (const pfx of SUBPATH_PREFIXES) {
    if (req.url === pfx) {
      return res.redirect(301, pfx + '/');
    }
    if (req.url.startsWith(pfx + '/') || req.url.startsWith(pfx + '?')) {
      req.url = req.url.slice(pfx.length) || '/';
      break;
    }
  }
  next();
});

if (process.env.TRUST_PROXY !== '0') {
  app.set('trust proxy', 1);
}
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(cookieParser());
setupSecurity(app);

// MCP مستقیم روی همین دامنه (بدون تونل): پروکسی به سرور MCP محلی روی 8765.
// قبل از body parser ثبت می‌شود تا بدنه خام JSON-RPC دست‌نخورده برسد.
// احراز هویت OAuth 2.1 داخل خود سرور MCP انجام می‌شود؛ مسیرهای کشف و
// ثبت/مجوز/توکن OAuth هم به همان سرور محلی پروکسی می‌شوند.
app.all([
  '/mcp',
  '/.well-known/oauth-protected-resource',
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server',
  '/.well-known/openid-configuration',
  '/oauth/register',
  '/oauth/authorize',
  '/oauth/token',
], (req, res) => {
  const http = require('http');
  const headers = { ...req.headers, host: 'hssn.kdns.fr' };
  delete headers['content-length'];
  const upstream = http.request(
    { host: '127.0.0.1', port: 8765, path: req.originalUrl, method: req.method, headers },
    (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.status(502).json({ error: 'MCP در دسترس نیست' });
    else res.end();
  });
  req.pipe(upstream);
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

app.get('/sw.js', (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  res.set('Service-Worker-Allowed', '/');
  res.type('application/javascript');
  res.sendFile(path.join(__dirname, '../public/sw.js'));
});

// Phase 9: ساخت و همگام‌سازی خودکار باندل‌های CSS/JS (تبدیل ۱۱۱ درخواست به ۳ فایل فشرده)
const frontendBundler = require('./services/frontend-bundler');
let bundleManifest = null;
try {
  bundleManifest = frontendBundler.ensureBundles();
} catch (err) {
  console.error('[Bundler] ❌ خطا در ساخت باندل فرانت‌اند:', err && err.message ? err.message : err);
}

const INDEX_HTML_PATH = path.join(__dirname, '../public/index.html');
function sendBundledIndex(req, res) {
  try {
    const m = bundleManifest || frontendBundler.getManifest();
    let html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    html = html
      .replace(/__CSS_HASH__/g, (m && m.hashes && m.hashes.css) || 'p9')
      .replace(/__MOD_HASH__/g, (m && m.hashes && m.hashes.modules) || 'p9')
      .replace(/__APP_HASH__/g, (m && m.hashes && m.hashes.app) || 'p9');
    res.set('Cache-Control', 'no-cache, must-revalidate');
    res.type('text/html; charset=utf-8').send(html);
  } catch (err) {
    res.sendFile(INDEX_HTML_PATH);
  }
}

app.get(['/', '/index.html'], sendBundledIndex);

app.use(express.static(path.join(__dirname, '../public'), {
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (/[\\/](dist|fonts|img|bg)[\\/]/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  },
}));

const uploadDir = path.resolve(config.upload.dir);
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

/* ---------- راه‌اندازیِ خودکارِ دیتابیسِ خالی ---------- */
function bootstrapEmptyDatabase() {
  const { db } = require('./config/database-sqlite');
  let hasCore = false;
  try {
    hasCore = !!db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='hospitals'").get();
  } catch (e) { hasCore = false; }
  if (hasCore) return;

  console.log('[Boot] دیتابیس خالی است — راه‌اندازیِ اولیه یک‌بار اجرا می‌شود…');
  const { execFileSync } = require('child_process');
  const steps = ['migrate-sqlite.js', 'seed.js', 'migrate-multi-tenant.js', 'migrate-roles.js'];
  for (const f of steps) {
    const script = path.join(__dirname, '..', 'database', f);
    if (!fs.existsSync(script)) continue;
    try {
      execFileSync(process.execPath, [script], { stdio: 'inherit', env: process.env });
      console.log(`[Boot] ✅ ${f}`);
    } catch (err) {
      console.error(`[Boot] ❌ ${f} شکست خورد:`, err.message);
      break;
    }
  }
}

const seedFailures = [];
function seedFail(name, err) {
  seedFailures.push(name);
  console.error('[Boot] ❌ ' + name + ' — ' + ((err && err.message) || String(err)));
}

/* ---------- گاردِ دادهٔ نمایشی ---------- */
const DEMO_MARKER_USERNAME = 'hospital3_admin';
function demoDataAllowed() {
  const flag = String(process.env.SEED_DEMO_DATA || '').trim();
  if (flag === '1') return true;
  if (flag === '0') return false;
  try {
    const { db } = require('./config/database-sqlite');
    return !!db.prepare('SELECT 1 FROM users WHERE username = ? LIMIT 1').get(DEMO_MARKER_USERNAME);
  } catch (e) { return false; }
}

try { bootstrapEmptyDatabase(); }
catch (err) { seedFail('bootstrapEmptyDatabase failed:', err); }

// اجرای هوشمند و نسخه‌بندی‌شدهٔ مهاجرت‌ها و سیدها (Phase 2 — جدول schema_migrations)
// روی ری‌استارت‌های معمولی Passenger در کمتر از ۵ میلی‌ثانیه رد می‌شود و فقط گام‌های تازه را اجرا می‌کند.
try {
  require('../database/boot-migrations').runBootMigrations({
    demoAllowed: demoDataAllowed(),
    onFailure: (stepName, err) => seedFail(stepName, err),
  });
} catch (err) {
  seedFail('boot-migrations runner failed:', err);
}

// زمان‌بند فقط برای کانال‌های خروجی (ایمیل/پیامک)
try { require('./services/reminder-cron').startCron(); }
catch (err) { seedFail('Reminder cron start failed:', err); }

// بکاپ خودکار روزانه‌ی دیتابیس
try { require('./services/backup-cron').startAutoBackup(); }
catch (err) { seedFail('Auto-backup cron start failed:', err); }

// چک‌پوینت خودکار WAL
try {
  const { db } = require('./config/database-sqlite');
  require('./services/wal-checkpoint').startWalCheckpoint(db);
} catch (err) { seedFail('WAL checkpoint start failed:', err); }

// ساعتِ مرجع
app.get('/api/server-time', (req, res) => {
  const { tehranNow, tehranTodayStr, todayJalali, JMONTHS } = require('./config/jalali');
  const t = tehranNow();
  const j = todayJalali();
  res.set('Cache-Control', 'no-store');
  res.json({
    utc: new Date().toISOString(),
    epoch_ms: Date.now(),
    tehran_date: tehranTodayStr(),
    tehran_time: `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`,
    jalali: { jy: j.jy, jm: j.jm, jd: j.jd, month_name: JMONTHS[j.jm - 1] },
  });
});

app.get('/api/site-contact', (req, res) => {
  res.json({
    email: process.env.SUPPORT_EMAIL || null,
    phone: process.env.SUPPORT_PHONE || null,
  });
});

const pkg = require('../package.json');
app.get('/healthz', (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { query } = require('./config/database-sqlite');
    query('SELECT 1');
    res.json({ status: 'ok', uptime_seconds: Math.round(process.uptime()), version: pkg.version, env: config.env });
  } catch (err) {
    res.status(503).json({ status: 'error', error: 'اتصال دیتابیس برقرار نیست' });
  }
});

app.get('/api/version', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ name: pkg.name, version: pkg.version, node: process.version, env: config.env });
});

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/super', require('./routes/super'));
app.use('/api/entry', require('./routes/entry'));
app.use('/api/copilot', require('./routes/copilot'));
app.use('/api/clinical', require('./routes/clinical'));
app.use('/api', require('./routes/directives'));
app.use('/api', require('./modules'));
app.use('/api', require('./routes/export'));
app.use('/api', require('./routes/notifications'));

// درگاه‌های عمومی — نشانی‌های تمیز و قابل QR، بدون ورود و بدون بارگذاری پوسته‌ی SPA.
const PUBLIC_PAGES = {
  'services': 'services-public.html',
  'fmea': 'fmea-public.html',
  'error-report': 'error-report-public.html',
  'complaint': 'complaint-public.html',
  'satisfaction': 'satisfaction-public.html',
};
Object.entries(PUBLIC_PAGES).forEach(([slug, file]) => {
  app.get(`/public/${slug}/:hospitalId`, (req, res) => {
    res.sendFile(path.join(__dirname, '../public', file));
  });
});

const STATIC_ASSET_EXT = /\.(js|mjs|css|map|json|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico|pdf|txt|xml|webmanifest)$/i;

// Serve SPA
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  if (STATIC_ASSET_EXT.test(req.path)) {
    return res.status(404).type('text/plain; charset=utf-8').send('یافت نشد');
  }
  sendBundledIndex(req, res);
});

app.use((req, res) => res.status(404).json({ error: 'یافت نشد' }));

// میان‌افزار نهایی خطا
app.use((err, req, res, next) => {
  console.error('[App] Error:', err.message);
  let statusCode = 500;
  let userMessage = 'خطای داخلی سرور';
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) { statusCode = 400; userMessage = 'JSON نامعتبر'; }
  else if (err.code === 'LIMIT_FILE_SIZE') { statusCode = 400; userMessage = 'حجم فایل زیاد است'; }
  else if (typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
    statusCode = err.status;
    userMessage = err.message || 'درخواست نامعتبر است';
  }
  else if (err.name === 'ZodError' || err.name === 'ValidationError' || (err.message && err.message.includes('ساختار استاندارد فرم همخوانی ندارند'))) {
    statusCode = 400;
    userMessage = err.message || 'اطلاعات ارسالی نامعتبر است';
  }

  try {
    const { query } = require('./config/database-sqlite');
    const { uuid } = require('./utils/db');
    query(
      `INSERT INTO error_log (id, hospital_id, user_id, method, route, status_code, message, stack, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid(),
        req.user?.hospital_id || null,
        req.user?.id || null,
        req.method,
        req.originalUrl || req.path,
        statusCode,
        String(err.message || err).slice(0, 2000),
        String(err.stack || '').slice(0, 4000),
        req.ip || null,
      ]
    );
  } catch (logErr) {
    console.error('[App] Failed to persist error log:', logErr.message);
  }

  res.status(statusCode).json({ error: userMessage });
});

if (seedFailures.length) {
  console.error('[Boot] ⚠️ ' + seedFailures.length + ' مورد از زنجیرهٔ seed ناموفق بود: ' + seedFailures.join(' | '));
} else {
  console.log('[Boot] ✅ همه‌ی مراحل seed بدون خطا اجرا شد');
}
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log('============================================');
  console.log(`  Hospital Platform running on port ${config.port}`);
  console.log(`  Environment: ${config.env}`);
  console.log('============================================');
});

process.on('SIGTERM', () => { server.close(() => process.exit(0)); });
process.on('SIGINT', () => { server.close(() => process.exit(0)); });

module.exports = app;
