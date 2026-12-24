/**
 * Admin Form Builder
 */
function renderFormBuilder() {
  $('content').innerHTML = `
    <div class="panel g">
      <div class="sec-h"><h1>فرم‌ساز پیشرفته (Form Builder)</h1></div>
      <div class="docgrid" style="margin-bottom:14px">
        <div class="fg" style="grid-column:span 2"><label>نام فرم *</label><input id="fb_title" placeholder="مثلاً: فرم ارزیابی و ممیزی بالینی"></div>
        <div class="fg"><label>شماره نسخه (Version)</label><input type="number" id="fb_version_no" min="1" value="1" style="direction:ltr;text-align:center"></div>
        <div class="fg"><label>شماره ویرایش (Revision)</label>${typeof revisionSelectHtml === 'function' ? revisionSelectHtml('fb_revision_no', 0) : '<select id="fb_revision_no"><option value="0">نسخه اولیه</option></select>'}</div>
      </div>
      
      <div id="fb_fields" style="margin:20px 0; padding:15px; border:1px solid #ccc; min-height:100px;">
         <!-- Fields will be added here -->
      </div>

      <div style="margin-bottom: 20px;">
        <button class="btn btn-o btn-sm" onclick="fbAddField('text')">+ متن</button>
        <button class="btn btn-o btn-sm" onclick="fbAddField('number')">+ عدد</button>
        <button class="btn btn-o btn-sm" onclick="fbAddField('jalali-date')">+ تاریخ</button>
        <button class="btn btn-o btn-sm" onclick="fbAddField('select')">+ لیست</button>
        <button class="btn btn-o btn-sm" onclick="fbAddField('textarea')">+ متن بلند</button>
        <button class="btn btn-o btn-sm" onclick="fbAddField('checkbox')">+ چک‌باکس</button>
      </div>

      <button class="btn btn-g" onclick="fbSaveForm()">ذخیره و انتشار</button>
    </div>
  `;
  window.FB_FIELDS = [];
}

function fbParseOptions(text) {
  const seen = new Set(); const out = [];
  for (const raw of String(text || '').split(/[\n,،;؛]+/)) {
    const opt = raw.trim();
    if (opt && !seen.has(opt)) { seen.add(opt); out.push(opt); }
  }
  return out;
}

let FB_SEQ = 0;
function fbAddField(type) {
  // Date.now به‌تنهایی در کلیک‌های سریع تکراری می‌شد و فیلد قبلی را در اسکیما بازنویسی می‌کرد
  const id = 'f_' + Date.now() + '_' + (++FB_SEQ);
  const field = { id, type, title: 'فیلد ' + type };
  if (type === 'select') field.optionsText = 'گزینه ۱\nگزینه ۲\nگزینه ۳';
  window.FB_FIELDS.push(field);
  fbRenderFields();
}

function fbRenderFields() {
  const box = $('fb_fields');
  box.innerHTML = window.FB_FIELDS.map((f, i) => `
    <div style="display:flex; gap:10px; margin-bottom:10px; align-items:center; flex-wrap:wrap;">
      <span>نوع: ${f.type}</span>
      <input type="text" value="${esc(f.title)}" onchange="window.FB_FIELDS[${i}].title=this.value" placeholder="عنوان فیلد">
      <label><input type="checkbox" ${f.required ? 'checked' : ''} onchange="window.FB_FIELDS[${i}].required=this.checked"> اجباری</label>
      <button class="btn btn-r btn-sm" onclick="window.FB_FIELDS.splice(${i},1);fbRenderFields()">حذف</button>
      ${f.type === 'select' ? `<textarea rows="3" style="flex-basis:100%" placeholder="هر گزینه در یک خط" onchange="window.FB_FIELDS[${i}].optionsText=this.value">${esc(f.optionsText || '')}</textarea>` : ''}
    </div>
  `).join('');
}

async function fbSaveForm() {
  const title = $('fb_title').value.trim();
  if (!title) return alert('نام فرم را وارد کنید');
  
  const schema = {
    title,
    type: 'object',
    properties: {},
    required: []
  };

  const uiSchema = {};

  if (!window.FB_FIELDS.length) return alert('دست‌کم یک فیلد به فرم اضافه کنید');
  for (const f of window.FB_FIELDS) {
    if (!String(f.title || '').trim()) return alert('عنوان همه فیلدها را وارد کنید');
    if (f.type === 'select' && !fbParseOptions(f.optionsText).length) return alert('برای فیلد لیست «' + f.title + '» دست‌کم یک گزینه وارد کنید');
    let propType = 'string';
    if (f.type === 'number') propType = 'number';
    if (f.type === 'checkbox') propType = 'boolean';
    
    schema.properties[f.id] = { type: propType, title: f.title };
    
    if (f.type === 'textarea') uiSchema[f.id] = { 'ui:widget': 'textarea' };
    if (f.type === 'jalali-date') { uiSchema[f.id] = { 'ui:widget': 'jalali-date' }; schema.properties[f.id].format = 'jalali-date'; }
    if (f.type === 'select') {
      schema.properties[f.id].enum = fbParseOptions(f.optionsText);
      uiSchema[f.id] = { 'ui:widget': 'select' };
    }
    
    if (f.required) schema.required.push(f.id);
  }

  try {
    const res = await API.post('/forms', {
      title,
      slug: 'form_' + Date.now(),
      description: 'ساخته شده با Form Builder',
      initial_schema: schema,
      initial_ui_schema: uiSchema
    });
    alert('فرم با موفقیت ذخیره شد!');
  } catch (e) {
    alert('خطا در ذخیره فرم: ' + e.message);
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { fbParseOptions };
