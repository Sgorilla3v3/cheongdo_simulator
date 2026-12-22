import type { Calendar, Crop, StorageEquipment } from "../content/schema.ts";
import { toGameDays } from "./calendar.ts";

/** 수확 묶음. 넣은 장비에 따라 보관 기간(게임 일수)이 다릅니다. */
export interface Batch {
  cropId: string;
  qty: number;
  harvestDay: number;
  /** 보관 장비 id ("room" = 상온, 예냉만 했으면 "room"이고 shelf만 길어짐) */
  store: string;
  /** 이 묶음의 보관 기간 (게임 일수) */
  shelf: number;
  /** 최상 가치 유지 비율 (없으면 작물 기본) */
  peakShare?: number;
}

/**
 * 수확 후 경과 일수에 따른 상품 가치 (1 → minValue, 보관 기간이 지나면 0 = 폐기).
 * shelfGameDays를 주면 그 보관 기간으로 계산하고, 최상 유지 기간은 작물의 비율(peakDays ÷ shelfLifeDays)을 따릅니다.
 */
export function valueAt(cal: Calendar, crop: Crop, ageDays: number, shelfGameDays?: number, peakShareOverride?: number): number {
  const base = toGameDays(cal, crop.shelfLifeDays);
  const shelf = shelfGameDays ?? base;
  const peakShare = peakShareOverride ?? cropPeakShare(crop);
  const peak = Math.min(shelf, Math.round(shelf * peakShare));
  if (ageDays >= shelf) return 0;
  if (ageDays <= peak) return 1;
  return 1 - ((1 - crop.minValue) * (ageDays - peak)) / Math.max(1, shelf - peak);
}

export const cropPeakShare = (crop: Crop) => Math.min(1, (crop.peakDays ?? Math.round(crop.shelfLifeDays * 0.4)) / crop.shelfLifeDays);

/** 장비에 넣었을 때의 작물 보관 기간 (실제 일수). 넣을 수 없으면 0 */
export function storageDays(eq: StorageEquipment, crop: Crop): number {
  return eq.days[crop.id] ?? Math.round(crop.shelfLifeDays * eq.defaultMultiplier);
}

interface Unit { eq: StorageEquipment; capacityKg: number }

/** 플레이어 창고. 작물별 수확 묶음을 남은 보관 기간이 짧은 것부터 꺼냅니다 (선입선출이 아니라 선만료선출). */
export class Inventory {
  private batches = new Map<string, Batch[]>();
  private units: Unit[] = [];
  private precool?: StorageEquipment;
  constructor(private cal: Calendar, private crops: Map<string, Crop>) {}

  /** 장비 설치 (같은 장비를 여러 대 설치하면 용량이 늘어남) */
  install(eq: StorageEquipment, count = 1) {
    if (eq.kind === "precool") { this.precool = eq; return; }
    const u = this.units.find((x) => x.eq.id === eq.id);
    if (u) u.capacityKg += eq.capacityKg * count;
    else this.units.push({ eq, capacityKg: eq.capacityKg * count });
  }
  hasPrecool(): boolean { return !!this.precool; }
  installed(): { id: string; capacityKg: number; usedKg: number }[] {
    return this.units.map((u) => ({ id: u.eq.id, capacityKg: u.capacityKg, usedKg: this.usedKg(u.eq.id) }));
  }

  private usedKg(storeId: string): number {
    let kg = 0;
    for (const [id, bs] of this.batches) {
      const unitKg = this.crops.get(id)!.farming?.unitKg ?? 5;
      for (const b of bs) if (b.store === storeId) kg += b.qty * unitKg;
    }
    return kg;
  }

  /** 상온(예냉 반영) 보관 기간 (게임 일수) */
  private roomShelf(crop: Crop): number {
    return toGameDays(this.cal, Math.round(crop.shelfLifeDays * (this.precool?.defaultMultiplier ?? 1)));
  }

  /**
   * 수확분을 넣습니다. toStorage이면 보관 기간이 가장 긴 장비부터 남은 용량만큼 넣고, 나머지는 상온.
   * 돌려주는 값: 장비별로 넣은 수량
   */
  add(cropId: string, qty: number, day: number, toStorage = false): Record<string, number> {
    const placed: Record<string, number> = {};
    if (qty <= 0) return placed;
    const crop = this.crops.get(cropId)!;
    if (!this.batches.has(cropId)) this.batches.set(cropId, []);
    const list = this.batches.get(cropId)!;
    let left = qty;
    if (toStorage) {
      const unitKg = crop.farming?.unitKg ?? 5;
      const roomDays = Math.round(crop.shelfLifeDays * (this.precool?.defaultMultiplier ?? 1));
      const options = this.units
        .map((u) => ({ u, days: Math.round(storageDays(u.eq, crop) * (this.precool?.storedBonus ?? 1)) }))
        .filter((o) => o.days > roomDays)
        .sort((a, b) => b.days - a.days);
      for (const { u, days } of options) {
        if (left <= 0) break;
        const free = Math.floor((u.capacityKg - this.usedKg(u.eq.id)) / unitKg);
        const k = Math.min(left, free);
        if (k <= 0) continue;
        list.push({ cropId, qty: k, harvestDay: day, store: u.eq.id, shelf: toGameDays(this.cal, days), peakShare: u.eq.peakShare });
        placed[u.eq.id] = (placed[u.eq.id] ?? 0) + k;
        left -= k;
      }
    }
    if (left > 0) list.push({ cropId, qty: left, harvestDay: day, store: "room", shelf: this.roomShelf(crop) });
    return placed;
  }

  stock(cropId: string): number {
    return (this.batches.get(cropId) ?? []).reduce((a, b) => a + b.qty, 0);
  }
  /** 저장고(상온 아닌 곳)에 든 수량 */
  stored(cropId: string): number {
    return (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room").reduce((a, b) => a + b.qty, 0);
  }
  /** 저장고 물량 중 가장 먼저 만료되는 묶음의 남은 일수 */
  storedDaysLeft(cropId: string, day: number): number {
    const left = (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room" && b.qty > 0).map((b) => b.shelf - (day - b.harvestDay));
    return left.length ? Math.min(...left) : 0;
  }
  /** 저장고 물량 중 가장 먼저 최상 가치를 잃기 시작하는 묶음까지 남은 일수 (이미 지났으면 만료까지) */
  storedPeakDaysLeft(cropId: string, day: number): number {
    const crop = this.crops.get(cropId)!;
    const left = (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room" && b.qty > 0).map((b) => {
      const age = day - b.harvestDay;
      const peakEnd = Math.round(b.shelf * (b.peakShare ?? cropPeakShare(crop)));
      return age < peakEnd ? peakEnd - age : b.shelf - age;
    });
    return left.length ? Math.min(...left) : 0;
  }
  cropIds(): string[] { return [...this.batches.keys()].filter((id) => this.stock(id) > 0); }
  /** 장비별 보관 중인 무게 (전기료 계산용) */
  storedKgByStore(): Map<string, number> {
    const m = new Map<string, number>();
    for (const u of this.units) m.set(u.eq.id, this.usedKg(u.eq.id));
    return m;
  }

  private ordered(cropId: string, day: number): Batch[] {
    const bs = this.batches.get(cropId) ?? [];
    return bs.filter((b) => b.qty > 0).sort((a, b) => (a.shelf - (day - a.harvestDay)) - (b.shelf - (day - b.harvestDay)) || a.harvestDay - b.harvestDay);
  }

  /** 다음에 팔 묶음(가장 먼저 만료)의 현재 가치 = 온라인 상품의 신선도 */
  oldestValue(cropId: string, day: number): number {
    const b = this.ordered(cropId, day)[0];
    return b ? valueAt(this.cal, this.crops.get(cropId)!, day - b.harvestDay, b.shelf, b.peakShare) : 0;
  }

  /** 먼저 만료되는 것부터 n개 꺼내고, 꺼낸 묶음별 가치를 돌려줍니다. */
  take(cropId: string, n: number, day: number): { qty: number; value: number; store: string }[] {
    const out: { qty: number; value: number; store: string }[] = [];
    for (const b of this.ordered(cropId, day)) {
      if (n <= 0) break;
      const k = Math.min(n, b.qty);
      out.push({ qty: k, value: valueAt(this.cal, this.crops.get(cropId)!, day - b.harvestDay, b.shelf, b.peakShare), store: b.store });
      b.qty -= k; n -= k;
    }
    this.batches.set(cropId, (this.batches.get(cropId) ?? []).filter((b) => b.qty > 0));
    return out;
  }

  /** 남은 보관 일수가 limit 이하인 수량 */
  expiring(cropId: string, day: number, limit: number): number {
    return (this.batches.get(cropId) ?? []).filter((b) => b.shelf - (day - b.harvestDay) <= limit).reduce((a, b) => a + b.qty, 0);
  }

  /** 보관 기간이 지난 묶음을 버리고 수량을 돌려줍니다. */
  discardExpired(day: number): Map<string, number> {
    const spoiled = new Map<string, number>();
    for (const [id, bs] of this.batches) {
      const crop = this.crops.get(id)!;
      const keep = bs.filter((b) => {
        if (valueAt(this.cal, crop, day - b.harvestDay, b.shelf, b.peakShare) > 0) return true;
        spoiled.set(id, (spoiled.get(id) ?? 0) + b.qty);
        return false;
      });
      this.batches.set(id, keep);
    }
    return spoiled;
  }
}
