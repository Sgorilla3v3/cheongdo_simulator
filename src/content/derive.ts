import type { Calendar, Crop } from "./schema.ts";

/** 수확기 동안 몇 번 수확하는지 (재수확 간격이 없으면 1번) */
export function harvestsPerSeason(cal: Calendar, crop: Crop): number {
  if (crop.regrowDays <= 0) return 1;
  return Math.max(1, Math.floor((crop.harvestMonths.length * cal.realDaysPerMonth) / crop.regrowDays));
}

/**
 * 실제 면적 자료(10a 기준)에서 밭 1칸(1a) 값을 계산합니다.
 * - 연 수량(단위) = 10a 수량 / 10 / 단위 무게
 * - 수확 1회 수량 = 연 수량 / 수확 횟수
 * - 단위당 경영비 = 1a 경영비 / 연 수량
 * farming이 없는 작물(직접 값을 준 확장 작물)은 생산 단가로 1a 경영비를 거꾸로 계산합니다.
 */
export function deriveCrop(crop: Crop, cal: Calendar): Crop {
  const harvests = harvestsPerSeason(cal, crop);
  const f = crop.farming;
  if (!f) {
    return { ...crop, operatingCostPerPlot: crop.operatingCostPerPlot || crop.productionCost * crop.yieldPerPlot * harvests };
  }
  const annualUnits = f.yieldKgPer10a / 10 / f.unitKg;
  const operatingCostPerPlot = f.operatingCostPer10a / 10;
  return {
    ...crop,
    yieldPerPlot: annualUnits / harvests,
    productionCost: Math.round(operatingCostPerPlot / annualUnits),
    operatingCostPerPlot,
    laborHoursPerPlot: f.laborHoursPer10a / 10,
    ...(f.depreciationPer10a !== undefined ? { depreciationPerPlot: f.depreciationPer10a / 10 } : {}),
    harvestShare: f.harvestShare,
    careShare: f.careWeights ? careShare(f.careWeights) : crop.careShare,
  };
}

/** 달별 비중 → 12개월 몫 (합계 1) */
function careShare(w: Partial<Record<string, number>>): number[] {
  const arr = Array.from({ length: 12 }, (_, i) => w[String(i + 1)] ?? 0);
  const total = arr.reduce((a, b) => a + b, 0);
  return arr.map((x) => x / total);
}
