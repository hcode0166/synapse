'use strict';
/** بررسی قالب‌های استاندارد JSON Schema که Ajv بدون ajv-formats نادیده می‌گیرد.
 * قالب ناشناخته (مثل jalali-date که جای دیگر بررسی می‌شود) رد نمی‌شود. */
function isValidFormat(format, val) {
  if (typeof val !== 'string') return true;
  switch (format) {
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
      if (!m) return false;
      const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
    }
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/.test(val);
    case 'date-time': {
      const m = /^(\d{4}-\d{2}-\d{2})[Tt ](.+)$/.exec(val);
      return !!m && isValidFormat('date', m[1]) && isValidFormat('time', m[2]) && /(Z|[+-]\d{2}:\d{2})$/i.test(val);
    }
    case 'uri': case 'uri-reference': case 'iri': {
      try { const u = new URL(val); return !!u.protocol; } catch { return format === 'uri-reference' && !/\s/.test(val); }
    }
    case 'uuid': return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
    case 'ipv4': {
      const p = val.split('.');
      return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x <= 255 && String(+x) === x.replace(/^0+(?=\d)/, ''));
    }
    case 'ipv6': {
      try { return new URL(`http://[${val}]/`).hostname.length > 2; } catch { return false; }
    }
    case 'hostname': return /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(val);
    case 'regex': { try { new RegExp(val); return true; } catch { return false; } }
    default: return true;
  }
}
const FORMAT_LABELS = {
  email: 'ایمیل معتبر', date: 'تاریخ معتبر (YYYY-MM-DD)', time: 'ساعت معتبر (HH:MM)',
  'date-time': 'تاریخ و ساعت معتبر', uri: 'نشانی اینترنتی معتبر', uuid: 'شناسه یکتای معتبر',
  ipv4: 'آدرس شبکه معتبر', ipv6: 'آدرس شبکه معتبر', hostname: 'نام دامنه معتبر', regex: 'الگوی معتبر',
};
module.exports = { isValidFormat, FORMAT_LABELS };
