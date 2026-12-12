/**
 * ابزار عمومی خروجی Excel (xlsx) سازگار با فارسی RTL (تک‌شیت و چندشیت)
 * - buildXlsx(opts): سازگار با تمام مسیرهای قبلی
 * - buildMultiSheetXlsx(sheets, meta): خروجی جامع چندشیت برای بسته رسمی روز ممیزی (Phase 9)
 */
'use strict';

const ExcelJS = require('exceljs');

function addStyledSheet(wb, opts) {
  const {
    sheetName = 'Sheet1',
    columns = [],
    rows = [],
    title,
    headerColor = 'FF0F3B66',
  } = opts;

  const safeName = String(sheetName || 'Sheet')
    .replace(/[\\/*?:[\]]/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';

  const ws = wb.addWorksheet(safeName, {
    views: [{ rightToLeft: true }],
  });

  let startRow = 1;

  // تعریف ستون‌ها بدون header تا ExcelJS ردیف اول (سلول A1 عنوان) را بازنویسی نکند
  ws.columns = columns.map((c) => ({
    key: c.key,
    width: c.width || Math.max((c.header || '').length * 2, 14),
  }));

  if (title && columns.length > 0) {
    ws.mergeCells(1, 1, 1, columns.length);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = title;
    titleCell.font = { name: 'Vazirmatn', size: 13, bold: true, color: { argb: 'FF0F172A' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    ws.getRow(1).height = 30;
    startRow = 2;
  }

  columns.forEach((c, i) => {
    const cell = ws.getCell(startRow, i + 1);
    cell.value = c.header;
  });

  const hdrRowRef = ws.getRow(title ? startRow : 1);
  hdrRowRef.eachCell((cell) => {
    cell.font = { name: 'Vazirmatn', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerColor } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  hdrRowRef.height = 26;

  const dataStartRow = title ? startRow + 1 : 2;
  rows.forEach((rowData, idx) => {
    const r = ws.getRow(dataStartRow + idx);
    columns.forEach((c, ci) => {
      const cell = r.getCell(ci + 1);
      const val = rowData[c.key];
      cell.value = val !== undefined && val !== null ? val : '';
      cell.font = { name: 'Vazirmatn', size: 10, bold: !!rowData._bold };
      cell.alignment = { vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
      if (rowData._highlight) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowData._highlight } };
      } else if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
    });
    r.height = 22;
  });

  ws.views = [{ state: 'frozen', ySplit: title ? startRow : 1, rightToLeft: true }];
  return ws;
}

async function buildXlsx(opts) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'سامانه اعتباربخشی سیناپس';
  wb.created = new Date();
  addStyledSheet(wb, { ...opts, headerColor: opts.headerColor || 'FF1E40AF' });
  return wb.xlsx.writeBuffer();
}

async function buildMultiSheetXlsx(sheets, meta = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.creator || 'سامانه اعتباربخشی سیناپس (نسل ششم)';
  wb.created = new Date();
  if (meta.title) wb.title = meta.title;

  for (const sheet of sheets || []) {
    addStyledSheet(wb, sheet);
  }
  return wb.xlsx.writeBuffer();
}

module.exports = { buildXlsx, buildMultiSheetXlsx };
