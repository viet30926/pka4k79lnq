const collator = new Intl.Collator('vi', { sensitivity: 'variant' });

/** Splits a Vietnamese full name into words (collapsing whitespace). */
export function nameTokens(fullName: string): string[] {
  return fullName.trim().split(/\s+/).filter(Boolean);
}

/**
 * Orders Vietnamese names the way class lists are sorted: by given name (the last word) first,
 * then by middle name(s), and only then by surname — e.g. "Trần Văn An" < "Lê Thị Bình".
 */
export function compareVietnameseNames(a: string, b: string): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  const n = Math.max(ta.length, tb.length);
  for (let i = 1; i <= n; i++) {
    const diff = collator.compare(ta[ta.length - i] ?? '', tb[tb.length - i] ?? '');
    if (diff) return diff;
  }
  return 0;
}

/** Returns indices of `names` in Vietnamese alphabetical order (stable for equal names). */
export function sortedIndices(names: string[]): number[] {
  return names.map((_, i) => i).sort((x, y) => compareVietnameseNames(names[x]!, names[y]!) || x - y);
}
