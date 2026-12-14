import { describe, expect, it } from 'vitest';
import { parseScore } from '../shared/score';
import { isoToVnLocal, vnLocalToIso, formatVnDateTime } from '../shared/time';
import { sniffImage } from '../worker/lib/image';
import { generatePassword, hashPassword, verifyPassword } from '../worker/lib/crypto';
import { isAccepting } from '../worker/routes/periods';

describe('parseScore (Vietnamese decimal comma)', () => {
  it.each([
    ['9,8', '9,8', 980],
    ['6,5', '6,5', 650],
    ['7,0', '7,0', 700],
    ['8,25', '8,25', 825],
    ['10', '10', 1000],
    ['10,00', '10,00', 1000],
    ['0', '0', 0],
    ['7.5', '7,5', 750],
    [' 5,1 ', '5,1', 510],
    ['0,07', '0,07', 7],
  ])('accepts %s', (input, text, hundredths) => {
    expect(parseScore(input)).toEqual({ ok: true, text, hundredths });
  });
  it.each(['', 'abc', '10,5', '11', '7,255', '-1', '7,', ',5', '1e1', '7,5,1', '007', '7 5'])('rejects %j', (input) => {
    expect(parseScore(input).ok).toBe(false);
  });
  it('is free of floating point drift (e.g. 8,15 and 0,29)', () => {
    expect(parseScore('8,15')).toMatchObject({ hundredths: 815 });
    expect(parseScore('0,29')).toMatchObject({ hundredths: 29 });
    expect(parseScore('4,35')).toMatchObject({ text: '4,35', hundredths: 435 });
  });
});

describe('time helpers (Asia/Ho_Chi_Minh)', () => {
  it('converts local Vietnam time to UTC and back', () => {
    expect(vnLocalToIso('2026-12-20T17:00')).toBe('2026-12-20T10:00:00.000Z');
    expect(isoToVnLocal('2026-12-20T10:00:00.000Z')).toBe('2026-12-20T17:00');
    expect(vnLocalToIso('nope')).toBeNull();
  });
  it('formats in Vietnam time', () => {
    expect(formatVnDateTime('2026-12-20T17:30:00.000Z')).toContain('21/12/2026');
  });
  it('isAccepting honours status and deadline', () => {
    const deadline = '2026-12-20T10:00:00.000Z';
    const at = Date.parse('2026-12-20T09:59:59Z');
    expect(isAccepting({ status: 'OPEN', registrationDeadline: deadline }, at)).toBe(true);
    expect(isAccepting({ status: 'OPEN', registrationDeadline: deadline }, at + 2000)).toBe(false);
    expect(isAccepting({ status: 'CLOSED', registrationDeadline: deadline }, at)).toBe(false);
  });
});

describe('image sniffing', () => {
  it('recognises JPEG, PNG and WebP by content', () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.contentType).toBe('image/jpeg');
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.contentType).toBe('image/png');
    const webp = new Uint8Array([...'RIFF'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [...'WEBP'].map((c) => c.charCodeAt(0))));
    expect(sniffImage(webp)?.contentType).toBe('image/webp');
  });
  it('rejects scripts, SVG and GIF', () => {
    const enc = new TextEncoder();
    expect(sniffImage(enc.encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(enc.encode('GIF89a......'))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
});

describe('password hashing', () => {
  it('hashes with a random salt and verifies', async () => {
    const a = await hashPassword('Mat-khau-123');
    const b = await hashPassword('Mat-khau-123');
    expect(a).not.toBe(b);
    expect(a).not.toContain('Mat-khau-123');
    expect(await verifyPassword('Mat-khau-123', a)).toBe(true);
    expect(await verifyPassword('mat-khau-123', a)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
  it('generates distinct strong passwords', () => {
    const set = new Set(Array.from({ length: 200 }, () => generatePassword(10)));
    expect(set.size).toBe(200);
    for (const p of set) expect(p).toMatch(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{10}$/);
  });
});

describe('formatVnDateTime', () => {
  it('uses dd/MM/yyyy HH:mm in Vietnam time', () => {
    expect(formatVnDateTime('2026-12-20T17:30:00.000Z')).toBe('21/12/2026 00:30');
    expect(formatVnDateTime('2026-12-20T10:05:00.000Z')).toBe('20/12/2026 17:05');
    expect(formatVnDateTime(null)).toBe('—');
  });
});

describe('Vietnamese name ordering', () => {
  it('sorts by given name, then middle name, then surname', async () => {
    const { compareVietnameseNames } = await import('../shared/vietnamese');
    const names = ['Trần Văn Dũng', 'Nguyễn Văn Bình', 'Lê Thị Bình', 'Đỗ Minh Đăng', 'Phạm Đức Anh', 'Lê Thị Bình', 'Hoàng Ánh'];
    expect([...names].sort(compareVietnameseNames)).toEqual(['Phạm Đức Anh', 'Hoàng Ánh', 'Lê Thị Bình', 'Lê Thị Bình', 'Nguyễn Văn Bình', 'Trần Văn Dũng', 'Đỗ Minh Đăng']);
  });
});
