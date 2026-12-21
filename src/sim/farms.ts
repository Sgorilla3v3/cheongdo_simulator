import type { Content, Crop, FarmChannel, FarmerPersona, Marketing } from "../content/schema.ts";
import { FARM_CHANNELS } from "../content/schema.ts";
import { harvestsPerSeason } from "./calendar.ts";
import { Rng, clamp, hashSeed } from "./rng.ts";
import type { Seller } from "./sellers.ts";

/**
 * 전국 농가 풀: 시도별 농가 수 × 1/1000.
 * 농가마다 판매 성향(페르소나), 키우는 작물과 재배 규모, 판매처 비중을 갖습니다.
 * - auction·collector·contract 물량 → 도매 시세(MarketIndex)를 정함
 * - online 물량 → 온라인 경쟁 상품 (Seller)
 * - local 물량 → 시뮬레이션 밖 직거래 (리포트에만 집계)
 */
export interface FarmCrop { cropId: string; plots: number }

export interface Farm {
  id: string;
  regionId: string;
  personaIndex: number;
  crops: FarmCrop[];
  channels: Record<FarmChannel, number>; // 정규화된 비중
  seller?: Seller; // 온라인 판매 농가만
}

export const WHOLESALE: readonly FarmChannel[] = ["auction", "collector", "contract"];

const pick = <T>(r: Record<string, T>, crop: Crop, fallback: T): T => r[crop.id] ?? r[crop.category] ?? fallback;

/** 판매 성향의 작물 선택 배수 */
export const cropFocus = (fp: FarmerPersona, crop: Crop) => pick(fp.cropFocus, crop, 1);

/** 수확기 안에서 출하 물량 분포 (가운데 달이 많음). 평균 1 */
export function seasonCurve(crop: Crop, month: number, peakiness: number): number {
  const n = crop.harvestMonths.length;
  const k = crop.harvestMonths.indexOf(month);
  if (k < 0) return 0;
  if (n < 3 || peakiness <= 0) return 1;
  const raw = (i: number) => 1 + peakiness * (1 - Math.abs((2 * (i + 0.5)) / n - 1));
  let mean = 0;
  for (let i = 0; i < n; i++) mean += raw(i);
  return raw(k) / (mean / n);
}

/** 밭 1칸의 수확기 하루 평균 생산량 (계절 곡선 적용 전) */
export function dailyYieldPerPlot(c: Content, crop: Crop): number {
  const cal = c.calendar;
  return (crop.yieldPerPlot * harvestsPerSeason(cal, crop)) / (crop.harvestMonths.length * cal.daysPerMonth);
}

export function generateFarms(c: Content, m: Marketing, worldSeed: number): Farm[] {
  const fps = c.farmerPersonas;
  if (fps.length === 0) return [];
  const shareSum = fps.reduce((a, p) => a + p.share, 0);
  const farmsTotal = c.farms.regions.reduce((a, r) => a + r.farms, 0);
  const regionW = (crop: Crop, region: string) => {
    const w = crop.supply!.regionWeights;
    return w[region] ?? w["*"] ?? 1;
  };
  // 지역·성향 배수를 곱해도 전국 재배 농가 비율이 growerShare가 되도록 정규화
  const norm = new Map<string, { region: number; focus: number }>();
  for (const crop of c.crops) {
    if (!crop.supply) continue;
    const region = c.farms.regions.reduce((a, r) => a + r.farms * regionW(crop, r.region), 0) / farmsTotal;
    const focus = fps.reduce((a, p) => a + p.share * cropFocus(p, crop), 0) / shareSum;
    norm.set(crop.id, { region: region || 1, focus: focus || 1 });
  }

  const farms: Farm[] = [];
  for (const reg of c.farms.regions) {
    if (!m.regions.regions.some((r) => r.id === reg.region)) continue;
    const n = Math.round(reg.farms * c.farms.scale);
    for (let k = 0; k < n; k++) {
      const r = new Rng(hashSeed(worldSeed, "farm", reg.region, k));
      let u = r.next() * shareSum;
      let pi = 0;
      while (pi < fps.length - 1 && (u -= fps[pi]!.share) > 0) pi++;
      const fp = fps[pi]!;
      const crops: FarmCrop[] = [];
      for (const crop of c.crops) {
        const sup = crop.supply;
        if (!sup) continue;
        const nm = norm.get(crop.id)!;
        const p = clamp(sup.growerShare * (regionW(crop, reg.region) / nm.region) * (cropFocus(fp, crop) / nm.focus), 0, 0.95);
        if (r.next() >= p) continue;
        const sc = pick(fp.plotScale, crop, fp.plotScale.default!);
        crops.push({ cropId: crop.id, plots: sup.typicalPlots * Math.max(0.1, r.normal(sc.mean, sc.sd)) });
      }
      const sum = FARM_CHANNELS.reduce((a, ch) => a + (fp.channels[ch] ?? 0), 0);
      const channels = Object.fromEntries(FARM_CHANNELS.map((ch) => [ch, (fp.channels[ch] ?? 0) / sum])) as Record<FarmChannel, number>;
      const farm: Farm = { id: `farm:${reg.region}#${k + 1}`, regionId: reg.region, personaIndex: pi, crops, channels };
      if (fp.online && channels.online > 0 && crops.length > 0) farm.seller = farmSeller(c, m, farm, fp, r);
      farms.push(farm);
    }
  }
  return farms;
}

function farmSeller(c: Content, m: Marketing, farm: Farm, fp: FarmerPersona, r: Rng): Seller {
  const o = fp.online!;
  const home = farm.regionId === m.regions.home;
  const attrs = new Float64Array(c.factors.length);
  c.factors.forEach((f, i) => {
    const v = f.id === "origin" ? (home ? c.farms.origin.home : c.farms.origin.other) : (o.attributes[f.id] ?? f.baseline);
    attrs[i] = clamp(v + r.normal(0, 0.05), 0, 1);
  });
  const region = m.regions.regions.find((x) => x.id === farm.regionId)!;
  return {
    id: farm.id, typeId: `farm:${fp.id}`, name: `${region.name} ${fp.name}`, isPlayer: false,
    channels: ["online"], crops: new Set(farm.crops.map((x) => x.cropId)),
    priceMultiplier: Math.max(0.3, r.normal(o.priceMultiplier.mean, o.priceMultiplier.sd)),
    attributes: attrs, ratingIndex: c.factors.findIndex((f) => f.id === "rating"), ratingCount: 20,
    customerShippingFee: o.customerShippingFee,
    stockPerDay: 0, // 매일 생산량 × 온라인 비중으로 다시 정함
    sellsOutOfSeason: false, exposure: o.exposure,
    repriceEveryDays: o.repriceEveryDays, marketFollow: o.marketFollow,
    farmId: farm.id,
  };
}
