/**
 * Enterprise Form Engine — Schema-Driven UI Runtime
 * Renders JSON Schema v7 into ergonomic RTL Health-Tech forms with conditional logic.
 */
(function(window) {
  'use strict';

  class EnterpriseFormEngine {
    constructor(config) {
      this.container = typeof config.container === 'string' 
        ? document.getElementById(config.container) 
        : config.container;
      this.schema = config.schema || { properties: {} };
      this.uiSchema = config.uiSchema || {};
      this.fieldRules = config.fieldRules || {};
      this.formData = Object.assign({}, config.initialData || {});
      this.onSubmit = config.onSubmit || (() => {});
      this.showActions = config.showActions !== false;
      this.elements = {};
      this.inputs = {};
      this.uid = 'ef' + Math.random().toString(36).slice(2, 8);
      // مقدار پیش‌فرض اسکیما اعمال شود، مگر داده اولیه صریح داده شده باشد
      for (const [n, d] of Object.entries(this.schema.properties || {})) {
        if (this.formData[n] === undefined && d && d.default !== undefined) this.formData[n] = d.default;
      }
    }

    render() {
      if (!this.container) return;
      this.container.innerHTML = '';

      const formEl = document.createElement('form');
      formEl.className = 'enterprise-form-root';
      formEl.setAttribute('dir', 'rtl');

      if (this.schema.title) {
        const header = document.createElement('div');
        header.className = 'ef-header';
        header.innerHTML = `<h3 class="ef-title">${this.esc(this.schema.title)}</h3>`;
        formEl.appendChild(header);
      }

      const grid = document.createElement('div');
      grid.className = 'ef-grid';

      const properties = this.schema.properties || {};
      const requiredFields = new Set(this.schema.required || []);

      for (const [fieldName, fieldDef] of Object.entries(properties)) {
        const fieldWrapper = this.createFieldElement(fieldName, fieldDef, requiredFields.has(fieldName));
        this.elements[fieldName] = fieldWrapper;
        grid.appendChild(fieldWrapper);
      }

      formEl.appendChild(grid);

      // دکمه‌های اقدام
      const actionRow = document.createElement('div');
      actionRow.className = 'ef-actions btn-row noprint';
      actionRow.innerHTML = `
        <button type="submit" class="btn btn--primary btn--md ef-submit-btn">
          <span>ثبت و ذخیره فرم</span>
        </button>
        <button type="button" class="btn btn--secondary btn--md ef-print-btn" onclick="window.print()">
          <span>🖨️ چاپ فرم</span>
        </button>
      `;

      if (this.showActions) formEl.appendChild(actionRow);

      formEl.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleSubmit();
      });

      this.container.appendChild(formEl);
      this.evaluateConditionalLogic();
    }

    createFieldElement(name, def, isRequired) {
      const wrap = document.createElement('div');
      wrap.className = 'ef-field-group';
      wrap.id = `${this.uid}-group-${name}`;

      const isReadOnly = this.fieldRules[name] === 'read_only';
      const labelText = def.title || name;
      
      const label = document.createElement('label');
      label.className = 'ef-label';
      label.innerHTML = `${this.esc(labelText)} ${isRequired && !isReadOnly ? '<span class="req">*</span>' : ''} ${isReadOnly ? '<span class="lock-tag" title="فقط خواندنی">🔒</span>' : ''}`;
      wrap.appendChild(label);

      let inputEl;

      if (def.enum) {
        inputEl = document.createElement('select');
        inputEl.className = 'ef-select';
        inputEl.innerHTML = `<option value="">-- انتخاب کنید --</option>` +
          def.enum.map(opt => `<option value="${this.esc(opt)}" ${this.formData[name] === opt ? 'selected' : ''}>${this.esc(opt)}</option>`).join('');
      } else if (def.type === 'boolean') {
        inputEl = document.createElement('input');
        inputEl.type = 'checkbox';
        inputEl.className = 'ef-checkbox';
        inputEl.checked = !!this.formData[name];
      } else if (def.maxLength && def.maxLength > 200 || this.uiSchema[name]?.['ui:widget'] === 'textarea') {
        inputEl = document.createElement('textarea');
        inputEl.className = 'ef-textarea';
        inputEl.rows = 3;
        inputEl.value = this.formData[name] ?? '';
      } else {
        inputEl = document.createElement('input');
        inputEl.type = 'text'; // عدد هم متنی است تا ارقام فارسی پذیرفته و نرمال شود؛ صفحه‌کلید عددی با inputmode می‌آید
        inputEl.className = 'ef-input';
        inputEl.value = this.formData[name] ?? '';
      }

      inputEl.name = name;
      inputEl.id = `${this.uid}-input-${name}`;
      label.setAttribute('for', inputEl.id);
      const ui = this.uiSchema[name] || {};
      if (ui['ui:placeholder'] && 'placeholder' in inputEl) inputEl.placeholder = ui['ui:placeholder'];
      if (def.type === 'number' || def.type === 'integer') {
        inputEl.setAttribute('inputmode', def.type === 'integer' ? 'numeric' : 'decimal');
        if (def.minimum !== undefined) inputEl.min = def.minimum;
        if (def.maximum !== undefined) inputEl.max = def.maximum;
        inputEl.step = def.type === 'integer' ? '1' : 'any';
      }
      if (def.minLength !== undefined) inputEl.minLength = def.minLength;
      if (def.maxLength !== undefined && inputEl.tagName !== 'SELECT') inputEl.maxLength = def.maxLength;
      if (def.pattern) inputEl.pattern = def.pattern;
      if (EnterpriseFormEngine.isJalaliField(def, ui)) {
        inputEl.setAttribute('inputmode', 'numeric');
        inputEl.setAttribute('dir', 'ltr');
        inputEl.style.textAlign = 'center';
        if (!inputEl.placeholder) inputEl.placeholder = '۱۴۰۵/۰۱/۰۱';
        inputEl.maxLength = 10;
      }
      if (isRequired && !isReadOnly) inputEl.required = true;
      if (isReadOnly) {
        inputEl.setAttribute('disabled', 'true');
        inputEl.classList.add('ef-readonly');
      }

      const sync = () => {
        if (inputEl.type !== 'checkbox' && typeof inputEl.value === 'string') {
          const norm = EnterpriseFormEngine.normalizeDigits(inputEl.value);
          if (norm !== inputEl.value && (def.type === 'number' || def.type === 'integer')) inputEl.value = norm;
        }
        this.formData[name] = inputEl.type === 'checkbox' ? inputEl.checked : inputEl.value;
        this.clearFieldError(name);
        this.evaluateConditionalLogic();
      };
      inputEl.addEventListener('input', sync);
      inputEl.addEventListener('change', sync);

      wrap.appendChild(inputEl);
      const describedBy = [];
      const help = (this.uiSchema[name] || {})['ui:help'] || def.description;
      if (help) {
        const helpEl = document.createElement('div');
        helpEl.className = 'ef-help';
        helpEl.id = `${this.uid}-help-${name}`;
        helpEl.textContent = help;
        wrap.appendChild(helpEl);
        describedBy.push(helpEl.id);
      }
      const errEl = document.createElement('div');
      errEl.className = 'ef-error';
      errEl.id = `${this.uid}-error-${name}`;
      errEl.setAttribute('role', 'alert');
      errEl.style.display = 'none';
      wrap.appendChild(errEl);
      describedBy.push(errEl.id);
      // راهنما و پیام خطا باید به خود فیلد وصل باشند تا خواننده صفحه آن‌ها را
      // همراه فیلد بخواند؛ بدون این اتصال خطا برای کاربر کم‌بینا گم می‌شود.
      inputEl.setAttribute('aria-describedby', describedBy.join(' '));
      this.inputs[name] = inputEl;
      return wrap;
    }

    evaluateConditionalLogic() {
      const properties = this.schema.properties || {};
      for (const [name, def] of Object.entries(properties)) {
        if (def.show_if) {
          const { field, equals } = def.show_if;
          const currentVal = this.formData[field];
          const shouldShow = currentVal === equals;
          const groupEl = this.elements[name];
          if (groupEl) {
            groupEl.style.display = shouldShow ? 'block' : 'none';
          }
        }
      }
    }

    isFieldVisible(name) {
      const def = (this.schema.properties || {})[name];
      if (!def || !def.show_if) return true;
      return this.formData[def.show_if.field] === def.show_if.equals;
    }

    getData() {
      const properties = this.schema.properties || {};
      const data = Object.assign({}, this.formData);
      for (const [name, def] of Object.entries(properties)) {
        // فیلد فقط‌خواندنی/مخفی و فیلد شرطیِ پنهان‌شده داده‌ی این نقش نیست؛
        // مقدار کهنه‌اش نباید همراه ثبت برود.
        if (this.fieldRules[name] === 'read_only' || this.fieldRules[name] === 'hidden' || !this.isFieldVisible(name)) {
          delete data[name];
          continue;
        }
        const el = this.inputs[name];
        if (!el) continue;
        if (def.type === 'boolean' || el.type === 'checkbox') {
          data[name] = !!el.checked;
        } else if (def.type === 'number' || def.type === 'integer') {
          if (el.value === '' || el.value == null) {
            delete data[name];
          } else {
            const raw = EnterpriseFormEngine.normalizeDigits(String(el.value)).replace(/,/g, '');
            const num = def.type === 'integer' ? parseInt(raw, 10) : Number(raw);
            data[name] = Number.isNaN(num) ? el.value : num;
          }
        } else if (EnterpriseFormEngine.isJalaliField(def, this.uiSchema[name] || {})) {
          data[name] = EnterpriseFormEngine.parseJalaliDate(el.value) || el.value;
        } else {
          data[name] = el.value;
        }
      }
      this.formData = Object.assign({}, data);
      return data;
    }

    showFieldError(name, msg) {
      const wrap = this.elements[name]; const input = this.inputs[name];
      if (input) input.setAttribute('aria-invalid', 'true');
      const err = wrap && wrap.querySelector ? wrap.querySelector('.ef-error') : null;
      if (err) { err.textContent = msg; err.style.display = 'block'; }
      if (input && input.focus) input.focus();
    }
    clearFieldError(name) {
      const wrap = this.elements[name]; const input = this.inputs[name];
      if (input) input.removeAttribute('aria-invalid');
      const err = wrap && wrap.querySelector ? wrap.querySelector('.ef-error') : null;
      if (err) { err.textContent = ''; err.style.display = 'none'; }
    }
    handleSubmit() {
      const data = this.getData();
      const required = new Set(this.schema.required || []);
      for (const [name, def] of Object.entries(this.schema.properties || {})) {
        if (!this.isFieldVisible(name)) continue;
        if (this.fieldRules[name] === 'read_only' || this.fieldRules[name] === 'hidden') continue;
        const err = EnterpriseFormEngine.validateValue({ ...def, 'ui:widget': (this.uiSchema[name] || {})['ui:widget'] }, data[name], required.has(name));
        if (err) { this.showFieldError(name, err); return; }
        this.clearFieldError(name);
      }
      this.onSubmit(data);
    }
    static isJalaliField(def, ui) {
      return !!def && (def.format === 'jalali-date' || (ui && ui['ui:widget'] === 'jalali-date') || def['ui:widget'] === 'jalali-date');
    }
    static isLeapJalali(jy) {
      const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
      const div = (a, b) => ~~(a / b);
      let jp = breaks[0], jump = 0;
      for (let i = 1; i < breaks.length; i += 1) {
        const jm = breaks[i]; jump = jm - jp;
        if (jy < jm) break;
        jp = jm;
      }
      let n = jy - jp;
      if ((jump - n) < 6) n = n - jump + div(jump + 4, 33) * 33;
      let leap = (((n + 1) % 33) - 1) % 4;
      if (leap === -1) leap = 4;
      return leap === 0;
    }
    static parseJalaliDate(v) {
      if (typeof v !== 'string') return null;
      const m = /^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/.exec(EnterpriseFormEngine.normalizeDigits(v.trim()));
      if (!m) return null;
      const jy = +m[1], jm = +m[2], jd = +m[3];
      if (jy < 1200 || jy > 1600 || jm < 1 || jm > 12 || jd < 1) return null;
      const dim = jm <= 6 ? 31 : jm <= 11 ? 30 : (EnterpriseFormEngine.isLeapJalali(jy) ? 30 : 29);
      if (jd > dim) return null;
      return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
    }
    static normalizeDigits(str) {
      return String(str == null ? '' : str)
        .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    }
    static isValidFormat(format, val) {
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
          return !!m && EnterpriseFormEngine.isValidFormat('date', m[1])
            && EnterpriseFormEngine.isValidFormat('time', m[2]) && /(Z|[+-]\d{2}:\d{2})$/i.test(val);
        }
        case 'uri': case 'uri-reference': case 'iri': {
          try { return !!new URL(val).protocol; } catch { return format === 'uri-reference' && !/\s/.test(val); }
        }
        case 'uuid': return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
        case 'ipv4': {
          const parts = val.split('.');
          return parts.length === 4 && parts.every(x => /^\d{1,3}$/.test(x) && +x <= 255);
        }
        case 'ipv6': { try { return new URL(`http://[${val}]/`).hostname.length > 2; } catch { return false; } }
        case 'hostname': return /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(val);
        case 'regex': { try { new RegExp(val); return true; } catch { return false; } }
        default: return true;
      }
    }
    // کلید یکتای مقدار برای برابری عمیق: ترتیب کلیدهای شیء نباید مهم باشد
    // (هم‌رفتار با Ajv در سرور؛ JSON.stringify خام به ترتیب کلید حساس است).
    static canonicalKey(val) {
      if (Array.isArray(val)) return `[${val.map(v => EnterpriseFormEngine.canonicalKey(v)).join(',')}]`;
      if (val && typeof val === 'object') {
        return `{${Object.keys(val).sort().map(k => `${JSON.stringify(k)}:${EnterpriseFormEngine.canonicalKey(val[k])}`).join(',')}}`;
      }
      return JSON.stringify(val);
    }
    static validateValue(def, val, isRequired) {
      const title = (def && def.title) || 'این فیلد';
      if (def === false) return `«${title}» مجاز نیست.`;
      if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
        return isRequired ? `لطفاً فیلد الزامی «${title}» را تکمیل فرمایید.` : null;
      }
      if (typeof val === 'number' && !Number.isFinite(val)) {
        return `«${title}» باید عدد باشد.`;
      }
      if (Array.isArray(def.type)) {
        const matchesType = t => t === 'null' ? val === null
          : t === 'array' ? Array.isArray(val)
          : t === 'object' ? (typeof val === 'object' && val !== null && !Array.isArray(val))
          : t === 'integer' ? Number.isInteger(val)
          : t === 'number' ? typeof val === 'number'
          : typeof val === t;
        if (!def.type.some(matchesType)) return `«${title}» قالب درستی ندارد.`;
      }
      if ((def.type === 'number' || def.type === 'integer') && typeof val !== 'number') {
        return `«${title}» باید عدد باشد.`;
      }
      if (def.type === 'string' && typeof val !== 'string') return `«${title}» باید متن باشد.`;
      if (def.type === 'boolean' && typeof val !== 'boolean') return `«${title}» باید بله/خیر باشد.`;
      if (def.type === 'array' && !Array.isArray(val)) return `«${title}» باید فهرست باشد.`;
      if (def.type === 'object' && (typeof val !== 'object' || Array.isArray(val))) return `«${title}» قالب درستی ندارد.`;
      if (typeof val === 'number') {
        if (def.type === 'integer' && !Number.isInteger(val)) return `«${title}» باید عدد صحیح باشد.`;
        if (def.minimum !== undefined && val < def.minimum) return `«${title}» نباید کمتر از ${def.minimum} باشد.`;
        if (def.maximum !== undefined && val > def.maximum) return `«${title}» نباید بیشتر از ${def.maximum} باشد.`;
        if (typeof def.exclusiveMinimum === 'number' && val <= def.exclusiveMinimum) return `«${title}» باید بیشتر از ${def.exclusiveMinimum} باشد.`;
        if (typeof def.exclusiveMaximum === 'number' && val >= def.exclusiveMaximum) return `«${title}» باید کمتر از ${def.exclusiveMaximum} باشد.`;
        if (typeof def.multipleOf === 'number' && def.multipleOf > 0) {
          const q = val / def.multipleOf;
          if (Math.abs(q - Math.round(q)) > 1e-9) return `«${title}» باید مضربی از ${def.multipleOf} باشد.`;
        }
      }
      if (Array.isArray(val)) {
        if (isRequired && val.length === 0) return `لطفاً فیلد الزامی «${title}» را تکمیل فرمایید.`;
        if (def.minItems !== undefined && val.length < def.minItems) return `«${title}» دست‌کم ${def.minItems} مورد داشته باشد.`;
        if (def.maxItems !== undefined && val.length > def.maxItems) return `«${title}» حداکثر ${def.maxItems} مورد داشته باشد.`;
        if (def.uniqueItems && new Set(val.map(v => EnterpriseFormEngine.canonicalKey(v))).size !== val.length) return `«${title}» نباید مورد تکراری داشته باشد.`;
        if (def.items === false && val.length) return `«${title}» نباید موردی داشته باشد.`;
        if (def.items && typeof def.items === 'object' && !Array.isArray(def.items)) {
          for (const item of val) {
            const err = EnterpriseFormEngine.validateValue({ title, ...def.items }, item, true);
            if (err) return err;
          }
        }
        if (Array.isArray(def.prefixItems)) {
          for (let i = 0; i < Math.min(def.prefixItems.length, val.length); i += 1) {
            const sub = def.prefixItems[i];
            if (sub === false) return `«${title}» در جایگاه ${i + 1} موردی نمی‌پذیرد.`;
            if (sub && typeof sub === 'object') {
              const err = EnterpriseFormEngine.validateValue({ title, ...sub }, val[i], true);
              if (err) return err;
            }
          }
        }
        if (def.contains !== undefined) {
          const matchCount = val.filter(item => def.contains === true
            || (def.contains && typeof def.contains === 'object'
              && !EnterpriseFormEngine.validateValue({ title, ...def.contains }, item, false))).length;
          const minContains = def.minContains !== undefined ? def.minContains : 1;
          if (matchCount < minContains) return `«${title}» دست‌کم ${minContains} مورد مطابق قالب مجاز داشته باشد.`;
          if (def.maxContains !== undefined && matchCount > def.maxContains) {
            return `«${title}» حداکثر ${def.maxContains} مورد مطابق قالب مجاز داشته باشد.`;
          }
        }
      }
      if (typeof val === 'string') {
        // طول در JSON Schema/Ajv با نقطه‌کد یونیکد شمرده می‌شود، نه واحد UTF-16؛
        // ایموجی/نویسه‌های بیرون BMP یک نویسه‌اند، نه دو.
        const codePointLength = [...val].length;
        if (def.minLength !== undefined && codePointLength < def.minLength) return `«${title}» دست‌کم ${def.minLength} نویسه باشد.`;
        if (def.maxLength !== undefined && codePointLength > def.maxLength) return `«${title}» حداکثر ${def.maxLength} نویسه باشد.`;
        if (def.pattern) {
          // pattern در JSON Schema لنگر ندارد (تطبیق جزئی، مثل Ajv سرور)؛
          // لنگرگذاری کامل مقدار معتبر سرور را در کلاینت رد می‌کرد.
          let re; try { re = new RegExp(def.pattern); } catch { return `قالب «${title}» درست نیست.`; }
          if (!re.test(val)) return `قالب «${title}» درست نیست.`;
        }
        if (EnterpriseFormEngine.isJalaliField(def, def) && !EnterpriseFormEngine.parseJalaliDate(val)) return `تاریخ شمسی «${title}» معتبر نیست؛ قالب درست: ۱۴۰۵/۰۱/۰۱`;
        if (def.format && !EnterpriseFormEngine.isValidFormat(def.format, val)) {
          const labels = { email: 'ایمیل معتبر', date: 'تاریخ معتبر (YYYY-MM-DD)', time: 'ساعت معتبر (HH:MM)', 'date-time': 'تاریخ و ساعت معتبر', uri: 'نشانی اینترنتی معتبر', uuid: 'شناسه یکتای معتبر', ipv4: 'آدرس شبکه معتبر', ipv6: 'آدرس شبکه معتبر', hostname: 'نام دامنه معتبر', regex: 'الگوی معتبر' };
          return `«${title}» باید ${labels[def.format] || 'قالب معتبر'} باشد.`;
        }
      }
      if ((def.type === 'object' || def.properties || def.patternProperties || def.required
          || def.dependentRequired || def.dependentSchemas || def.propertyNames
          || def.minProperties !== undefined || def.maxProperties !== undefined
          || def.additionalProperties !== undefined)
          && typeof val === 'object' && val !== null && !Array.isArray(val)) {
        const props = (def.properties && typeof def.properties === 'object') ? def.properties : {};
        const keyCount = Object.keys(val).length;
        if (def.minProperties !== undefined && keyCount < def.minProperties) return `«${title}» دست‌کم ${def.minProperties} فیلد داشته باشد.`;
        if (def.maxProperties !== undefined && keyCount > def.maxProperties) return `«${title}» حداکثر ${def.maxProperties} فیلد داشته باشد.`;
        for (const [key, deps] of Object.entries(def.dependentRequired || {})) {
          if (!(key in val)) continue;
          for (const dep of (Array.isArray(deps) ? deps : [])) {
            if (val[dep] === undefined || val[dep] === null || (typeof val[dep] === 'string' && val[dep].trim() === '')) {
              return `با وجود «${key}»، فیلد «${dep}» هم الزامی است.`;
            }
          }
        }
        const patternProps = Object.entries(def.patternProperties || {}).map(([pat, sub]) => {
          let re; try { re = new RegExp(pat); } catch { re = null; }
          return [re, sub];
        }).filter(([re]) => re);
        for (const [key, subVal] of Object.entries(val)) {
          if (props[key] === false) return `«${title}» فیلد «${key}» را نمی‌پذیرد.`;
          for (const [re, sub] of patternProps) {
            if (!re.test(key)) continue;
            if (sub === false) return `«${title}» فیلد «${key}» را نمی‌پذیرد.`;
            if (sub && typeof sub === 'object') {
              const err = EnterpriseFormEngine.validateValue({ title: key, ...sub }, subVal, false);
              if (err) return err;
            }
          }
        }
        for (const req of (Array.isArray(def.required) ? def.required : [])) {
          const sub = props[req] || {};
          const err = EnterpriseFormEngine.validateValue({ title: sub.title || req, ...sub }, val[req], true);
          if (err) return err;
        }
        for (const [key, sub] of Object.entries(props)) {
          if ((def.required || []).includes(key) || val[key] === undefined) continue;
          const err = EnterpriseFormEngine.validateValue({ title: (sub && sub.title) || key, ...(sub || {}) }, val[key], false);
          if (err) return err;
        }
        for (const key of Object.keys(val)) {
          if (key in props) continue;
          if (patternProps.some(([re]) => re.test(key))) continue;
          if (def.additionalProperties === false) return `«${title}» فیلد اضافی «${key}» دارد.`;
          if (def.additionalProperties && typeof def.additionalProperties === 'object') {
            const err = EnterpriseFormEngine.validateValue({ title: key, ...def.additionalProperties }, val[key], false);
            if (err) return err;
          }
        }
        if (def.propertyNames !== undefined) {
          for (const key of Object.keys(val)) {
            if (def.propertyNames === false) return `«${title}» فیلد «${key}» را نمی‌پذیرد.`;
            if (def.propertyNames && typeof def.propertyNames === 'object'
                && EnterpriseFormEngine.validateValue({ title: key, ...def.propertyNames }, key, true)) {
              return `نام فیلد «${key}» در «${title}» مجاز نیست.`;
            }
          }
        }
        for (const [key, sub] of Object.entries(def.dependentSchemas || {})) {
          if (!(key in val)) continue;
          if (sub === false) return `«${title}» با وجود «${key}» مجاز نیست.`;
          if (sub && typeof sub === 'object') {
            const err = EnterpriseFormEngine.validateValue({ title, ...sub }, val, false);
            if (err) return err;
          }
        }
      }
      if ('const' in def && EnterpriseFormEngine.canonicalKey(val) !== EnterpriseFormEngine.canonicalKey(def.const)) return `«${title}» باید مقدار ثابت مجاز باشد.`;
      if (def.enum && !def.enum.some(e => EnterpriseFormEngine.canonicalKey(e) === EnterpriseFormEngine.canonicalKey(val))) return `«${title}» باید یکی از گزینه‌های مجاز باشد.`;
      const subErr = sub => sub === true ? null
        : sub === false ? `«${title}» مجاز نیست.`
        : (sub && typeof sub === 'object')
          ? EnterpriseFormEngine.validateValue({ title, ...sub }, val, false)
          : null;
      if (Array.isArray(def.allOf)) {
        for (const sub of def.allOf) { const err = subErr(sub); if (err) return err; }
      }
      if (Array.isArray(def.anyOf) && def.anyOf.length && !def.anyOf.some(sub => !subErr(sub))) {
        return `«${title}» با هیچ‌یک از قالب‌های مجاز نمی‌خواند.`;
      }
      if (Array.isArray(def.oneOf) && def.oneOf.length
          && def.oneOf.filter(sub => !subErr(sub)).length !== 1) {
        return `«${title}» باید دقیقاً با یکی از قالب‌های مجاز بخواند.`;
      }
      if (def.not !== undefined && !subErr(def.not)) return `«${title}» قالب مجاز ندارد.`;
      if (def.if !== undefined) {
        const conditionMet = !subErr(def.if);
        if (conditionMet && def.then !== undefined) { const err = subErr(def.then); if (err) return err; }
        if (!conditionMet && def.else !== undefined) { const err = subErr(def.else); if (err) return err; }
      }
      return null;
    }

    esc(str) {
      return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    }
  }

  window.EnterpriseFormEngine = EnterpriseFormEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = EnterpriseFormEngine;
})(typeof window !== 'undefined' ? window : globalThis);
