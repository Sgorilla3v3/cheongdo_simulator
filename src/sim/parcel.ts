import type { Calendar, Crop, Economy } from "../content/schema.ts";

type Parcel = NonNullable<Economy["parcel"]>;
export type PackMethod = Parcel["methods"][number];

export interface ParcelQuote {
  method: PackMethod;
  tier: Parcel["sizeTiers"][number];
  kg: number;
  cm: number;
  /** 택배사에 내는 운임 (지역 추가 운임 포함) */
  shipping: number;
  /** 상자·완충재·아이스팩 */
  packaging: number;
}

/** 포장 방식 고르기: 고정 id, 또는 auto(더운 달에 무른 작물만 보냉) */
export function chooseMethod(p: Parcel, cal: Calendar, crop: Crop, month: number, packing: string): PackMethod {
  const byId = (id: string) => p.methods.find((m) => m.id === id);
  if (packing !== "auto") return byId(packing) ?? p.methods[0]!;
  const temp = cal.roomTemperature?.monthlyC[month - 1] ?? 20;
  const cold = byId("cold");
  if (cold && temp >= p.autoColdAboveC && crop.shelfLifeDays <= p.autoColdMaxShelfDays) return cold;
  return byId("basic") ?? p.methods[0]!;
}

/** 전월 물량에 맞는 계약 기본 단가 */
export function volumeBase(p: Parcel, monthlyBoxes: number): number {
  let base = p.volumeRates[0]!.base;
  for (const r of p.volumeRates) if (monthlyBoxes >= r.minMonthlyBoxes) base = r.base;
  return base;
}

/** 상자 하나의 택배비·포장비 */
export function parcelQuote(p: Parcel, crop: Crop, method: PackMethod, monthlyBoxes: number, extraShipping: number, packKg?: number): ParcelQuote {
  const unitKg = packKg ?? crop.farming?.unitKg ?? 5;
  const kg = unitKg + method.extraKg;
  const cm = (p.boxCmByKg.find(([k]) => unitKg <= k) ?? p.boxCmByKg[p.boxCmByKg.length - 1]!)[1] + method.extraCm;
  const tier = p.sizeTiers.find((t) => cm <= t.maxCm && kg <= t.maxKg) ?? p.sizeTiers[p.sizeTiers.length - 1]!;
  const shipping = volumeBase(p, monthlyBoxes) + tier.surcharge + extraShipping;
  const cushion = crop.parcelFragility >= 1 ? method.cushionFragile : method.cushionOther;
  const box = method.boxBase + method.boxPerKg * Math.min(unitKg, 5) + method.boxPerKgAbove5 * Math.max(0, unitKg - 5);
  const packaging = box + cushion + method.icePacks * p.icePackCost;
  return { method, tier, kg, cm, shipping, packaging };
}
