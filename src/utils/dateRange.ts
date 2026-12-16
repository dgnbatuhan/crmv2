export function formatLocalISO(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getLocalTodayISO(): string {
  return formatLocalISO(new Date());
}

export function addLocalDaysISO(days: number, baseDateISO?: string): string {
  const base = baseDateISO ? parseLocalISO(baseDateISO) : new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return formatLocalISO(next);
}

export function addLocalMonthsISO(months: number, baseDateISO?: string): string {
  const base = baseDateISO ? parseLocalISO(baseDateISO) : new Date();
  const targetMonth = base.getMonth() + months;
  const targetYear = base.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const maxDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const next = new Date(targetYear, normalizedMonth, Math.min(base.getDate(), maxDay));
  return formatLocalISO(next);
}

export function addLocalYearsISO(years: number, baseDateISO?: string): string {
  return addLocalMonthsISO(years * 12, baseDateISO);
}

export function parseLocalISO(iso: string): Date {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const fallback = new Date(iso);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

export function getLastMonthDateRange(referenceDate = new Date()) {
  const endYear = referenceDate.getFullYear();
  const endMonth = referenceDate.getMonth();
  const endDay = referenceDate.getDate();
  const lastDayOfPreviousMonth = new Date(endYear, endMonth, 0).getDate();
  const startDate = new Date(
    endYear,
    endMonth - 1,
    Math.min(endDay, lastDayOfPreviousMonth)
  );
  const endDate = new Date(endYear, endMonth, endDay);

  return {
    startDate: formatLocalISO(startDate),
    endDate: formatLocalISO(endDate),
  };
}
