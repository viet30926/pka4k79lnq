export type ScoreResult =
  | { ok: true; text: string; hundredths: number }
  | { ok: false; error: string };

/**
 * Parses a Vietnamese score such as "9,8", "7,0" or "8,25" using integer arithmetic only
 * (no floating point). A dot is tolerated and normalised to a decimal comma.
 * The result text keeps the decimal comma exactly as the student typed it.
 */
export function parseScore(input: string): ScoreResult {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, error: 'Vui lòng nhập điểm đã công bố.' };
  const m = /^(\d{1,2})(?:[,.](\d{1,2}))?$/.exec(raw);
  if (!m) {
    return { ok: false, error: 'Điểm không hợp lệ. Hãy nhập số có dấu phẩy, tối đa 2 chữ số thập phân (ví dụ: 7,25).' };
  }
  const whole = Number.parseInt(m[1]!, 10);
  const fraction = m[2] ?? '';
  const frac2 = fraction.padEnd(2, '0');
  const hundredths = whole * 100 + Number.parseInt(frac2, 10);
  if (hundredths > 1000) return { ok: false, error: 'Điểm phải nằm trong khoảng từ 0 đến 10.' };
  return { ok: true, text: fraction ? `${whole},${fraction}` : String(whole), hundredths };
}
