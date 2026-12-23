import type { Calendar, Crop, StorageEquipment } from "../content/schema.ts";

/** 수확 묶음. 보관 기간과 쌓인 노화는 실제 일수로 셉니다 (게임 하루 = 실제 realDaysPerMonth ÷ daysPerMonth일). */
export interface Batch {
  cropId: string;
  qty: number;
  harvestDay: number;
  /** 보관 장비 id ("room" = 상온, 예냉만 했으면 "room"이고 shelf만 길어짐) */
  store: string;
  /** 이 묶음의 보관 기간 (실제 일수. 상온은 기준 온도 기준) */
  shelf: number;
  /** 지금까지 쌓인 노화 (실제 일수 환산). 상온은 그 달 기온에 따라 빠르거나 느리게 쌓임 */
  wear: number;
  /** 최상 가치 유지 비율 (없으면 작물 기본) */
  peakShare?: number;
  /** 냉장 단기 보관 (며칠 신선하게 두고 평소처럼 팜). false면 제철 뒤를 노린 저장 */
  hold?: boolean;
  /** 크기 등급 구성의 값 배수 (같은 날 평균 경락가 대비, 없으면 1). content/grades.json */
  grade?: number;
}

/**
 * 쌓인 노화(실제 일수)에 따른 상품 가치 (1 → minValue, 보관 기간이 지나면 0 = 폐기).
 * shelf를 주지 않으면 상온 기준 보관 기간을 씁니다.
 */
export function valueAt(crop: Crop, wear: number, shelf = crop.shelfLifeDays, peakShareOverride?: number): number {
  const peakShare = peakShareOverride ?? cropPeakShare(crop);
  const peak = Math.min(shelf, shelf * peakShare);
  if (wear >= shelf) return 0;
  if (wear <= peak) return 1;
  return 1 - ((1 - crop.minValue) * (wear - peak)) / Math.max(1e-9, shelf - peak);
}

export const cropPeakShare = (crop: Crop) => Math.min(1, (crop.peakDays ?? crop.shelfLifeDays * 0.4) / crop.shelfLifeDays);

/** 장비에 넣었을 때의 작물 보관 기간 (실제 일수). 넣을 수 없으면 0 */
export function storageDays(eq: StorageEquipment, crop: Crop): number {
  return eq.days[crop.id] ?? Math.round(crop.shelfLifeDays * eq.defaultMultiplier);
}

/**
 * 상온 노화 속도: 기준 온도(보관 기간을 잰 온도)보다 10℃ 높으면 q10배 빨리 상함.
 * 그 달 평년 기온을 상온 창고 온도로 봄.
 */
export function roomAgingRate(cal: Calendar, month: number): number {
  const rt = cal.roomTemperature;
  if (!rt) return 1;
  const r = Math.pow(rt.q10, (rt.monthlyC[month - 1]! - rt.referenceC) / 10);
  return Math.min(rt.maxRate, Math.max(rt.minRate, r));
}

/** 이 달 상온에서 실제로 버티는 일수 (실제 일수) */
export function roomShelfInMonth(cal: Calendar, crop: Crop, month: number): number {
  return crop.shelfLifeDays / roomAgingRate(cal, month);
}

interface Unit { eq: StorageEquipment; capacityKg: number }

/** 창고에서 꺼낸 묶음 조각 */
export interface TakenPart { qty: number; value: number; store: string; wear: number; shelf: number; peakShare?: number; harvestDay: number; grade: number }

/**
 * 택배로 받는 순간의 가치. 상자는 창고에서 나와 상온 택배로 transitDays(실제 일) 동안 감.
 * 저장고에서 나온 묶음도 남은 수명 비율만큼 상온 속도로 줄어듦 (상온 보관 기간 기준).
 */
export function arrivalValue(cal: Calendar, crop: Crop, part: { wear: number; shelf: number; peakShare?: number }, month: number, transitDays: number, transitAging = 1): number {
  const transit = transitDays * roomAgingRate(cal, month) * transitAging;
  const wear = part.wear + transit * (part.shelf / crop.shelfLifeDays);
  return valueAt(crop, wear, part.shelf, part.peakShare);
}

/**
 * 선별한 물량을 꺼내는 순서: high = 큰 등급부터 (선물), low = 작은 등급부터 (값이 등급과 무관한 판로),
 * 숫자 = 그 등급 이상 중 가장 작은 것부터, 모자라면 그 아래 큰 것부터 (내건 등급 상품),
 * { skipTop } = 큰 등급 skipTop단위를 남기고 나머지 중 큰 등급부터 (공판장: 온라인 몫은 남기고 큰 과일은 웃돈 받는 곳으로)
 */
export type GradeOrder = "high" | "low" | number | { skipTop: number };

/** 플레이어 창고. 작물별 수확 묶음을 남은 보관 기간이 짧은 것부터 꺼냅니다 (선입선출이 아니라 선만료선출). */
export class Inventory {
  private batches = new Map<string, Batch[]>();
  private units: Unit[] = [];
  private precool?: StorageEquipment;
  /** 예냉기 하루 처리량 (kg, 대수 합). capacityKg 0이면 무제한 */
  private precoolCapKg = 0;
  private precoolLeftKg = 0;
  /** 오늘 예냉하지 못한 수확 무게 (kg) */
  notPrecooledKg = 0;
  private month = 1;
  /** 게임 하루 = 실제 며칠 */
  private readonly perDay: number;
  constructor(private cal: Calendar, private crops: Map<string, Crop>) {
    this.perDay = cal.realDaysPerMonth / cal.daysPerMonth;
    this.sessions = cal.sessionsPerDay ?? 1;
  }

  /** 하루 시작: 달을 정하고, 어제 마지막 회차부터 지난 시간만큼 노화시킴 (상온은 그 달 기온 반영) */
  startDay(month: number, age = true) {
    this.month = month;
    this.precoolLeftKg = this.precoolCapKg;
    this.notPrecooledKg = 0;
    if (age) this.nextSession();
  }
  /** 다음 판매 회차로: 회차 하나(게임 하루 ÷ sessionsPerDay)만큼 노화 */
  nextSession() {
    const step = this.perDay / this.sessions;
    for (const bs of this.batches.values()) for (const b of bs) b.wear += step * this.rate(b);
  }
  /** 하루 판매 회차 수 */
  readonly sessions: number;
  private rate(b: Batch): number { return b.store === "room" ? roomAgingRate(this.cal, this.month) : 1; }
  /** 이 묶음이 만료될 때까지 남은 게임 일수 (오늘 속도 기준) */
  private daysLeft(b: Batch): number { return (b.shelf - b.wear) / (this.perDay * this.rate(b)); }

  /** 장비 설치 (같은 장비를 여러 대 설치하면 용량이 늘어남) */
  install(eq: StorageEquipment, count = 1) {
    if (eq.kind === "precool") {
      this.precool = eq;
      this.precoolCapKg += eq.capacityKg > 0 ? eq.capacityKg * count : Infinity;
      this.precoolLeftKg = this.precoolCapKg;
      return;
    }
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

  /** 상온 보관 기간 (실제 일수, 기준 온도). 예냉한 묶음만 늘어남 */
  private roomShelf(crop: Crop, precooled = !!this.precool): number {
    return crop.shelfLifeDays * (precooled ? this.precool?.defaultMultiplier ?? 1 : 1);
  }

  /**
   * 수확분을 넣습니다. 예냉기가 있으면 하루 처리량까지만 예냉합니다.
   * toStorage이면 보관 기간이 가장 긴 장비부터 남은 용량만큼 저장(제철 뒤 판매용), coldHold이면 남은 자리에 냉장 단기 보관, 나머지는 상온.
   * 돌려주는 값: 장비별로 저장한 수량 (냉장 단기 보관 제외)
   */
  add(cropId: string, qty: number, day: number, toStorage = false, coldHold = false, grade = 1): Record<string, number> {
    const placed: Record<string, number> = {};
    if (qty <= 0) return placed;
    const unitKg = this.crops.get(cropId)!.farming?.unitKg ?? 5;
    const pre = this.precool ? Math.min(qty, Math.floor(this.precoolLeftKg / unitKg)) : 0;
    if (this.precool) { this.precoolLeftKg -= pre * unitKg; this.notPrecooledKg += (qty - pre) * unitKg; }
    this.addPart(cropId, pre, day, toStorage, coldHold, true, placed, grade);
    this.addPart(cropId, qty - pre, day, toStorage, coldHold, false, placed, grade);
    return placed;
  }
  private addPart(cropId: string, qty: number, day: number, toStorage: boolean, coldHold: boolean, precooled: boolean, placed: Record<string, number>, grade = 1): void {
    if (qty <= 0) return;
    const crop = this.crops.get(cropId)!;
    if (!this.batches.has(cropId)) this.batches.set(cropId, []);
    const list = this.batches.get(cropId)!;
    const unitKg = crop.farming?.unitKg ?? 5;
    const roomDays = this.roomShelf(crop, precooled) / roomAgingRate(this.cal, this.month); // 이 달 상온에서 버티는 실제 일수
    const options = this.units
      .map((u) => ({ u, days: storageDays(u.eq, crop) * (precooled ? this.precool?.storedBonus ?? 1 : 1) }))
      .filter((o) => o.days > roomDays);
    let left = qty;
    const put = (opts: typeof options, hold: boolean) => {
      for (const { u, days } of opts) {
        if (left <= 0) break;
        const free = Math.floor((u.capacityKg - this.usedKg(u.eq.id)) / unitKg);
        const k = Math.min(left, free);
        if (k <= 0) continue;
        list.push({ cropId, qty: k, harvestDay: day, store: u.eq.id, shelf: days, wear: 0, peakShare: u.eq.peakShare, hold, grade });
        if (!hold) placed[u.eq.id] = (placed[u.eq.id] ?? 0) + k;
        else this.lastHeld += k;
        left -= k;
      }
    };
    // 제철 뒤를 노린 저장: 오래 가는 장비부터
    if (toStorage) put([...options].sort((a, b) => b.days - a.days), false);
    // 냉장 단기 보관: 남은 용량에, 짧게 가도 되는 장비부터 (CA는 저장용으로 아껴 둠)
    if (coldHold) put([...options].sort((a, b) => a.days - b.days), true);
    if (left > 0) list.push({ cropId, qty: left, harvestDay: day, store: "room", shelf: this.roomShelf(crop, precooled), wear: 0, grade });
  }
  /** 마지막 add()들에서 냉장 단기 보관으로 넣은 수량 (읽으면 0으로) */
  private lastHeld = 0;
  takeHeldCount(): number { const k = this.lastHeld; this.lastHeld = 0; return k; }

  stock(cropId: string): number {
    return (this.batches.get(cropId) ?? []).reduce((a, b) => a + b.qty, 0);
  }
  /** 저장고(상온 아닌 곳)에 든 수량 */
  stored(cropId: string): number {
    return (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room" && !b.hold).reduce((a, b) => a + b.qty, 0);
  }
  /** 저장고 물량 중 가장 먼저 만료되는 묶음의 남은 일수 */
  storedDaysLeft(cropId: string, _day: number): number {
    const left = (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room" && !b.hold && b.qty > 0).map((b) => this.daysLeft(b));
    return left.length ? Math.min(...left) : 0;
  }
  /** 저장고 물량 중 가장 먼저 최상 가치를 잃기 시작하는 묶음까지 남은 일수 (이미 지났으면 만료까지) */
  storedPeakDaysLeft(cropId: string, _day: number): number {
    const crop = this.crops.get(cropId)!;
    const left = (this.batches.get(cropId) ?? []).filter((b) => b.store !== "room" && !b.hold && b.qty > 0).map((b) => {
      const peakEnd = b.shelf * (b.peakShare ?? cropPeakShare(crop));
      return (b.wear < peakEnd ? peakEnd - b.wear : b.shelf - b.wear) / (this.perDay * this.rate(b));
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

  private ordered(cropId: string, _day: number): Batch[] {
    const bs = this.batches.get(cropId) ?? [];
    return bs.filter((b) => b.qty > 0).sort((a, b) => this.daysLeft(a) - this.daysLeft(b) || a.harvestDay - b.harvestDay);
  }

  /**
   * 큰 등급부터 n단위를 채울 때 가장 작은 등급의 값 배수 (선별한 온라인 상품에 내걸 등급).
   * 오늘 팔릴 만큼은 그 등급 이상을 보낼 수 있음. 재고가 없으면 1
   */
  gradeCovering(cropId: string, n: number): number {
    const bs = (this.batches.get(cropId) ?? []).filter((b) => b.qty > 0).sort((a, b) => (b.grade ?? 1) - (a.grade ?? 1));
    let left = Math.max(1, n), g = 1;
    for (const b of bs) { g = b.grade ?? 1; left -= b.qty; if (left <= 0) break; }
    return g;
  }

  /** 다음에 팔 묶음(가장 먼저 만료)의 현재 가치 = 온라인 상품의 신선도 */
  oldestValue(cropId: string, day: number): number {
    const b = this.ordered(cropId, day)[0];
    return b ? valueAt(this.crops.get(cropId)!, b.wear, b.shelf, b.peakShare) : 0;
  }

  /** 먼저 만료되는 것부터 n개 꺼내고, 꺼낸 묶음별 가치를 돌려줍니다. */
  take(cropId: string, n: number, day: number, freshestFirst = false, gradeOrder?: GradeOrder): TakenPart[] {
    const out: TakenPart[] = [];
    const list = this.ordered(cropId, day);
    // 택배 주문은 가장 싱싱한 것부터 (배송 중에 더 상하므로). 남은 오래된 물량은 직매장·공판장으로
    if (freshestFirst) list.sort((a, b) => valueAt(this.crops.get(cropId)!, b.wear, b.shelf, b.peakShare) - valueAt(this.crops.get(cropId)!, a.wear, a.shelf, a.peakShare) || this.daysLeft(b) - this.daysLeft(a));
    // 선별한 물량: 오늘 안에 만료될 묶음을 먼저(택배 판로는 맨 뒤), 그다음 gradeOrder 순서 (GradeOrder 참고)
    if (gradeOrder !== undefined) {
      // 택배로 가는 상품(숫자·high)은 만료 임박 묶음을 맨 뒤로 (배송 중에 상함), 나머지 판로는 맨 앞으로
      const parcel = gradeOrder === "high" || typeof gradeOrder === "number";
      const urgent = (b: Batch) => (this.daysLeft(b) <= 1 ? (parcel ? 2 : 0) : 1);
      const key = (b: Batch): number => {
        const g = b.grade ?? 1;
        if (gradeOrder === "high") return -g;
        if (gradeOrder === "low") return g;
        if (typeof gradeOrder === "number") return g >= gradeOrder - 1e-9 ? g : 100 - g;
        return -g;
      };
      // 제철 뒤를 노린 저장 묶음은 지금처럼 맨 뒤 (등급 순서는 같은 보관 종류 안에서만)
      const stored = (b: Batch) => (b.store !== "room" && !b.hold ? 1 : 0);
      list.sort((a, b) => urgent(a) - urgent(b) || stored(a) - stored(b) || key(a) - key(b));
      // 큰 등급 skipTop단위는 남겨 둠 (온라인 몫). 만료 임박 묶음은 남기지 않음
      if (typeof gradeOrder === "object" && gradeOrder.skipTop > 0) {
        let keep = gradeOrder.skipTop;
        const kept = new Map<Batch, number>();
        // 남길 몫: 큰 등급 중 가장 오래 가는 것 (온라인은 싱싱한 것부터 보내므로). 오래된 큰 과일은 공판장으로
        const cand = list.filter((b) => urgent(b) !== 0 && stored(b) === 0).sort((a, b) => (b.grade ?? 1) - (a.grade ?? 1) || this.daysLeft(b) - this.daysLeft(a));
        for (const b of cand) { if (keep <= 0) break; const k = Math.min(keep, b.qty); kept.set(b, k); keep -= k; }
        for (const b of list) {
          if (n <= 0) break;
          const k = Math.min(n, b.qty - (kept.get(b) ?? 0));
          if (k <= 0) continue;
          out.push({ qty: k, value: valueAt(this.crops.get(cropId)!, b.wear, b.shelf, b.peakShare), store: b.store, wear: b.wear, shelf: b.shelf, peakShare: b.peakShare, harvestDay: b.harvestDay, grade: b.grade ?? 1 });
          b.qty -= k; n -= k;
        }
        this.batches.set(cropId, (this.batches.get(cropId) ?? []).filter((b) => b.qty > 0));
        return out;
      }
    }
    for (const b of list) {
      if (n <= 0) break;
      const k = Math.min(n, b.qty);
      out.push({ qty: k, value: valueAt(this.crops.get(cropId)!, b.wear, b.shelf, b.peakShare), store: b.store, wear: b.wear, shelf: b.shelf, peakShare: b.peakShare, harvestDay: b.harvestDay, grade: b.grade ?? 1 });
      b.qty -= k; n -= k;
    }
    this.batches.set(cropId, (this.batches.get(cropId) ?? []).filter((b) => b.qty > 0));
    return out;
  }

  /** 남은 보관 일수가 limit 이하인 수량 */
  expiring(cropId: string, _day: number, limit: number): number {
    return (this.batches.get(cropId) ?? []).filter((b) => this.daysLeft(b) <= limit).reduce((a, b) => a + b.qty, 0);
  }

  /** 보관 기간이 지난 묶음을 버리고 수량을 돌려줍니다. */
  discardExpired(_day: number): Map<string, number> {
    const spoiled = new Map<string, number>();
    for (const [id, bs] of this.batches) {
      const crop = this.crops.get(id)!;
      const keep = bs.filter((b) => {
        if (valueAt(crop, b.wear, b.shelf, b.peakShare) > 0) return true;
        spoiled.set(id, (spoiled.get(id) ?? 0) + b.qty);
        return false;
      });
      this.batches.set(id, keep);
    }
    return spoiled;
  }
}
