import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent } from "../src/content/validate.ts";
import { arrivalValue, Inventory, roomAgingRate, roomShelfInMonth, storageDays, valueAt } from "../src/sim/inventory.ts";
import { simulate, type DayRecord } from "../src/sim/simulation.ts";
import { auctionNet, collectorPrice } from "../src/sim/auction.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "orchard") => loadScenario(join(DIR, `scenarios/${name}.json`));
const sum = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);
const crops = new Map(c.crops.map((x) => [x.id, x]));
const eq = (id: string) => c.storage.find((x) => x.id === id)!;

describe("보관 장비별 보관 기간", () => {
  it("저온저장고에 넣은 묶음은 상온보다 오래 가고 가치도 늦게 떨어진다", () => {
    const inv = new Inventory(c.calendar, crops);
    inv.install(eq("cold_storage"));
    inv.add("bansi", 10, 0, true);
    inv.add("bansi", 10, 0, false);
    expect(inv.stored("bansi")).toBe(10);
    const bansi = crops.get("bansi")!;
    const perDay = c.calendar.realDaysPerMonth / c.calendar.daysPerMonth;
    expect(inv.storedDaysLeft("bansi", 0)).toBeCloseTo(storageDays(eq("cold_storage"), bansi) / perDay, 6);
    const wear = bansi.shelfLifeDays * 0.9;
    expect(valueAt(bansi, wear, 50, 0.7)).toBeGreaterThan(valueAt(bansi, wear));
    // 상온 묶음이 다 상한 뒤에도 저장고 묶음은 남음 (10월 기온으로 하루씩 노화)
    let spoiled = 0;
    for (let d = 1; d <= 10 && spoiled === 0; d++) { inv.startDay(10); spoiled = inv.discardExpired(d).get("bansi") ?? 0; }
    expect(spoiled).toBe(10);
    expect(inv.stock("bansi")).toBe(10);
  });

  it("용량(kg)을 넘으면 나머지는 상온에 둔다", () => {
    const inv = new Inventory(c.calendar, crops);
    inv.install(eq("cold_storage"));
    const unitKg = crops.get("bansi")!.farming!.unitKg;
    const fit = Math.floor(eq("cold_storage").capacityKg / unitKg);
    const placed = inv.add("bansi", fit + 50, 0, true);
    expect(placed["cold_storage"]).toBe(fit);
    expect(inv.stored("bansi")).toBe(fit);
    expect(inv.stock("bansi")).toBe(fit + 50);
  });

  it("CA 저장고는 지정한 작물만 넣는다", () => {
    const inv = new Inventory(c.calendar, crops);
    inv.install(eq("ca_storage"));
    expect(inv.add("peach", 10, 0, true)["ca_storage"]).toBeUndefined();
    expect(inv.add("bansi", 10, 0, true)["ca_storage"]).toBe(10);
  });

  it("예냉은 모든 수확분의 상온 보관 기간을 늘린다", () => {
    const a = new Inventory(c.calendar, crops), b = new Inventory(c.calendar, crops);
    b.install(eq("precooler"));
    a.startDay(10, false); b.startDay(10, false);
    a.add("bansi", 5, 0); b.add("bansi", 5, 0);
    // 하루씩 노화시키며 상온 묶음이 처음 만료되는 날을 셈
    const firstSpoil = (inv: Inventory) => { for (let d = 1; d < 50; d++) { inv.startDay(10); if (inv.discardExpired(d).get("bansi")) return d; } return 99; };
    expect(firstSpoil(b)).toBeGreaterThan(firstSpoil(a));
  });

  it("먼저 상하는 묶음부터 판다", () => {
    const inv = new Inventory(c.calendar, crops);
    inv.install(eq("cold_storage"));
    inv.add("bansi", 3, 0, true); // 저장고, 오래감
    inv.add("bansi", 3, 2, false); // 나중에 땄지만 상온
    expect(inv.take("bansi", 3, 3).every((p) => p.store === "room")).toBe(true);
  });
});

describe("저장 전략과 손익", () => {
  const run = (equipment: { id: string; count: number; installMonth: number; subsidized: boolean }[]) => {
    const s = scenario();
    s.years = 2;
    s.player.storage.equipment = equipment;
    return simulate(c, m, s).days;
  };
  const none = run([]);
  const cold = run([{ id: "cold_storage", count: 1, installMonth: 1, subsidized: true }]);

  it("설치비 자부담은 설치한 날 현금으로, 비용은 내용연수에 나눈 감가상각으로", () => {
    const e = eq("cold_storage");
    const own = e.capex * (1 - e.subsidyRate);
    expect(sum(cold, (d) => d.storage.investment)).toBe(own);
    expect(cold[0]!.storage.investment).toBe(own);
    const daysPerYear = 12 * c.calendar.daysPerMonth;
    expect(sum(cold, (d) => d.cost.depreciation) - sum(none, (d) => d.cost.depreciation)).toBeCloseTo((own / e.usefulLifeYears) * 2, -1);
    expect(cold.length).toBe(2 * daysPerYear);
  });

  it("저장하면 제철이 지난 뒤에 팔고, 그때는 연중 도매시장·직거래로 낸다", () => {
    expect(sum(cold, (d) => d.storage.placed)).toBeGreaterThan(0);
    expect(sum(cold, (d) => d.storage.soldFromStorage)).toBeGreaterThan(0);
    const offSeasonAuction = cold.flatMap((d) => d.auctionSales).filter((x) => x.market === "daegu_bukbu");
    expect(offSeasonAuction.length).toBeGreaterThan(0);
  });

  it("전기·유지비는 저장 물량이 있는 날만", () => {
    for (const d of cold) if (d.cost.storagePower > 0) expect(d.storage.storedUnits + d.storage.placed + d.storage.soldFromStorage).toBeGreaterThan(0);
    expect(sum(none, (d) => d.cost.storagePower)).toBe(0);
  });

  it("제철 뒤 공판장 배정량을 넘게 붙잡아 두지 않는다 (12월에 산지유통인으로 몰아 팔지 않음)", () => {
    const dec = cold.filter((d) => d.month === 12);
    const decAuction = sum(dec, (d) => d.auctionSales.filter((x) => x.crop === "bansi").reduce((a, x) => a + x.qty, 0));
    expect(decAuction).toBeGreaterThan(0);
    // 12월 산지유통인 물량은 저장고 없이 돌린 것보다 많지 않음 (온라인 수요에 따라 남는 몇 상자는 허용: 12월 공판장 출하의 5% 이내)
    const extra = sum(dec, (d) => d.units.collector) - sum(none.filter((d) => d.month === 12), (d) => d.units.collector);
    expect(extra).toBeLessThanOrEqual(0.05 * decAuction);
  });
});

describe("보관 장비 데이터", () => {
  it("없는 장비는 검증 오류", () => {
    const s = scenario();
    s.player.storage.equipment = [{ id: "nope", count: 1, installMonth: 1, subsidized: false }];
    expect(validateContent(c, s, m).some((x) => x.level === "error" && x.msg.includes("nope"))).toBe(true);
  });

  it("content/storage 폴더로 장비 추가", () => {
    const dir = mkdtempSync(join(tmpdir(), "content-"));
    cpSync(DIR, dir, { recursive: true });
    mkdirSync(join(dir, "storage"), { recursive: true });
    writeFileSync(join(dir, "storage/freezer.json"), JSON.stringify({ equipment: [{
      id: "freezer", name: "냉동고 (아이스홍시)", kind: "cold", capacityKg: 2000, defaultMultiplier: 0,
      days: { bansi: 300 }, capex: 8000000, usefulLifeYears: 8, subsidyRate: 0, powerPerMonth: 80000,
    }] }));
    const c2 = loadContent(dir);
    expect(c2.storage.map((x) => x.id)).toContain("freezer");
    expect(validateContent(c2).filter((x) => x.level === "error")).toEqual([]);
  });
});

describe("공판장 하루 배정량", () => {
  const run = (mut?: (mm: typeof m) => void) => {
    const mm = structuredClone(m);
    mut?.(mm);
    const s = scenario();
    s.years = 2;
    s.player.storage.equipment = [];
    return simulate(c, mm, s).days;
  };
  // 자료로 맞춘 배정량(청도 3,400kg)은 예시 농장에서 거의 차지 않으므로, 장치를 확인하려고 작게 줄여 봄
  const tight = (mm: typeof m) => { for (const mk of mm.auctions.markets) mk.dailyCapKg = mk.id === "daegu_bukbu" ? 600 : 200; };
  const capped = run(tight);
  const open = run((mm) => { for (const mk of mm.auctions.markets) { delete mk.dailyCapKg; mk.bulkDiscount = 0; } });

  it("한 공판장에 하루 배정량(kg)을 넘게 내지 않는다", () => {
    const crop = crops.get("bansi")!;
    for (const d of capped) {
      const by = new Map<string, number>();
      for (const x of d.auctionSales) if (x.crop === "bansi") by.set(x.market, (by.get(x.market) ?? 0) + x.qty);
      for (const [id, q] of by) {
        expect(q * crop.farming!.unitKg).toBeLessThanOrEqual(id === "daegu_bukbu" ? 600 : 200);
      }
    }
  });

  it("배정량을 넘는 물량은 다른 공판장·납품·산지유통인으로 간다", () => {
    expect(sum(capped, (d) => d.units.auction)).toBeLessThan(sum(open, (d) => d.units.auction));
    expect(sum(capped, (d) => d.units.collector)).toBeGreaterThan(sum(open, (d) => d.units.collector));
    const markets = new Set(capped.flatMap((d) => d.auctionSales.filter((x) => x.crop === "bansi").map((x) => x.market)));
    expect(markets.size).toBeGreaterThan(1);
  });

  it("한도가 없으면 판 물량이 모두 같고, 한도가 있으면 농업소득이 줄어든다", () => {
    const total = (ds: DayRecord[]) => sum(ds, (d) => d.units.online + d.units.auction + d.units.local + d.units.retail + d.units.collector + d.units.spoiled);
    expect(total(capped)).toBe(total(open));
    const income = (ds: DayRecord[]) => sum(ds, (d) => Object.values(d.revenue).reduce((a, b) => a + b, 0) - Object.values(d.cost).reduce((a, b) => a + b, 0));
    expect(income(capped)).toBeLessThan(income(open));
  });
});

describe("계절에 따른 상온 노화", () => {
  const strawberry = crops.get("strawberry")!;
  const life = (month: number) => {
    const inv = new Inventory(c.calendar, crops);
    inv.startDay(month, false);
    inv.add("strawberry", 1, 0);
    for (let d = 1; d < 30; d++) { inv.startDay(month); if (inv.discardExpired(d).get("strawberry")) return d; }
    return 99;
  };

  it("기온이 높은 달일수록 상온에서 빨리 상한다", () => {
    expect(roomAgingRate(c.calendar, 8)).toBeGreaterThan(roomAgingRate(c.calendar, 4));
    expect(roomAgingRate(c.calendar, 4)).toBeGreaterThan(roomAgingRate(c.calendar, 1));
    expect(life(1)).toBeGreaterThan(life(4));
  });

  it("기준 온도에서는 보관 일수 그대로, 반올림 없이 실제 일수로 셈", () => {
    const rt = c.calendar.roomTemperature!;
    const cal = { ...c.calendar, roomTemperature: { ...rt, monthlyC: rt.monthlyC.map(() => rt.referenceC) } };
    expect(roomShelfInMonth(cal, strawberry, 4)).toBeCloseTo(strawberry.shelfLifeDays, 9);
    // 4일짜리 복숭아: 오전 수확분은 오후(실제 약 2.1일 뒤)까지 남고, 다음 날 아침(약 4.3일 뒤)에는 상함
    const inv = new Inventory(cal, crops);
    expect(inv.sessions).toBe(2);
    inv.add("peach", 1, 0);
    inv.nextSession();
    expect(inv.discardExpired(0).get("peach")).toBeUndefined();
    inv.startDay(7);
    expect(inv.discardExpired(1).get("peach")).toBe(1);
  });
});

describe("산지유통인 매입가", () => {
  it("되파는 도매시장 순수취가보다 늘 낮고, 값이 떨어지면 더 크게 떨어진다", () => {
    const dg = m.auctions.markets.find((x) => x.id === c.economy.collector.resellMarket)!;
    for (const cr of c.crops) for (const idx of [0.7, 1, 1.3]) {
      const net = auctionNet(m.auctions, dg, cr, idx);
      expect(collectorPrice(m.auctions, c.economy.collector, cr, idx)).toBeLessThanOrEqual(Math.max(0, net));
    }
    const b = crops.get("bansi")!;
    const drop = 1 - collectorPrice(m.auctions, c.economy.collector, b, 0.8) / collectorPrice(m.auctions, c.economy.collector, b, 1);
    expect(drop).toBeGreaterThan(0.2);
  });
});

describe("배송 중 신선도", () => {
  const peach = crops.get("peach")!;
  const fresh = { wear: 0, shelf: peach.shelfLifeDays };
  it("여름에, 먼 곳일수록 더 상해서 도착한다", () => {
    expect(arrivalValue(c.calendar, peach, fresh, 8, 1)).toBeLessThan(arrivalValue(c.calendar, peach, fresh, 6, 1) + 1e-9);
    expect(arrivalValue(c.calendar, peach, fresh, 8, 2)).toBeLessThan(arrivalValue(c.calendar, peach, fresh, 8, 1));
    expect(arrivalValue(c.calendar, peach, fresh, 8, 3)).toBe(0); // 제주 3일: 상온 택배로는 상해서 도착
  });
  it("아이스팩(노화 배수 0.5)이면 덜 상한다", () => {
    expect(arrivalValue(c.calendar, peach, fresh, 8, 2, 0.5)).toBeGreaterThan(arrivalValue(c.calendar, peach, fresh, 8, 2, 1));
  });
  it("저장고에서 나온 상자도 남은 수명 비율만큼 상온 속도로 줄어든다", () => {
    const cold = { wear: 10, shelf: storageDays(eq("cold_storage"), peach) };
    expect(arrivalValue(c.calendar, peach, cold, 8, 1)).toBeLessThan(valueAt(peach, cold.wear, cold.shelf));
  });
  it("택배 배송 노화가 클수록 고객 만족도·평점이 떨어진다", () => {
    const run = (k: number) => {
      const cc = loadContent(DIR); (cc.economy as { parcelTransitAging: number }).parcelTransitAging = k;
      const r = simulate(cc, m, { ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 1 });
      return r.playerRating;
    };
    expect(run(2)).toBeLessThan(run(0));
  });
});

describe("택배 사고", () => {
  const run = (mutate: (cc: ReturnType<typeof loadContent>) => void) => {
    const cc = loadContent(DIR); mutate(cc);
    return simulate(cc, m, { ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 1 }).days;
  };
  const total = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);

  it("사고가 나면 지연·파손이 생기고, 파손은 환불되어 평점이 떨어진다", () => {
    const on = run(() => {}), off = run((cc) => { delete (cc.economy as { parcelAccidents?: unknown }).parcelAccidents; });
    expect(total(on, (d) => d.arrival.delayed)).toBeGreaterThan(0);
    expect(total(on, (d) => d.arrival.damaged)).toBeGreaterThan(0);
    expect(total(off, (d) => d.arrival.delayed + d.arrival.damaged)).toBe(0);
    expect(total(on, (d) => d.cost.refunds)).toBeGreaterThan(total(off, (d) => d.cost.refunds));
  });

  it("명절 물량 폭주 기간에는 사고가 더 잦다", () => {
    const ds = run((cc) => { cc.economy.parcelAccidents!.rate = 0.05; });
    const peak = ds.filter((d) => d.events.some((e) => cc0.economy.parcelAccidents!.peakEvents.includes(e)));
    const rest = ds.filter((d) => !peak.includes(d));
    const rate = (xs: DayRecord[]) => total(xs, (d) => d.arrival.delayed + d.arrival.damaged) / Math.max(1, total(xs, (d) => d.arrival.orders));
    expect(rate(peak)).toBeGreaterThan(rate(rest));
  });
});
const cc0 = loadContent(DIR);
