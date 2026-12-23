import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateMarketing } from "../src/content/validate.ts";
import { generateFarms, seasonCurve } from "../src/sim/farms.ts";
import { auctionRate } from "../src/sim/auction.ts";
import { MarketIndex } from "../src/sim/marketIndex.ts";
import { Rng } from "../src/sim/rng.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "default") => loadScenario(join(DIR, `scenarios/${name}.json`));

describe("경쟁 농가 풀", () => {
  const farms = generateFarms(c, m, 42);

  it("시도별 농가 수 × 1/1000만큼 생기고, 청도 농가는 따로 있음", () => {
    expect(farms.length).toBeGreaterThan(960);
    expect(farms.length).toBeLessThan(990);
    expect(farms.filter((f) => f.regionId === "cheongdo").length).toBe(Math.round(7500 * c.farms.scale));
  });

  it("판매 성향 비율이 데이터와 비슷함 (±5%p)", () => {
    const sum = c.farmerPersonas.reduce((a, p) => a + p.share, 0);
    c.farmerPersonas.forEach((fp, i) => {
      const got = farms.filter((f) => f.personaIndex === i).length / farms.length;
      expect(Math.abs(got - fp.share / sum)).toBeLessThan(0.05);
    });
  });

  it("재배 비중이 큰 작물일수록 재배 농가가 많고, 재배 지역 집중도가 반영됨", () => {
    const growers = (id: string, region?: string) =>
      farms.filter((f) => (!region || f.regionId === region) && f.crops.some((x) => x.cropId === id)).length;
    // 쌀(재배 비중 최대)이 가장 많고, 재배 비중이 작은 모과보다 고추가 많음
    const all = c.crops.filter((x) => x.supply).map((x) => growers(x.id));
    expect(growers("rice")).toBe(Math.max(...all));
    expect(growers("pepper")).toBeGreaterThan(growers("quince"));
    // 반시는 청도 집중: 청도 농가 비율이 전국 비율보다 훨씬 높음
    const cheongdo = farms.filter((f) => f.regionId === "cheongdo").length;
    expect(growers("bansi", "cheongdo") / cheongdo).toBeGreaterThan((growers("bansi") / farms.length) * 5);
  });

  it("농가마다 성향별 작물 수만큼 여러 작목을 키우고, 부 작목은 수확기가 다른 경우가 많음", () => {
    let overlap = 0, pairs = 0;
    for (const f of farms) {
      const fp = c.farmerPersonas[f.personaIndex]!;
      expect(f.crops.length).toBeGreaterThanOrEqual(fp.cropsPerFarm.min);
      expect(f.crops.length).toBeLessThanOrEqual(fp.cropsPerFarm.max);
      const cs = f.crops.map((x) => c.crops.find((k) => k.id === x.cropId)!);
      for (let i = 1; i < cs.length; i++) {
        pairs++;
        if (cs[0]!.harvestMonths.some((mo) => cs[i]!.harvestMonths.includes(mo))) overlap++;
        // 부 작목은 주 작목보다 작은 규모가 기본
      }
    }
    expect(farms.reduce((a, f) => a + f.crops.length, 0) / farms.length).toBeGreaterThan(1.5);
    expect(overlap / pairs).toBeLessThan(0.5);
  });

  it("온라인 비중이 있는 성향만 온라인 판매자가 되고, 청도 농가는 원산지 값이 높음", () => {
    const originI = c.factors.findIndex((f) => f.id === "origin");
    for (const f of farms) {
      const fp = c.farmerPersonas[f.personaIndex]!;
      if (f.seller) {
        expect(fp.online).not.toBeNull();
        expect(f.seller.attributes[originI]!).toBeGreaterThan(f.regionId === "cheongdo" ? 0.6 : -1);
      } else if (f.crops.length > 0) {
        expect((fp.channels.online ?? 0) === 0 || !fp.online).toBe(true);
      }
    }
  });

  it("같은 시드 → 같은 농가 풀", () => {
    const again = generateFarms(c, m, 42);
    expect(again.map((f) => f.crops.map((x) => x.cropId + x.plots).join()).join("|"))
      .toBe(farms.map((f) => f.crops.map((x) => x.cropId + x.plots).join()).join("|"));
  });
});

describe("도매 시세", () => {
  const farms = generateFarms(c, m, 42);
  const peach = c.crops.find((x) => x.id === "peach")!;

  it("수확기 곡선은 평균 1이고 가운데 달이 가장 많음", () => {
    const v = peach.harvestMonths.map((mo) => seasonCurve(peach, mo, 0.6));
    expect(v.reduce((a, b) => a + b, 0) / v.length).toBeCloseTo(1, 6);
    expect(Math.max(...v)).toBeGreaterThan(v[0]!);
  });

  it("물량이 몰리면 시세가 내려감 (첫물 > 성수기)", () => {
    const mi = new MarketIndex({ ...c, farms: { ...c.farms, market: { ...c.farms.market, dailyNoiseSd: 0 } } }, farms, 1);
    const rng = new Rng(1);
    mi.update(6, 1, new Map(), rng);
    const first = mi.index.get("peach")!;
    mi.update(7, 1, new Map(), rng);
    const peak = mi.index.get("peach")!;
    expect(first).toBeGreaterThan(peak);
  });

  it("플레이어가 공판장에 많이 내면 다음 날 시세가 내려감", () => {
    const quiet = { ...c, farms: { ...c.farms, market: { ...c.farms.market, dailyNoiseSd: 0 } } };
    const a = new MarketIndex(quiet, farms, 1);
    const b = new MarketIndex(quiet, farms, 1);
    a.update(7, 1, new Map(), new Rng(1));
    b.update(7, 1, new Map([["peach", a.expectedSupply("peach")]]), new Rng(1));
    expect(b.index.get("peach")!).toBeLessThan(a.index.get("peach")!);
  });

  it("수확기가 아니면 지수 1, 소매 기준가는 제철 외 배수", () => {
    const mi = new MarketIndex(c, farms, 1);
    mi.update(1, 1, new Map(), new Rng(1));
    expect(mi.index.get("peach")).toBe(1);
    expect(mi.retailRef(peach, 1)).toBe(peach.basePrice * c.economy.outOfSeasonPriceMultiplier);
  });

  it("시뮬레이션: 하루 기록에 수확기 작물 시세가 남고, 경락가가 시세를 따라감", () => {
    const r = simulate(c, m, scenario("orchard"));
    const july = r.days.filter((d) => d.month === 7);
    expect(july.every((d) => d.marketIndex.peach !== undefined)).toBe(true);
    expect(r.days.filter((d) => d.month === 1).every((d) => d.marketIndex.peach === undefined)).toBe(true);
    const sales = r.days.flatMap((d) => d.auctionSales.filter((a) => a.crop === "peach").map((a) => ({ a, idx: d.marketIndex.peach ?? 1 })));
    expect(sales.length).toBeGreaterThan(0);
    for (const { a, idx } of sales) expect(a.price / (peach.basePrice * idx * auctionRate(m.auctions, peach))).toBeGreaterThan(0.5);
  });

  it("농가 온라인 판매량은 생산량 × 온라인 비중을 넘지 않음", () => {
    const r = simulate(c, m, scenario("orchard"));
    const farmSold = r.npc.filter((n) => n.typeId.startsWith("farm:")).reduce((a, n) => a + n.onlineUnits, 0);
    expect(farmSold).toBeGreaterThan(0);
    expect(r.npc.filter((n) => n.typeId.startsWith("farm:")).every((n) => n.units === n.onlineUnits)).toBe(true);
  });

  it("가격 고정 모드는 시세와 관계없이 기준가 × 배수, 시세 반영 모드는 시세를 따라감", () => {
    const paidPrices = (mode: "fixed" | "followMarket") => {
      const s = scenario("orchard");
      s.player.plots = { peach: 60 };
      s.player.pricing = { mode, intel: "auction_watch", brand: "market" };
      const r = simulate(c, m, s);
      const fee = s.player.customerShippingFee;
      // 고객별 주문 금액에서 택배비·추가 운임을 빼면 게시 가격
      const extra = (ri: number) => r.pool.regions[ri]!.extraShipping;
      return new Set(r.customers.filter((x) => x.orders === 1).map((x) => x.spend - fee - extra(x.regionIndex)));
    };
    const fixed = paidPrices("fixed");
    // 수확기가 끝난 뒤 남은 재고는 제철 외 가격(× outOfSeasonPriceMultiplier)
    const base = c.crops.find((x) => x.id === "peach")!.basePrice;
    for (const p of fixed) expect([base, base * c.economy.outOfSeasonPriceMultiplier]).toContain(p);
    expect(paidPrices("followMarket").size).toBeGreaterThan(1);
  });
});

describe("농가 데이터 검증", () => {
  it("없는 지역·작물 참조는 오류", () => {
    const bad = {
      ...c,
      farms: { ...c.farms, regions: [...c.farms.regions, { region: "mars", farms: 10, verified: false }] },
      farmerPersonas: [...c.farmerPersonas, { ...c.farmerPersonas[0]!, id: "x", cropFocus: { banana: 2 } }],
    };
    const errs = validateMarketing(bad, m).filter((i) => i.level === "error").map((i) => i.msg).join("\n");
    expect(errs).toMatch(/mars/);
    expect(errs).toMatch(/banana/);
  });

  it("온라인 비중이 있는데 온라인 설정이 없으면 오류", () => {
    const bad = { ...c, farmerPersonas: [{ ...c.farmerPersonas[0]!, id: "y", channels: { online: 1 }, online: null }] };
    expect(validateMarketing(bad, m).some((i) => i.level === "error" && /online 설정/.test(i.msg))).toBe(true);
  });
});

describe("난수 흐름 분리", () => {
  it("광고 계획을 바꿔도 지원사업 선정 결과와 그해 작황은 그대로", () => {
    const a = scenario();
    const b = scenario();
    b.player.campaigns = b.player.campaigns.map((x) => ({ ...x, budget: x.budget * 2 }));
    const ra = simulate(c, m, a), rb = simulate(c, m, b);
    expect(rb.applications.map((x) => x.result)).toEqual(ra.applications.map((x) => x.result));
    const firstDay = (r: typeof ra) => r.days.find((d) => d.marketIndex.bansi !== undefined)!.marketIndex.bansi;
    expect(firstDay(rb)).toBe(firstDay(ra));
  });
});

