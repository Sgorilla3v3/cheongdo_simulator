import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { surplus, NEUTRAL, type Listing } from "../src/sim/market.ts";
import { representative } from "../src/sim/customers.ts";
import { simulate, type DayRecord } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "default") => loadScenario(join(DIR, `scenarios/${name}.json`));
const sum = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);

function run(intel: string, brand: string, mutate?: (s: ReturnType<typeof scenario>) => void) {
  const s = scenario();
  s.player.pricing = { mode: "followMarket", intel, brand };
  mutate?.(s);
  return simulate(c, m, s).days;
}

/** 경쟁 상품 중앙값과 내 게시 가격의 평균 오차 (가격을 다시 정한 작물 기준) */
const priceError = (days: DayRecord[], brandIndex = 1) => {
  let e = 0, n = 0;
  for (const d of days) for (const p of Object.values(d.pricing.prices)) { e += Math.abs(p.price / brandIndex / p.market - 1); n++; }
  return e / n;
};

describe("가격 정보 수준", () => {
  it("정보 수준이 높을수록 시세 추정 오차가 작다 (감 > 직접 조사 > 자동 수집)", () => {
    const gut = priceError(run("gut", "market"));
    const manual = priceError(run("manual", "market"));
    const scraper = priceError(run("scraper", "market"));
    expect(gut).toBeGreaterThan(manual);
    expect(manual).toBeGreaterThan(scraper);
  });

  it("가격을 다시 정하는 주기는 정보 수준을 따른다", () => {
    const changes = (days: DayRecord[]) => {
      let n = 0;
      let prev: number | undefined;
      for (const d of days) {
        const p = d.pricing.prices["peach"]?.price;
        if (p !== undefined && prev !== undefined && p !== prev) n++;
        if (p !== undefined) prev = p;
      }
      return n;
    };
    expect(changes(run("gut", "market"))).toBeLessThan(changes(run("auction_watch", "market")));
  });

  it("직접 조사는 가족 노동 시간을, 자동 수집은 월 구독료를 쓴다", () => {
    const manual = run("manual", "market");
    const scraper = run("scraper", "market");
    expect(sum(manual, (d) => d.labor.research)).toBeGreaterThan(0);
    expect(sum(manual, (d) => d.cost.subscriptions)).toBe(0);
    expect(sum(scraper, (d) => d.labor.research)).toBe(0);
    const onlineDays = scraper.filter((d) => d.cost.subscriptions > 0).length;
    expect(onlineDays).toBeGreaterThan(0);
    const lv = m.pricing.intelLevels.find((x) => x.id === "scraper")!;
    expect(sum(scraper, (d) => d.cost.subscriptions)).toBeCloseTo((onlineDays * lv.monthlyCost) / c.calendar.daysPerMonth, 0);
  });

  it("사업 단계가 안 되면 그 아래 쓸 수 있는 정보 수준으로 내려간다", () => {
    const days = run("data_api", "market");
    const used = new Set(days.map((d) => d.pricing.intel));
    expect(used.has("data_api")).toBe(true);
    expect(days[0]!.pricing.intel).not.toBe("data_api"); // 첫날은 개인 단계
  });

  it("가격 고정 모드는 정보 수준을 쓰지 않고 조사 시간·구독료도 없다", () => {
    const s = scenario();
    s.player.pricing = { mode: "fixed", intel: "scraper", brand: "market" };
    const days = simulate(c, m, s).days;
    expect(sum(days, (d) => d.labor.research + d.cost.subscriptions)).toBe(0);
  });
});

describe("브랜드 전략", () => {
  it("게시 가격 = 추정 시세 × 브랜드 배수", () => {
    const days = run("auction_watch", "premium");
    const idx = m.pricing.brandStrategies.find((x) => x.id === "premium")!.priceIndex;
    for (const d of days) for (const p of Object.values(d.pricing.prices)) {
      expect(Math.abs(p.price - p.estimate * idx)).toBeLessThanOrEqual(idx); // 추정 시세는 원 단위로 반올림해 기록
    }
  });

  it("비싼 브랜드는 단위당 매출이 높고 판매 단위는 적다", () => {
    const market = run("auction_watch", "market");
    const gift = run("auction_watch", "gift");
    const unit = (ds: DayRecord[]) => sum(ds, (d) => d.revenue.online) / sum(ds, (d) => d.units.online);
    expect(unit(gift)).toBeGreaterThan(unit(market));
    expect(sum(gift, (d) => d.units.online)).toBeLessThan(sum(market, (d) => d.units.online));
  });

  it("브랜드 포장비가 온라인 주문마다 붙는다", () => {
    const market = run("auction_watch", "market");
    const gift = run("auction_watch", "gift");
    const extra = m.pricing.brandStrategies.find((x) => x.id === "gift")!.packagingExtraPerUnit;
    const perUnit = (ds: DayRecord[]) => sum(ds, (d) => d.cost.packaging) / sum(ds, (d) => d.units.online);
    expect(perUnit(gift) - perUnit(market)).toBeCloseTo(extra, 6);
  });

  it("브랜드 신뢰는 만족한 주문으로 오르고 실망한 주문으로 깎인다", () => {
    const good = run("auction_watch", "premium", (s) => { s.player.attributes.quality = 0.9; });
    const bad = run("auction_watch", "premium", (s) => { s.player.attributes.quality = 0.2; });
    const init = m.pricing.brandEquity.initial;
    expect(good.at(-1)!.pricing.brandEquity).toBeGreaterThan(init);
    expect(bad.at(-1)!.pricing.brandEquity).toBeLessThan(good.at(-1)!.pricing.brandEquity);
    expect(good.every((d) => d.pricing.brandEquity <= m.pricing.brandEquity.max)).toBe(true);
  });

  it("품질이 브랜드 기준보다 낮으면 검증 경고", () => {
    const s = scenario();
    s.player.pricing.brand = "premium";
    s.player.attributes.quality = 0.5;
    expect(validateContent(c, s, m).some((x) => x.level === "warn" && x.msg.includes("프리미엄"))).toBe(true);
  });
});

describe("고객 기준가 기억", () => {
  const crop = c.crops.find((x) => x.id === "peach")!;
  const buyer = representative(c, 0);
  const seller = { customerShippingFee: 0 } as Listing["seller"];
  const listing = (price: number): Listing => ({
    seller, crop, channel: "online", categoryIndex: 0, price, ref: 10000, stock: 1,
    attributes: Float64Array.from(c.factors.map((f) => f.baseline)),
  });
  const ctx = (remembered: number) => ({
    ...NEUTRAL, rememberedPrice: remembered, memoryWeight: m.pricing.referenceMemory.weight, lossAversion: m.pricing.referenceMemory.lossAversion,
  });

  it("예산 안의 가격으로 시험", () => {
    expect(surplus(c, buyer, listing(11000), NEUTRAL, -1)).toBeGreaterThan(-Infinity);
  });

  it("지난번에 싸게 산 고객은 같은 가격에도 덜 끌린다", () => {
    const l = listing(10000);
    expect(surplus(c, buyer, l, ctx(7000), -1)).toBeLessThan(surplus(c, buyer, l, NEUTRAL, -1));
  });

  it("값을 올리면 기억이 없는 고객보다 더 크게 손해 본다 (손실 회피)", () => {
    const up = listing(11000);
    const dropNew = surplus(c, buyer, listing(10000), NEUTRAL, -1) - surplus(c, buyer, up, NEUTRAL, -1);
    const dropMem = surplus(c, buyer, listing(10000), ctx(10000), -1) - surplus(c, buyer, up, ctx(10000), -1);
    expect(dropMem).toBeGreaterThan(dropNew);
  });
});

describe("가격 데이터 확장", () => {
  it("content/intelLevels, content/brandStrategies 폴더로 추가", () => {
    const dir = mkdtempSync(join(tmpdir(), "content-"));
    cpSync(DIR, dir, { recursive: true });
    const put = (rel: string, data: unknown) => {
      mkdirSync(join(dir, rel, ".."), { recursive: true });
      writeFileSync(join(dir, rel), JSON.stringify(data));
    };
    put("intelLevels/coop.json", { intelLevels: [{
      id: "coop_board", name: "작목반 단톡방 시세", level: 1, source: "wholesale", noiseSd: 0.06,
      reviewEveryDays: 7, hoursPerReviewPerCrop: 0.2, monthlyCost: 0, minStage: "individual",
    }] });
    put("brandStrategies/eco.json", { brandStrategies: [{
      id: "eco", name: "친환경 인증", priceIndex: 1.25, attributeBonus: { quality: 0.05 },
      packagingExtraPerUnit: 500, monthlyCost: 30000, minQuality: 0.6,
    }] });
    const m2 = loadMarketing(dir);
    expect(m2.pricing.intelLevels.map((x) => x.id)).toContain("coop_board");
    expect(m2.pricing.intelLevels.map((x) => x.level)).toEqual([...m2.pricing.intelLevels.map((x) => x.level)].sort((a, b) => a - b));
    expect(validateMarketing(c, m2).filter((x) => x.level === "error")).toEqual([]);
    const s = scenario();
    s.player.pricing = { mode: "followMarket", intel: "coop_board", brand: "eco" };
    const days = simulate(c, m2, s).days;
    expect(days.some((d) => d.pricing.brand === "eco" && d.pricing.intel === "coop_board")).toBe(true);
  });
});
