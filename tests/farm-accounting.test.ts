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

  it("노동: 필요 시간 = 가족 + 계절근로자 + 일용 + 못 한 작업, 가족 시간은 하루 한도 이하", () => {
    const L = c.economy.labor;
    const cap = s.player.profile.family.reduce((a, x) => a + x.maxHoursPerMonth, 0) / c.calendar.daysPerMonth;
    for (const d of days) {
      expect(d.labor.family + d.labor.seasonal + d.labor.day + d.labor.shortage).toBeCloseTo(d.labor.required, 6);
      expect(d.labor.family).toBeLessThanOrEqual(cap + 1e-9);
      expect(d.familyLaborCost).toBeCloseTo(d.labor.family * L.familyWagePerHour, 6);
      // 일용은 가족 한도를 다 쓴 뒤에만, 못 한 작업은 일용까지 다 쓴 뒤에만
      if (d.labor.day > 0) expect(d.labor.family).toBeCloseTo(cap, 6);
      const peak = L.peakMonths.includes(d.month);
      const avail = L.dayLabor.filter((x) => !x.months || x.months.includes(d.month))
        .reduce((a, x) => a + (peak ? x.peakAvailableHoursPerMonth : x.availableHoursPerMonth), 0) / c.calendar.daysPerMonth;
      expect(d.labor.day).toBeLessThanOrEqual(avail + 1e-9);
      if (d.labor.shortage > 1e-9) expect(d.labor.day).toBeCloseTo(avail, 6);
      // 일용 노임은 가장 싼 값과 가장 비싼 값 사이
      const wages = L.dayLabor.map((x) => (peak ? x.peakWagePerHour : x.wagePerHour));
      if (d.labor.day > 0) {
        expect(d.cost.dayLabor / d.labor.day).toBeGreaterThanOrEqual(Math.min(...wages) - 1e-6);
        expect(d.cost.dayLabor / d.labor.day).toBeLessThanOrEqual(Math.max(...wages) + 1e-6);
      }
    }
  });

  it("관리 작업은 careWeights의 달에만, 노동 수요는 적과·수확철에 몰림", () => {
    const young = scenario();
    young.player.plots = { peach: 10 };
    young.player.orchardAgeYears = 0; // 수확 없음 → 관리 작업만
    const r2 = simulate(c, m, young);
    const share = c.crops.find((x) => x.id === "peach")!.careShare;
    for (const d of r2.days) if (share[d.month - 1] === 0) expect(d.labor.required).toBe(0);
    const may = sum(r2.days.filter((d) => d.month === 5), (d) => d.labor.required);
    const feb = sum(r2.days.filter((d) => d.month === 2), (d) => d.labor.required);
    expect(may).toBeGreaterThan(feb * 2); // 적과·봉지 씌우기
    // 혼자 하는 과수원: 고용은 겨울에는 거의 없고 적과·수확철에 몰림
    const solo = scenario("orchard-solo");
    const sd = simulate(c, m, solo).days;
    const winterHired = sum(sd.filter((d) => d.month === 12 || d.month === 1), (d) => d.labor.day + d.labor.seasonal);
    const peakHired = sum(sd.filter((d) => [5, 6, 10].includes(d.month)), (d) => d.labor.day + d.labor.seasonal);
    expect(peakHired).toBeGreaterThan(0);
    expect(winterHired).toBeLessThan(peakHired * 0.1);
  });

  it("일손이 모자라면 수확을 놓침, 계절근로자를 쓰면 줄어듦", () => {
    const big = scenario("orchard");
    for (const id of ["bansi", "peach", "plum", "jujube"]) big.player.plots[id] = big.player.plots[id]! * 2;
    const none = simulate(c, m, big).days;
    const lost = sum(none, (d) => d.units.unharvested);
    expect(lost).toBeGreaterThan(0);
    big.player.labor.seasonalWorkers = [{ count: 2, startMonth: 6, months: 6 }];
    const withW = simulate(c, m, big).days;
    expect(sum(withW, (d) => d.units.unharvested)).toBeLessThan(lost);
  });

  it("계절근로자: 계약 달에만 일하고, 일이 없어도 계약 시간만큼 비용이 듦", () => {
    const sw = c.economy.labor.seasonalWorker;
    const s2 = scenario();
    const contract = { count: 1, startMonth: 6, months: 6 };
    s2.player.labor.seasonalWorkers = [contract];
    const ds = simulate(c, m, s2).days;
    const inContract = (mo: number) => (mo - contract.startMonth + 12) % 12 < contract.months;
    for (const d of ds) {
      if (!inContract(d.month)) { expect(d.labor.seasonal).toBe(0); expect(d.cost.seasonalLabor).toBe(0); continue; }
      const cap = (contract.count * sw.contractHoursPerMonth) / c.calendar.daysPerMonth;
      expect(d.labor.seasonal + d.labor.seasonalIdle).toBeCloseTo(cap, 6);
      expect(d.cost.seasonalLabor).toBeGreaterThanOrEqual(cap * sw.wagePerHour);
    }
    // 0.75ha 소규모 농장에서는 계약 시간 대부분이 놀아서 손해
    expect(sum(ds, (d) => d.labor.seasonalIdle)).toBeGreaterThan(sum(ds, (d) => d.labor.seasonal));
  });

  it("고정비: 임차료는 면적 비례, 감가상각은 작목별(없으면 기본값), 내 땅이면 임차료 없음", () => {
    const area10a = Object.values(s.player.plots).reduce((a, b) => a + (b ?? 0), 0) / 10;
    expect(sum(days, (d) => d.cost.landRent)).toBeCloseTo(area10a * c.economy.fixedCosts.landRentPer10aYear, 0);
    const dep = Object.entries(s.player.plots).reduce((acc, [id, n]) => {
      const cr = c.crops.find((x) => x.id === id)!;
      return acc + (n ?? 0) * (cr.depreciationPerPlot ?? c.economy.fixedCosts.depreciationPer10aYear / 10);
    }, 0);
    expect(sum(days, (d) => d.cost.depreciation)).toBeCloseTo(dep, 0);
    const own = scenario("orchard");
    own.player.profile.ownedLandShare = 1;
    expect(sum(simulate(c, m, own).days, (d) => d.cost.landRent)).toBe(0);
  });

  it("현금에는 감가상각과 자가노동비가 빠지지 않음", () => {
    const a = scenario(), b = scenario();
    b.player.profile.family = [{ name: "나", maxHoursPerMonth: 100000 }]; // 모든 일을 가족이 함 → 자가노동비↑, 고용비 0
    const ra = simulate(c, m, a), rb = simulate(c, m, b);
    const hiredA = sum(ra.days, (d) => d.cost.dayLabor + d.cost.seasonalLabor);
    expect(sum(ra.days, (d) => d.units.unharvested)).toBe(0); // 수확 손실이 있으면 현금 비교가 달라짐
    expect(sum(rb.days, (d) => d.cost.dayLabor)).toBe(0);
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

  it("납품처별 작물별 하루 납품량은 발주 한도(하루 한도 × 신뢰 배수 최대) 이하, 직매장 전체 하루 판매량도 한도 이하", () => {
    const s = scenario("orchard");
    s.player.attributes.quality = 0.9;
    const r = simulate(c, m, s);
    for (const d of r.days) {
      const per = new Map<string, number>();
      for (const x of d.retailSales) per.set(`${x.buyer}|${x.crop}`, (per.get(`${x.buyer}|${x.crop}`) ?? 0) + x.qty);
      // 선물 세트 납품(시즌 발주)은 따로 셈
      for (const [k, q] of per) {
        const id = k.split("|")[0]!;
        if (s.player.giftRetail.includes(id)) continue;
        expect(q).toBeLessThanOrEqual(Math.round(c.sellerTypes.find((t) => t.id === id)!.buyer!.dailyCapPerCrop * c.channels.account.orderScale[1]));
      }
      expect(d.units.local).toBeLessThanOrEqual(c.economy.localStore.dailyCapTotal);
    }
  });

  it("어느 판매처도 받지 않는 물량은 산지유통인이 가져가 버리는 재고가 줄어듦", () => {
    // 자료로 맞춘 공판장 배정량으로는 예시 농장 물량이 다 나가므로, 배정량을 줄이고 반시 풍년이 드는 시드로 넘침을 만듦
    const mm = structuredClone(m);
    for (const mk of mm.auctions.markets) mk.dailyCapKg = mk.id === "daegu_bukbu" ? 600 : 200;
    const r = simulate(c, mm, { ...scenario("orchard"), seed: 42, years: 2 });
    expect(sum(r.days, (d) => d.units.collector)).toBeGreaterThan(0);
    expect(sum(r.days, (d) => d.units.spoiled)).toBe(0);
  });
});

describe("가족 노동", () => {
  it("부부 2인이면 혼자일 때보다 고용이 줄고 자가노동비가 늘어남", () => {
    const two = scenario("orchard");
    const one = scenario("orchard");
    one.player.profile.family = [two.player.profile.family[0]!];
    const r2 = simulate(c, m, two).days, r1 = simulate(c, m, one).days;
    const hired = (ds: DayRecord[]) => sum(ds, (d) => d.labor.day + d.labor.seasonal);
    expect(hired(r2)).toBeLessThan(hired(r1));
    expect(sum(r2, (d) => d.familyLaborCost)).toBeGreaterThan(sum(r1, (d) => d.familyLaborCost));
  });
});
