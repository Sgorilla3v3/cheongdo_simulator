import type { Calendar, Crop } from "../content/schema.ts";

export interface GameDate { year: number; month: number; day: number }

export function dateOf(cal: Calendar, dayIndex: number): GameDate {
  const m = Math.floor(dayIndex / cal.daysPerMonth);
  return { year: Math.floor(m / 12) + 1, month: (m % 12) + 1, day: (dayIndex % cal.daysPerMonth) + 1 };
}

/** 실제 일수 → 게임 일수 (달 비율을 그대로 유지) */
export function toGameDays(cal: Calendar, realDays: number): number {
  return Math.max(1, Math.round((realDays * cal.daysPerMonth) / cal.realDaysPerMonth));
}

export const inSeason = (crop: Crop, month: number) => crop.harvestMonths.includes(month);

/** 수확기 동안 몇 번 수확하는지 */
export function harvestsPerSeason(cal: Calendar, crop: Crop): number {
  if (crop.regrowDays <= 0) return 1;
  return Math.max(1, Math.floor((crop.harvestMonths.length * cal.realDaysPerMonth) / crop.regrowDays));
}
