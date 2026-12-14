import type { StudentInput } from '../../shared/schemas';
import { XLSX_MIME, downloadBlob } from './utils';

export interface ParsedRow { fullName: string; className: string }

const norm = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delim = [';', '\t', ','].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    for (let c = 1; c <= Math.max(row.cellCount, 3); c++) {
      const v = row.getCell(c).value;
      if (v == null) values.push('');
      else if (typeof v === 'object' && 'richText' in v) values.push(v.richText.map((t) => t.text).join(''));
      else if (typeof v === 'object' && 'result' in v) values.push(String(v.result ?? ''));
      else if (typeof v === 'object' && 'text' in v) values.push(String(v.text));
      else values.push(String(v));
    }
    rows.push(values);
  });
  return rows;
}

/** Reads CSV/XLSX. Detects a header row (Họ và tên / Lớp; an SBD column is ignored); otherwise assumes that column order. */
export async function parseStudentFile(file: File): Promise<ParsedRow[]> {
  if (file.size > 2 * 1024 * 1024) throw new Error('Tệp quá lớn (tối đa 2 MB).');
  const isXlsx = /\.xlsx$/i.test(file.name);
  if (!isXlsx && !/\.(csv|txt)$/i.test(file.name)) throw new Error('Chỉ hỗ trợ tệp .csv hoặc .xlsx.');
  const rows = (isXlsx ? await parseXlsx(await file.arrayBuffer()) : parseCsv(await file.text()))
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  let name = 0, cls = 1, start = 0;
  const head = rows[0]!.map(norm);
  const find = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h === k));
  const hn = find('hovaten', 'hoten', 'hotenhocsinh', 'ten');
  if (hn >= 0) {
    name = hn; start = 1;
    const hc = find('lop', 'tenlop');
    cls = hc >= 0 ? hc : -1;
  }
  return rows.slice(start).map((r) => ({
    fullName: (r[name] ?? '').replace(/\s+/g, ' '),
    className: (cls >= 0 ? r[cls] : '') || '12A4',
  }));
}

export interface Credential { fullName: string; className: string; username: string; password: string }

/** One-time credential sheet; generated in the browser, never stored on the server. */
export async function downloadCredentials(list: Credential[]) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Tài khoản');
  ws.columns = [
    { header: 'Họ và tên', key: 'fullName', width: 32 },
    { header: 'Lớp', key: 'className', width: 10 },
    { header: 'Tên đăng nhập', key: 'username', width: 22 },
    { header: 'Mật khẩu ban đầu', key: 'password', width: 22 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F4B' } };
  for (const c of list) ws.addRow(c);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(buf, `TAI_KHOAN_HOC_SINH_${new Date().toISOString().slice(0, 10)}.xlsx`, XLSX_MIME);
}

export type { StudentInput };
