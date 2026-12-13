import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbook, examTitle, exportFileName, type ExportRow } from '../src/lib/exportWorkbook';

const templatePath = join(process.cwd(), 'public/templates/review-template.xlsx');
const template = () => {
  const b = readFileSync(templatePath);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const period = { name: 'Cuối kì I', academicYear: '2026-2027' };

function makeRows(n: number): ExportRow[] {
  return Array.from({ length: n }, (_, i) => ({
    studentNumber: `12${String(i).padStart(4, '0')}`,
    fullName: `Nguyễn Văn ${i + 1}`,
    subject: ['Toán', 'Ngữ văn', 'Tiếng Anh'][i % 3]!,
    component: (['MULTIPLE_CHOICE', 'ESSAY', 'BOTH'] as const)[i % 3]!,
    publishedScore: ['9,8', '6,5', '7,0', '8,25'][i % 4]!,
    note: i === 2 ? 'Đã nộp lệ phí' : '',
  }));
}

async function open(buf: ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb.getWorksheet('Sheet1')!;
}

describe('title and file name', () => {
  it('rebuilds row 3 exactly like the template for Cuối kì I 2026-2027', () => {
    expect(examTitle(period)).toBe('KIỂM TRA CUỐI KÌ I NĂM HỌC 2026 - 2027');
    expect(examTitle({ name: 'Giữa kì II', academicYear: '2027 - 2028' })).toBe('KIỂM TRA GIỮA KÌ II NĂM HỌC 2027 - 2028');
    expect(examTitle({ name: 'Thi thử tốt nghiệp', academicYear: '2026-2027' })).toBe('THI THỬ TỐT NGHIỆP NĂM HỌC 2026 - 2027');
  });
  it('names the file DS_PHUC_KHAO_12A4_[PERIOD]_[YEAR].xlsx', () => {
    expect(exportFileName(period)).toBe('DS_PHUC_KHAO_12A4_CUOI_KI_I_2026-2027.xlsx');
    expect(exportFileName({ name: 'Giữa kì II', academicYear: '2026-2027' })).toBe('DS_PHUC_KHAO_12A4_GIUA_KI_II_2026-2027.xlsx');
  });
});

describe('workbook export from the original template', () => {
  it('maps columns A–H, X markers and decimal-comma scores', async () => {
    const ws = await open(await buildWorkbook(template(), period, makeRows(3)));
    const r = (n: number) => [1, 2, 3, 4, 5, 6, 7, 8].map((c) => ws.getRow(n).getCell(c).value);
    expect(r(11)).toEqual([1, '120000', 'Nguyễn Văn 1', 'Toán', 'X', null, '9,8', null]); // trắc nghiệm
    expect(r(12)).toEqual([2, '120001', 'Nguyễn Văn 2', 'Ngữ văn', null, 'X', '6,5', null]); // tự luận
    expect(r(13)).toEqual([3, '120002', 'Nguyễn Văn 3', 'Tiếng Anh', 'X', 'X', '7,0', 'Đã nộp lệ phí']); // cả hai
    expect(ws.getCell('A3').value).toBe('KIỂM TRA CUỐI KÌ I NĂM HỌC 2026 - 2027');
  });

  it('keeps titles, instructions and the header row intact', async () => {
    const original = await open(template());
    const ws = await open(await buildWorkbook(template(), period, makeRows(3)));
    for (const addr of ['A1', 'A2', 'A5', 'A7', 'A8', 'A9']) expect(ws.getCell(addr).value).toEqual(original.getCell(addr).value);
    for (let c = 1; c <= 8; c++) expect(ws.getRow(10).getCell(c).value).toEqual(original.getRow(10).getCell(c).value);
  });

  it('removes placeholder ellipses and leftover numbering below the data', async () => {
    const ws = await open(await buildWorkbook(template(), period, makeRows(3)));
    for (let r = 14; r <= 24; r++) for (let c = 1; c <= 8; c++) expect(ws.getRow(r).getCell(c).value).toBeNull();
    // No border remains on unused rows, and none are left blank inside the data.
    expect(ws.getRow(14).getCell(1).border).toEqual({});
    expect(ws.getRow(13).getCell(1).border?.top?.style).toBe('thin');
  });

  for (const n of [10, 30, 50]) {
    it(`extends the table for ${n} registrations with sequential numbering and copied formatting`, async () => {
      const original = await open(template());
      const ws = await open(await buildWorkbook(template(), period, makeRows(n)));
      for (let i = 0; i < n; i++) {
        const row = ws.getRow(11 + i);
        expect(row.getCell(1).value).toBe(i + 1);
        expect(row.getCell(3).value).toBe(`Nguyễn Văn ${i + 1}`);
        for (let c = 1; c <= 8; c++) {
          const ref = original.getRow(12).getCell(c);
          const cell = row.getCell(c);
          expect(cell.border).toEqual(ref.border);
          expect(cell.font).toEqual(ref.font);
          expect(cell.alignment).toEqual(ref.alignment);
        }
      }
      expect(ws.getRow(11 + n).getCell(1).value).toBeNull();
      expect(ws.getRow(11 + n).getCell(1).border).toEqual({});
    });
  }

  it('preserves column widths, row heights, merges, fonts and page setup', async () => {
    const original = await open(template());
    const ws = await open(await buildWorkbook(template(), period, makeRows(30)));
    for (let c = 1; c <= 8; c++) expect(ws.getColumn(c).width).toBeCloseTo(original.getColumn(c).width!, 2);
    for (const r of [7, 8, 9, 10, 11]) expect(ws.getRow(r).height).toBe(original.getRow(r).height);
    expect(Object.keys((ws.model as any).merges ?? {}).length || (ws.model as any).merges?.length).toBe(
      Object.keys((original.model as any).merges ?? {}).length || (original.model as any).merges?.length,
    );
    expect([...(ws.model as any).merges].sort()).toEqual([...(original.model as any).merges].sort());
    // Header / title styling (fonts, colours, alignment) identical to the original.
    for (const addr of ['A1', 'A2', 'A3', 'A5', 'A7', 'A8', 'A9', 'A10', 'C10', 'H10']) {
      const a = ws.getCell(addr);
      const b = original.getCell(addr);
      expect(a.font, addr).toEqual(b.font);
      expect(a.alignment, addr).toEqual(b.alignment);
      expect(a.border, addr).toEqual(b.border);
      expect(a.fill, addr).toEqual(b.fill);
    }
    expect(ws.pageSetup.paperSize).toBe(original.pageSetup.paperSize);
    expect(ws.pageSetup.orientation).toBe(original.pageSetup.orientation);
  });

  it('writes a real XLSX (zip) file', async () => {
    const buf = new Uint8Array(await buildWorkbook(template(), period, makeRows(2)));
    expect([buf[0], buf[1]]).toEqual([0x50, 0x4b]); // "PK"
  });
});
