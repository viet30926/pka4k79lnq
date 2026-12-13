import type { Component } from '../../shared/constants';

export interface ExportRow {
  studentNumber: string;
  fullName: string;
  subject: string;
  component: Component;
  publishedScore: string;
  note: string;
}

export interface ExportPeriod {
  name: string;
  academicYear: string;
}

const FIRST_DATA_ROW = 11;
const TEMPLATE_LAST_ROW = 24; // rows 21–24 hold "…" placeholders in the original template
const LAST_COLUMN = 8; // A..H

/** Row 3 of the template: "KIỂM TRA CUỐI KÌ I NĂM HỌC 2026 - 2027". */
export function examTitle(period: ExportPeriod): string {
  const name = period.name.trim();
  const prefixed = /^(giữa|cuối)\s*k[ìỳi]/i.test(name) ? `KIỂM TRA ${name}` : name;
  return `${prefixed.toLocaleUpperCase('vi-VN')} NĂM HỌC ${period.academicYear.replace(/\s*-\s*/, ' - ')}`;
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** DS_PHUC_KHAO_12A4_[PERIOD]_[ACADEMIC_YEAR].xlsx */
export function exportFileName(period: ExportPeriod): string {
  const slug = stripDiacritics(period.name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const year = period.academicYear.replace(/\s+/g, '').replace(/[^0-9-]/g, '');
  return `DS_PHUC_KHAO_12A4_${slug}_${year}.xlsx`;
}

/**
 * Fills the original school template with verified registrations.
 * The template is loaded (never recreated), so fonts, borders, widths, merges and page setup are preserved.
 */
export async function buildWorkbook(template: ArrayBuffer, period: ExportPeriod, rows: ExportRow[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(template);
  const ws = wb.getWorksheet('Sheet1') ?? wb.worksheets[0];
  if (!ws) throw new Error('Mẫu Excel không hợp lệ.');

  ws.getCell('A3').value = examTitle(period);

  // Styles of a normal body row (row 12 is a clean example: row 11 only differs by a custom height).
  const styleSource = ws.getRow(FIRST_DATA_ROW + 1);
  const bodyStyles = Array.from({ length: LAST_COLUMN }, (_, i) => structuredClone(styleSource.getCell(i + 1).style));

  const lastDataRow = FIRST_DATA_ROW + rows.length - 1;
  rows.forEach((item, index) => {
    const row = ws.getRow(FIRST_DATA_ROW + index);
    if (row.number > TEMPLATE_LAST_ROW) {
      // Extend the table beyond the template: copy the body-row formatting.
      for (let c = 1; c <= LAST_COLUMN; c++) row.getCell(c).style = structuredClone(bodyStyles[c - 1]!);
    }
    row.getCell(1).value = index + 1;
    row.getCell(2).value = item.studentNumber;
    row.getCell(3).value = item.fullName;
    row.getCell(4).value = item.subject;
    row.getCell(5).value = item.component === 'MULTIPLE_CHOICE' || item.component === 'BOTH' ? 'X' : null;
    row.getCell(6).value = item.component === 'ESSAY' || item.component === 'BOTH' ? 'X' : null;
    row.getCell(7).value = item.publishedScore; // text, keeps the Vietnamese decimal comma exactly
    row.getCell(8).value = item.note ? item.note : null;
    row.commit();
  });

  // Template rows that are not needed: drop numbering, placeholder ellipses and borders so no empty rows remain.
  for (let r = lastDataRow + 1; r <= TEMPLATE_LAST_ROW; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= LAST_COLUMN; c++) {
      const cell = row.getCell(c);
      cell.value = null;
      cell.style = {};
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return out as ArrayBuffer;
}
