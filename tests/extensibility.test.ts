import { cpSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { simulate } from "../src/sim/simulation.ts";

const CONTENT = join(import.meta.dirname, "../content");
const scenario = (name = "default") => loadScenario(join(CONTENT, `scenarios/${name}.json`));
const errorsOf = (dir: string) => {
  const c = loadContent(dir), m = loadMarketing(dir);
  return [...validateContent(c, scenario(), m), ...validateMarketing(c, m)].filter((i) => i.level === "error");
};

/** 원본 content를 임시 폴더로 복사하고 확장 파일을 추가합니다 (코드는 건드리지 않음). */
function withExtras(extras: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "content-"));
  cpSync(CONTENT, dir, { recursive: true });
  for (const [rel, data] of Object.entries(extras)) {
    const p = join(dir, rel);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, JSON.stringify(data));
  }
  return dir;
}

describe("기본 콘텐츠", () => {
  it("작물 15종 이상, 페르소나 10개 이상, 참조 오류 없음", () => {
    const c = loadContent(CONTENT);
    expect(c.crops.length).toBeGreaterThanOrEqual(15);
    expect(c.personas.length).toBeGreaterThanOrEqual(10);
    expect(errorsOf(CONTENT)).toEqual([]);
  });

  it("같은 시드면 같은 결과 (멀티플레이 판정 재현성)", () => {
    const run = () => {
      const r = simulate(loadContent(CONTENT), loadMarketing(CONTENT), scenario(), { days: 35 });
      return { days: r.days, npc: r.npc, n: r.customers.length };
    };
    expect(run()).toEqual(run());
  });

  it("하루마다 정산 기록이 남음", () => {
    const r = simulate(loadContent(CONTENT), loadMarketing(CONTENT), scenario(), { days: 21 });
    expect(r.days.length).toBe(21);
    expect(r.days[20]!.dayOfMonth).toBe(7);
  });
});

describe("판매처", () => {
  const r = simulate(loadContent(CONTENT), loadMarketing(CONTENT), scenario("orchard"));
  const total = (k: "online" | "auction" | "local") => r.days.reduce((a, d) => a + d.units[k], 0);
  it("온라인 · 공판장 · 로컬푸드 직매장 모두 판매", () => {
    expect(total("online")).toBeGreaterThan(0);
    expect(total("auction")).toBeGreaterThan(0);
    expect(total("local")).toBeGreaterThan(0);
  });
  it("공판장은 운영 월과 취급 작물만 받음", () => {
    const m = loadMarketing(CONTENT);
    for (const d of r.days) for (const a of d.auctionSales) {
      const mk = m.auctions.markets.find((x) => x.id === a.market)!;
      expect(mk.active).toBe(true);
      expect(mk.openMonths).toContain(d.month);
      expect(mk.crops).toContain(a.crop);
    }
  });
  it("통신판매업 신고 전에는 온라인 판매 없음", () => {
    expect(r.days.filter((d) => d.stage === "registered").every((d) => d.units.online === 0)).toBe(true);
  });
});

describe("데이터만 추가해서 확장", () => {
  const dir = withExtras({
    "categories/processed.json": { id: "processed", name: "가공품" },
    "factors/packaging.json": { id: "packaging", name: "선물 포장", baseline: 0.3 },
    "crops/apple.json": {
      id: "apple", name: "사과", category: "fruit", cheongdo: false, kind: "perennial",
      plantMonths: [3], harvestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], growDays: 0, yearsToFirstHarvest: 3, regrowDays: 0,
      unit: "5kg 박스", yieldPerPlot: 6, basePrice: 30000, productionCost: 14000, shelfLifeDays: 60,
    },
    "crops/dried_persimmon.json": {
      id: "dried_persimmon", name: "감말랭이", category: "processed", cheongdo: true, kind: "annual",
      plantMonths: [11], harvestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], growDays: 30, yearsToFirstHarvest: 0, regrowDays: 0,
      unit: "500g 팩", yieldPerPlot: 10, basePrice: 15000, productionCost: 6000, shelfLifeDays: 180,
    },
    "personas/office_gift.json": {
      id: "office_gift", name: "회사 단체 선물 담당자", share: 0.05, tags: ["gift", "b2b"],
      needRate: { processed: 0.1, fruit: 0.05 },
      priceSensitivity: { mean: 0.8, sd: 0.1 },
      weights: { quality: { mean: 0.5, sd: 0.1 }, packaging: { mean: 1.0, sd: 0.1 } },
      relationWeight: { mean: 0.3, sd: 0.1 }, budgetPerOrder: { mean: 80000, sd: 10000 },
      onlinePreference: { mean: 0.9, sd: 0.05 }, cropAffinity: { dried_persimmon: 1.3 },
      followPropensity: 0.2, reviewPropensity: 0.3,
      channelAffinity: { naver_shopping_ads: 1.0, b2b_sales: 1.0, instagram_ads: 0.5 },
    },
    "sellerTypes/live_commerce.json": {
      id: "live_commerce", name: "라이브커머스 셀러", count: 2, channels: ["online"],
      categories: ["processed", "fruit"], priceMultiplier: { mean: 1.1, sd: 0.05 },
      attributes: { quality: 0.6, rating: 0.7, origin: 0.5, freshness: 0.6, packaging: 0.9 },
      customerShippingFee: 0, stockPerDay: 10, sellsOutOfSeason: false, exposure: 0.6,
    },
  });
  const c = loadContent(dir);
  const m = loadMarketing(dir);
  const s = scenario();
  s.player.plots.dried_persimmon = 6;
  s.player.attributes.packaging = 0.8;
  s.player.campaigns.push({ channel: "b2b_sales", budget: 150000, everyDays: 7, fromMonth: 2 });
  const r = simulate(c, m, s);

  it("확장 데이터가 로드되고 참조 오류가 없음", () => {
    expect(c.crops.map((x) => x.id)).toEqual(expect.arrayContaining(["apple", "dried_persimmon"]));
    expect(c.personas.map((x) => x.id)).toContain("office_gift");
    expect(c.sellerTypes.map((x) => x.id)).toContain("live_commerce");
    expect([...validateContent(c, s, m), ...validateMarketing(c, m)].filter((i) => i.level === "error")).toEqual([]);
  });
  it("새 작물이 기존 페르소나 수요로 팔림", () => {
    expect(r.cropUnits.apple!.total).toBeGreaterThan(0);
  });
  it("새 품목군 작물을 플레이어가 판매", () => {
    expect(r.cropUnits.dried_persimmon!.player).toBeGreaterThan(0);
  });
  it("새 페르소나도 고객으로 획득됨", () => {
    const pi = c.personas.findIndex((p) => p.id === "office_gift");
    expect(r.customers.some((x) => x.personaIndex === pi)).toBe(true);
  });
  it("새 판매자 유형이 시장에서 경쟁", () => {
    expect(r.npc.filter((x) => x.typeId === "live_commerce").reduce((a, b) => a + b.units, 0)).toBeGreaterThan(0);
  });
  it("새 공판장·광고 채널·지원사업·농가 성향도 확장 폴더로 추가 가능", () => {
    const base = loadMarketing(CONTENT);
    const d2 = withExtras({
      "auctions/new_market.json": { ...base.auctions.markets[0]!, id: "new_market", name: "새 공판장", crops: ["apple"] },
      "adChannels/youtube.json": { ...base.ads.channels.find((x) => x.id === "instagram_ads")!, id: "youtube_ads", name: "유튜브 광고" },
      "supportPrograms/cheongdo_brand.json": { ...base.support.find((x) => x.id === "packaging_support")!, id: "cheongdo_brand", name: "청도 공동 브랜드 포장재" },
      "farmerPersonas/smart_farm.json": {
        id: "smart_farm", name: "스마트팜", share: 0.01, channels: { contract: 0.5, online: 0.5 },
        cropFocus: { strawberry: 5 }, plotScale: { default: { mean: 2, sd: 0.3 } },
        online: { priceMultiplier: { mean: 1.1, sd: 0.05 }, repriceEveryDays: 7, marketFollow: 0.7,
          attributes: { quality: 0.85, rating: 0.8, freshness: 0.9 }, exposure: 0.2, customerShippingFee: 3000 },
      },
      "crops/apple.json": { ...loadContent(CONTENT).crops.find((x) => x.id === "peach")!, id: "apple", name: "사과", cheongdo: false },
    });
    const c2 = loadContent(d2), m2 = loadMarketing(d2);
    expect(m2.auctions.markets.map((x) => x.id)).toContain("new_market");
    expect(m2.ads.channels.map((x) => x.id)).toContain("youtube_ads");
    expect(m2.support.map((x) => x.id)).toContain("cheongdo_brand");
    expect(c2.farmerPersonas.map((x) => x.id)).toContain("smart_farm");
    expect(validateMarketing(c2, m2).filter((i) => i.level === "error")).toEqual([]);
  });

  it("같은 id를 확장 폴더에 또 넣으면 오류", () => {
    const base = loadMarketing(CONTENT);
    const d3 = withExtras({ "auctions/dup.json": base.auctions.markets[0]!, "adChannels/dup.json": base.ads.channels[0]! });
    const msgs = validateMarketing(loadContent(d3), loadMarketing(d3)).filter((i) => i.level === "error").map((i) => i.msg).join("\n");
    expect(msgs).toMatch(/공판장 id 중복/);
    expect(msgs).toMatch(/광고 채널 id 중복/);
  });
});

describe("검증이 잘못된 확장을 막음", () => {
  it("없는 작물·품목군·요인·채널을 참조하면 오류", () => {
    const dir = withExtras({
      "personas/bad.json": {
        id: "bad", name: "잘못된", share: 0.01, needRate: { nope: 0.1 },
        priceSensitivity: { mean: 1, sd: 0 }, weights: { ghost: { mean: 1, sd: 0 } },
        relationWeight: { mean: 0, sd: 0 }, budgetPerOrder: { mean: 1, sd: 0 }, onlinePreference: { mean: 1, sd: 0 },
        cropAffinity: { unknown_crop: 1.2 }, followPropensity: 0, reviewPropensity: 0,
        channelAffinity: { tv_ads: 1 },
      },
    });
    const msgs = errorsOf(dir).map((i) => i.msg).join("\n");
    for (const k of ["nope", "ghost", "unknown_crop", "tv_ads"]) expect(msgs).toContain(k);
  });
  it("획득 경로가 없는 페르소나는 오류", () => {
    const dir = withExtras({
      "personas/lonely.json": {
        id: "lonely", name: "획득 불가", share: 0.01, needRate: { fruit: 0.1 },
        priceSensitivity: { mean: 1, sd: 0 }, weights: {}, relationWeight: { mean: 0, sd: 0 },
        budgetPerOrder: { mean: 30000, sd: 0 }, onlinePreference: { mean: 1, sd: 0 },
        followPropensity: 0, reviewPropensity: 0, channelAffinity: {},
      },
    });
    expect(errorsOf(dir).map((i) => i.msg).join("\n")).toContain("새 고객을 얻을 경로가 없음");
  });
  it("형식이 틀리면 로드 단계에서 어느 항목인지 알려줌", () => {
    const dir = withExtras({ "crops/broken.json": { id: "broken", name: "x", category: "fruit" } });
    expect(() => loadContent(dir)).toThrow(/작물 'broken'/);
  });
});

describe("성능", () => {
  it("과수원 시나리오 1년", () => {
    const r = simulate(loadContent(CONTENT), loadMarketing(CONTENT), scenario("orchard"));
    expect(r.elapsedMs).toBeLessThan(5000);
    console.log(`1년 ${r.days.length}일 · 개인 고객 ${r.customers.length}명 · 잠재 고객 5.1만 명 집계: ${r.elapsedMs.toFixed(0)}ms`);
  });
});
