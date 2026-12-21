import type { Calendar, Crop } from "../content/schema.ts";
import { toGameDays } from "./calendar.ts";

export interface Batch { cropId: string; qty: number; harvestDay: number }

/** 수확 후 경과 일수에 따른 상품 가치 (1 → minValue, 보관 기간이 지나면 0 = 폐기) */
export function valueAt(cal: Calendar, crop: Crop, ageDays: number): number {
  const shelf = toGameDays(cal, crop.shelfLifeDays);
  const peak = Math.min(shelf, toGameDays(cal, crop.peakDays ?? Math.round(crop.shelfLifeDays * 0.4)));
  if (ageDays >= shelf) return 0;
  if (ageDays <= peak) return 1;
  return 1 - ((1 - crop.minValue) * (ageDays - peak)) / Math.max(1, shelf - peak);
}

/** 플레이어 창고. 작물별 수확 묶음을 오래된 순서로 보관합니다. */
export class Inventory {
  private batches = new Map<string, Batch[]>();
  constructor(private cal: Calendar, private crops: Map<string, Crop>) {}

  add(cropId: string, qty: number, day: number) {
    if (qty <= 0) return;
    if (!this.batches.has(cropId)) this.batches.set(cropId, []);
    this.batches.get(cropId)!.push({ cropId, qty, harvestDay: day });
  }
  stock(cropId: string): number {
    return (this.batches.get(cropId) ?? []).reduce((a, b) => a + b.qty, 0);
  }
  cropIds(): string[] { return [...this.batches.keys()].filter((id) => this.stock(id) > 0); }

  /** 가장 오래된 묶음의 현재 가치 (온라인 판매 상품의 신선도) */
  oldestValue(cropId: string, day: number): number {
    const b = (this.batches.get(cropId) ?? []).find((x) => x.qty > 0);
    return b ? valueAt(this.cal, this.crops.get(cropId)!, day - b.harvestDay) : 0;
  }

  /** 오래된 것부터 n개 꺼내고, 꺼낸 묶음별 가치를 돌려줍니다. */
  take(cropId: string, n: number, day: number): { qty: number; value: number }[] {
    const out: { qty: number; value: number }[] = [];
    const bs = this.batches.get(cropId) ?? [];
    while (n > 0 && bs.length) {
      const b = bs[0]!;
      const k = Math.min(n, b.qty);
      out.push({ qty: k, value: valueAt(this.cal, this.crops.get(cropId)!, day - b.harvestDay) });
      b.qty -= k; n -= k;
      if (b.qty === 0) bs.shift();
    }
    return out;
  }

  /** 남은 보관 일수가 limit 이하인 수량 */
  expiring(cropId: string, day: number, limit: number): number {
    const shelf = toGameDays(this.cal, this.crops.get(cropId)!.shelfLifeDays);
    return (this.batches.get(cropId) ?? []).filter((b) => shelf - (day - b.harvestDay) <= limit).reduce((a, b) => a + b.qty, 0);
  }

  /** 보관 기간이 지난 묶음을 버리고 수량을 돌려줍니다. */
  discardExpired(day: number): Map<string, number> {
    const spoiled = new Map<string, number>();
    for (const [id, bs] of this.batches) {
      const crop = this.crops.get(id)!;
      const keep = bs.filter((b) => {
        if (valueAt(this.cal, crop, day - b.harvestDay) > 0) return true;
        spoiled.set(id, (spoiled.get(id) ?? 0) + b.qty);
        return false;
      });
      this.batches.set(id, keep);
    }
    return spoiled;
  }
}
