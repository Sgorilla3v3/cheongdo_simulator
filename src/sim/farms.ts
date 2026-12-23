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
  /** 직거래 판매 업력, 년 (시뮬레이션 시작 때, 온라인 판매 농가만) */
  yearsSelling?: number;
  /** 온라인을 시작하는 해 (1 = 처음부터, Infinity = 안 함). 온라인을 할 수 있는 성향만 (DESIGN 10-30) */
  onlineFromYear?: number;
}

/** 이 해에 온라인 판매를 하는가 (온라인 성향이 아니면 false) */
export const onlineActive = (f: Farm, simYear: number) => !!f.seller && (f.onlineFromYear ?? 1) <= simYear;

/** 이 해 온라인 판매 업력 (처음부터 하던 농가는 뽑은 업력 + 지난 해, 중간에 시작한 농가는 시작한 뒤 해) */
export const sellingYears = (f: Farm, simYear: number) =>
  (f.onlineFromYear ?? 1) <= 1 ? (f.yearsSelling ?? 0) + simYear - 1 : Math.max(0, simYear - f.onlineFromYear!);

export const WHOLESALE: readonly FarmChannel[] = ["auction", "collector", "contract"];

const pick = <T>(r: Record<string, T>, crop: Crop, fallback: T): T => r[crop.id] ?? r[crop.category] ?? fallback;

/** 두 땅 종류를 한 농가가 같이 쓰는 정도 (같은 땅 1, farms.rotation.landPairs, DESIGN 10-31) */
export function landPair(c: Content, a: Crop, b: Crop): number {
  if (a.land === b.land) return 1;
  const r = c.farms.rotation;
  return r.landPairs[`${a.land}|${b.land}`] ?? r.landPairs[`${b.land}|${a.land}`] ?? r.landPairDefault;
}

/** 판매 성향의 작물 선택 배수 */
export const cropFocus = (fp: FarmerPersona, crop: Crop) => pick(fp.cropFocus, crop, 1);

/** 수확기 안에서 출하 물량 분포 (가운데 달이 많음). 평균 1 */
export function seasonCurve(crop: Crop, month: number, peakiness: number): number {
  const n = crop.harvestMonths.length;
  const k = crop.harvestMonths.indexOf(month);
  if (k < 0) return 0;
  // 자료로 맞춘 수확기 모양이 있으면 그것 (수확 달 평균 1)
  if (crop.season) {
    const h = (mo: number) => crop.season!.harvest[String(mo)] ?? 0;
    const mean = crop.harvestMonths.reduce((a, mo) => a + h(mo), 0) / n;
    return mean > 0 ? h(month) / mean : 1;
  }
  if (n < 3 || peakiness <= 0) return 1;
  const raw = (i: number) => 1 + peakiness * (1 - Math.abs((2 * (i + 0.5)) / n - 1));
  let mean = 0;
  for (let i = 0; i < n; i++) mean += raw(i);
  return raw(k) / (mean / n);
}

/**
 * 철 흐름에 따른 도매 시세 배수 (자료로 맞춘 작물만, 수확량 가중 평균 1). 없으면 undefined (물량 탄력으로 계산)
 */
export function seasonPrice(crop: Crop, month: number): number | undefined {
  const s = crop.season;
  if (!s || !crop.harvestMonths.includes(month)) return undefined;
  let w = 0, sum = 0;
  for (const mo of crop.harvestMonths) { const h = s.harvest[String(mo)] ?? 0; w += h; sum += h * (s.price[String(mo)] ?? 1); }
  return (s.price[String(month)] ?? 1) / (w > 0 ? sum / w : 1);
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
  const regionW = (crop: Crop, region: string) => {
    const w = crop.supply!.regionWeights;
    return w[region] ?? w["*"] ?? 1;
  };
  const rot = c.farms.rotation;
  const supplied = c.crops.filter((x) => x.supply);
  const overlaps = (a: Crop, b: Crop) => a.harvestMonths.some((mo) => b.harvestMonths.includes(mo));

  const farms: Farm[] = [];
  for (const reg of c.farms.regions) {
    if (!m.regions.regions.some((r) => r.id === reg.region)) continue;
    const n = Math.round(reg.farms * c.farms.scale);
    // 성향 수를 비율대로 고정 (최대 나머지 방식) 뒤 순서만 섞음: 시드마다 성향 구성이 흔들리지 않게 (DESIGN 10-30)
    const quota = fps.map((p) => (n * p.share) / shareSum);
    const cnt = quota.map(Math.floor);
    [...quota.keys()].sort((a, b) => (quota[b]! - cnt[b]!) - (quota[a]! - cnt[a]!)).slice(0, n - cnt.reduce((a, b) => a + b, 0)).forEach((i) => cnt[i]!++);
    const order = cnt.flatMap((x, i) => Array<number>(x).fill(i));
    const sr = new Rng(hashSeed(worldSeed, "farm-order", reg.region));
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(sr.next() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    for (let k = 0; k < n; k++) {
      const r = new Rng(hashSeed(worldSeed, "farm", reg.region, k));
      const pi = order[k]!;
      const fp = fps[pi]!;
      // 작목 구성: 재배 비중 × 지역 집중도 × 성향 배수로 주 작목을 뽑고,
      // 부 작목은 이미 고른 작목과 수확기가 다를수록 잘 뽑힘 (계절에 따라 다른 작목을 키움)
      const want = fp.cropsPerFarm.min + Math.floor(r.next() * (Math.max(fp.cropsPerFarm.max, fp.cropsPerFarm.min) - fp.cropsPerFarm.min + 1));
      const base = supplied.map((crop) => crop.supply!.growerShare * regionW(crop, reg.region) * cropFocus(fp, crop));
      const chosen: Crop[] = [];
      const crops: FarmCrop[] = [];
      while (chosen.length < Math.min(want, supplied.length)) {
        const w = supplied.map((crop, i) => {
          if (chosen.includes(crop)) return 0;
          if (chosen.length === 0) return base[i]!;
          return base[i]! * (chosen.some((x) => overlaps(x, crop)) ? rot.overlapPenalty : rot.seasonBonus) * landPair(c, chosen[0]!, crop);
        });
        const total = w.reduce((a, b) => a + b, 0);
        if (total <= 0) break;
        let x = r.next() * total;
        let ci = 0;
        while (ci < w.length - 1 && (x -= w[ci]!) > 0) ci++;
        const crop = supplied[ci]!;
        const sc = pick(fp.plotScale, crop, fp.plotScale.default!);
        const side = chosen.length > 0 ? rot.sidePlotScale : 1;
        crops.push({ cropId: crop.id, plots: crop.supply!.typicalPlots * side * Math.max(0.1, r.normal(sc.mean, sc.sd)) });
        chosen.push(crop);
      }
      const sum = FARM_CHANNELS.reduce((a, ch) => a + (fp.channels[ch] ?? 0), 0);
      const channels = Object.fromEntries(FARM_CHANNELS.map((ch) => [ch, (fp.channels[ch] ?? 0) / sum])) as Record<FarmChannel, number>;
      const farm: Farm = { id: `farm:${reg.region}#${k + 1}`, regionId: reg.region, personaIndex: pi, crops, channels };
      if (fp.online && channels.online > 0 && crops.length > 0) {
        farm.seller = farmSeller(c, m, farm, fp, r);
        // 업력은 따로 뽑음 (농가 고유 해시): 다른 값의 뽑기 순서를 바꾸지 않게
        const y = fp.online.yearsSelling;
        if (y) farm.yearsSelling = Math.max(0, Math.round(new Rng(hashSeed(worldSeed, "farm-years", reg.region, k)).normal(y.mean, y.sd)));
      }
      farms.push(farm);
    }
  }
  // 온라인 판매 시작 해: 온라인 성향 농가에 고정 순번(해시)을 주고, 그해 목표 비율(전체 농가 대비)만큼 앞 순번부터 온라인
  const ad = c.farms.onlineAdoption;
  const able = farms.filter((f) => f.seller);
  if (ad && able.length) {
    const start = ad.start[0] + (ad.start[1] - ad.start[0]) * new Rng(hashSeed(worldSeed, "online-start")).next();
    const ranked = able.map((f) => ({ f, u: new Rng(hashSeed(worldSeed, "online-rank", f.id)).next() })).sort((a, b) => a.u - b.u);
    const target = (y: number) => Math.min(able.length, Math.round(farms.length * (start + Math.min(ad.maxGain, ad.yearlyGain * (y - 1)))));
    ranked.forEach(({ f }, i) => {
      let y = 1;
      while (i >= target(y) && y <= 1 + Math.ceil(ad.maxGain / Math.max(ad.yearlyGain, 1e-9))) y++;
      f.onlineFromYear = i < target(y) ? y : Infinity;
    });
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
