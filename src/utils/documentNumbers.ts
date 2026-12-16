/**
 * Generates clean, collision-free corporate document numbers using SystemSettings prefixes
 * without ever duplicating year suffixes (e.g. preventing TME2026202600100).
 */
export function generateDocumentNo(
  configuredPrefix: string | undefined,
  fallbackPrefix: string,
  existingNumbers: string[],
  options?: { pad?: number; compact?: boolean; startSeq?: number }
): string {
  const raw = (configuredPrefix || fallbackPrefix).trim().toUpperCase().replace(/[-/\s]+$/, '');
  const year = String(new Date().getFullYear());
  const endsWithYear = /\d{4}$/.test(raw);
  const pad = options?.pad ?? (options?.compact ? 6 : 3);
  const startSeq = options?.startSeq ?? 1;

  const baseHead = endsWithYear
    ? raw
    : options?.compact
      ? `${raw}${year}`
      : `${raw}-${year}`;

  const sep = options?.compact ? '' : '-';
  const prefixWithSep = `${baseHead}${sep}`;

  let maxSeq = startSeq - 1;
  for (const docNo of existingNumbers) {
    if (!docNo) continue;
    const upper = docNo.trim().toUpperCase();
    if (upper.startsWith(prefixWithSep)) {
      const tail = upper.slice(prefixWithSep.length).match(/^(\d+)/);
      if (tail) {
        const n = Number(tail[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    } else {
      const trailing = upper.match(/(\d{1,5})$/);
      if (trailing && upper.startsWith(raw.replace(/\d{4}$/, ''))) {
        const n = Number(trailing[1]);
        if (Number.isFinite(n) && n < 90000 && n > maxSeq) maxSeq = n;
      }
    }
  }

  let candidateSeq = Math.max(startSeq, maxSeq + 1);
  const existingSet = new Set(existingNumbers.map((s) => s.trim().toUpperCase()));
  let candidate = `${prefixWithSep}${String(candidateSeq).padStart(pad, '0')}`;
  while (existingSet.has(candidate)) {
    candidateSeq += 1;
    candidate = `${prefixWithSep}${String(candidateSeq).padStart(pad, '0')}`;
  }
  return candidate;
}
