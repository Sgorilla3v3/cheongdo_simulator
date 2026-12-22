import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { harvestsPerSeason } from "../src/sim/calendar.ts";
import { simulate, type DayRecord } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "default") => loadScenario(join(DIR, `scenarios/${name}.json`));
const sum = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);

describe("실제 면적 기준 작물 자료 (밭 1칸 = 1a)", () => {
  it("10a 자료에서 1a 수량·경영비·노동 시간을 계산", () => {
    const peach = c.crops.find((x) => x.id === "peach")!;
    const f = peach.farming!;
    const annual = f.yieldKgPer10a / 10 / f.unitKg;
    expect(peach.yieldPerPlot * harvestsPerSeason(c.calendar, peach)).toBeCloseTo(annual, 6);
    expect(peach.operatingCostPerPlot).toBe(f.operatingCostPer10a / 10);
    expect(peach.laborHoursPerPlot).toBe(f.laborHoursPer10a / 10);
    expect(peach.productionCost).toBe(Math.round(f.operatingCostPer10a / 10 / annual));
  });

  it("재수확 작물도 연 수량이 10a 자료와 같음", () => {
    const minari = c.crops.find((x) => x.id === "minari")!;
    expect(minari.yieldPerPlot * harvestsPerSeason(c.calendar, minari)).toBeCloseTo(minari.farming!.yieldKgPer10a / 10 / minari.farming!.unitKg, 6);
  });
});

describe("손익 구조 (조수입 − 경영비 = 농업소득, − 자가노동비 = 순수익)", () => {
  const s = scenario("orchard");
  const r = simulate(c, m, s);
  const days = r.days;

  it("노동: 필요 시간 = 내 시간 + 고용 시간, 내 시간은 하루 가용 시간 이하", () => {
    const cap = s.player.profile.workHoursPerYear / (12 * c.calendar.daysPerMonth);
    for (const d of days) {
      expect(d.labor.self + d.labor.hired).toBeCloseTo(d.labor.required, 6);
      expect(d.labor.self).toBeLessThanOrEqual(cap + 1e-9);
      expect(d.cost.hiredLabor).toBeCloseTo(d.labor.hired * c.economy.labor.hiredWagePerHour, 6);
      expect(d.selfLaborCost).toBeCloseTo(d.labor.self * c.economy.labor.selfWagePerHour, 6);
    }
    // 1.85ha 과수원은 혼자서 못 함
    expect(sum(days, (d) => d.labor.hired)).toBeGreaterThan(0);
  });

  it("고정비: 임차료·감가상각은 면적 비례, 내 땅이면 임차료 없음", () => {
    const area10a = Object.values(s.player.plots).reduce((a, b) => a + (b ?? 0), 0) / 10;
    expect(sum(days, (d) => d.cost.landRent)).toBeCloseTo(area10a * c.economy.fixedCosts.landRentPer10aYear, 0);
    expect(sum(days, (d) => d.cost.depreciation)).toBeCloseTo(area10a * c.economy.fixedCosts.depreciationPer10aYear, 0);
    const own = scenario("orchard");
    own.player.profile.ownedLandShare = 1;
    expect(sum(simulate(c, m, own).days, (d) => d.cost.landRent)).toBe(0);
  });

  it("현금에는 감가상각과 자가노동비가 빠지지 않음", () => {
    const a = scenario(), b = scenario();
    b.player.profile.workHoursPerYear = 100000; // 모든 일을 내가 함 → 자가노동비↑, 고용 노동비 0
    const ra = simulate(c, m, a), rb = simulate(c, m, b);
    const hiredA = sum(ra.days, (d) => d.cost.hiredLabor);
    // 고용하던 만큼 현금이 더 남음 (자가노동비는 현금 지출이 아님)
    expect(rb.days.at(-1)!.cash - ra.days.at(-1)!.cash).toBeCloseTo(hiredA, -2);
  });

  it("새로 심은 과수원도 관리 비용과 노동은 듦", () => {
    const young = scenario();
    young.player.plots = { peach: 10 };
    young.player.orchardAgeYears = 0;
    const r2 = simulate(c, m, young);
    expect(sum(r2.days, (d) => d.units.produced)).toBe(0);
    expect(sum(r2.days, (d) => d.cost.operating)).toBeGreaterThan(0);
    expect(sum(r2.days, (d) => d.labor.required)).toBeGreaterThan(0);
  });
});

describe("유통업체: 경쟁 판매자이면서 납품처", () => {
  it("품질·사업 단계 조건을 못 채우면 대형마트·백화점에 납품 못 함", () => {
    const r = simulate(c, m, scenario()); // 품질 0.65
    const buyers = new Set(r.days.flatMap((d) => d.retailSales.map((x) => x.buyer)));
    expect(buyers.has("big_mart")).toBe(false);
    expect(buyers.has("department_store")).toBe(false);
    expect(buyers.has("local_mart")).toBe(true);
  });

  it("품질을 올리고 입점 단계가 되면 대형마트·백화점 납품이 열림", () => {
    const s = scenario();
    s.player.attributes.quality = 0.85;
    const r = simulate(c, m, s);
    const buyers = new Set(r.days.flatMap((d) => d.retailSales.map((x) => x.buyer)));
    expect(buyers.has("big_mart") || buyers.has("department_store")).toBe(true);
    const mp = m.stages.find((x) => x.id === "marketplace")!.order;
    for (const d of r.days) for (const x of d.retailSales) {
      if (x.buyer === "big_mart" || x.buyer === "department_store") expect(m.stages.find((st) => st.id === d.stage)!.order).toBeGreaterThanOrEqual(mp);
    }
  });

  it("납품처별 작물별 하루 납품량은 한도 이하, 직매장 전체 하루 판매량도 한도 이하", () => {
    const s = scenario("orchard");
    s.player.attributes.quality = 0.9;
    const r = simulate(c, m, s);
    for (const d of r.days) {
      const per = new Map<string, number>();
      for (const x of d.retailSales) per.set(`${x.buyer}|${x.crop}`, (per.get(`${x.buyer}|${x.crop}`) ?? 0) + x.qty);
      for (const [k, q] of per) expect(q).toBeLessThanOrEqual(c.sellerTypes.find((t) => t.id === k.split("|")[0])!.buyer!.dailyCapPerCrop);
      expect(d.units.local).toBeLessThanOrEqual(c.economy.localStore.dailyCapTotal);
    }
  });

  it("어느 판매처도 받지 않는 물량은 산지유통인이 가져가 버리는 재고가 줄어듦", () => {
    const r = simulate(c, m, scenario("orchard"));
    expect(sum(r.days, (d) => d.units.collector)).toBeGreaterThan(0);
    expect(sum(r.days, (d) => d.units.spoiled)).toBe(0);
  });
});
