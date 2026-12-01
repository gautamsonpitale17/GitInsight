import type { WeeklyCommit } from "@/types/github";

export const MS_PER_DAY = 86_400_000;

export function toUTCDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfUTCDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function getISOWeekLabel(date: Date): string {
  const utcDate = startOfUTCDay(date);
  const day = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - day);
  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7);
  return `${isoYear}-W${String(isoWeek).padStart(2, "0")}`;
}

export function getLast52ISOWeeks(referenceDate = new Date()): WeeklyCommit[] {
  const weeks: WeeklyCommit[] = [];

  for (let i = 51; i >= 0; i -= 1) {
    const weekDate = new Date(referenceDate);
    weekDate.setUTCDate(referenceDate.getUTCDate() - i * 7);
    weeks.push({ week: getISOWeekLabel(weekDate), count: 0 });
  }

  return weeks;
}
