import type { Content, Crop } from "../content/schema.ts";
import { inSeason } from "./calendar.ts";
import { WHOLESALE, dailyYieldPerPlot, seasonCurve, seasonPrice, type Farm } from "./farms.ts";
import { Rng, clamp, hashSeed } from "./rng.ts";

/**
 * 작물별 도매 시세 지수 (1 = 평년).
 * 지수 = 작황^(−해마다 탄력) × 철 흐름 × (오늘 물량 / 그날 기대 물량)^(−수확기 안 탄력) × 하루 변동
 * - 그날 기대 물량 = 농가 풀 도매 출하량 × 수확기 곡선 × 그해 작황, 오늘 물량 = 그것 + 플레이어 전날 공판장 출하량
 * - 철 흐름 = 작물 season.price (자료로 맞춘 작물) 또는 수확기 곡선^(−수확기 안 탄력)
 * - 소매 기준가(고객이 생각하는 값)는 지수의 이동 평균을 따라갑니다.
 */
export class MarketIndex {
  readonly index = new Map<string, number>();
  readonly smooth = new Map<string, number>();
  readonly supply = new Map<string, number>();
  private readonly expected = new Map<string, number>();
  private readonly shocks = new Map<string, number>();
  private readonly active = new Set<string>(); // 어제 수확기였던 작물
  /** 오늘 명절 성수기 시세 배수 (작물별, 없으면 1). 도매 지수(index)에는 넣지 않고 값을 정하는 곳에서 곱함 */
  readonly lift = new Map<string, number>();
  liftOf(cropId: string): number { return this.lift.get(cropId) ?? 1; }

  constructor(private c: Content, farms: Farm[], private seed: number) {
    const crops = new Map(c.crops.map((x) => [x.id, x]));
    for (const f of farms) {
      const ws = WHOLESALE.reduce((a, ch) => a + f.channels[ch], 0);
      for (const fc of f.crops) {
        const crop = crops.get(fc.cropId)!;
        this.expected.set(crop.id, (this.expected.get(crop.id) ?? 0) + ws * fc.plots * dailyYieldPerPlot(c, crop));
      }
    }
  }

  /** 그해 작황 (평균 1의 로그정규). 같은 시드·작물·해 → 같은 값 */
  yearShock(cropId: string, year: number): number {
    const k = `${cropId}|${year}`;
    let v = this.shocks.get(k);
    if (v === undefined) {
      const sd = this.c.farms.market.yearShockSd;
      v = sd > 0 ? Math.exp(new Rng(hashSeed(this.seed, "harvest", cropId, year)).normal(-(sd * sd) / 2, sd)) : 1;
      this.shocks.set(k, v);
    }
    return v;
  }

  /** 밭 plots칸의 오늘 생산량 (수확기 곡선 × 작황 반영, 소수) */
  produced(crop: Crop, plots: number, month: number, year: number): number {
    if (!inSeason(crop, month)) return 0;
    return plots * dailyYieldPerPlot(this.c, crop) * seasonCurve(crop, month, this.c.farms.market.seasonPeakiness) * this.yearShock(crop.id, year);
  }

  /** 하루 시작에 호출. extra = 플레이어 전날 공판장 출하량 */
  update(month: number, year: number, extra: ReadonlyMap<string, number>, rng: Rng): void {
    const mk = this.c.farms.market;
    const alpha = 2 / (mk.smoothingDays + 1);
    for (const crop of this.c.crops) {
      const exp = this.expected.get(crop.id) ?? 0;
      if (!inSeason(crop, month)) {
        this.index.set(crop.id, 1); this.smooth.set(crop.id, 1); this.supply.set(crop.id, 0);
        this.active.delete(crop.id);
        continue;
      }
      const curve = seasonCurve(crop, month, mk.seasonPeakiness), shock = this.yearShock(crop.id, year);
      const expectedToday = exp * curve * shock;
      const s = expectedToday + (extra.get(crop.id) ?? 0);
      this.supply.set(crop.id, s);
      // 작황(해마다) × 철 흐름(자료 곡선, 없으면 수확기 곡선의 물량 탄력) × 오늘 물량이 그날 기대보다 많은 만큼(플레이어 출하)
      const seasonal = seasonPrice(crop, month) ?? Math.pow(Math.max(curve, 1e-9), -mk.flexibility);
      const base = exp > 0
        ? Math.pow(shock, -mk.yearFlexibility) * seasonal * Math.pow(Math.max(s, 1e-9) / Math.max(expectedToday, 1e-9), -mk.flexibility)
        : 1;
      const idx = clamp(base * Math.exp(rng.normal(0, mk.dailyNoiseSd)), mk.minIndex, mk.maxIndex);
      const prev = this.smooth.get(crop.id);
      this.index.set(crop.id, idx);
      // 수확기 첫날은 그날 지수에서 시작, 이후 이동 평균
      this.smooth.set(crop.id, prev === undefined || !this.active.has(crop.id) ? idx : prev + alpha * (idx - prev));
      this.active.add(crop.id);
    }
  }

  /** 고객이 생각하는 소매 기준가 */
  retailRef(crop: Crop, month: number): number {
    return (inSeason(crop, month) ? crop.basePrice * (this.smooth.get(crop.id) ?? 1) : crop.basePrice * this.c.economy.outOfSeasonPriceMultiplier) * this.liftOf(crop.id);
  }

  expectedSupply(cropId: string): number { return this.expected.get(cropId) ?? 0; }
}
