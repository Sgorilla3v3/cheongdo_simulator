import { cpSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadScenario } from "../src/content/load.ts";
import { validateContent } from "../src/content/validate.ts";
import { simulate } from "../src/sim/simulation.ts";

const CONTENT = join(import.meta.dirname, "../content");
const scenario = () => loadScenario(join(CONTENT, "scenarios/default.json"));
const errors = (c: ReturnType<typeof loadContent>) => validateContent(c, scenario()).filter((i) => i.level === "error");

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
  it("작물 15종 이상, 참조 오류 없음", () => {
    const c = loadContent(CONTENT);
    expect(c.crops.length).toBeGreaterThanOrEqual(15);
    expect(c.personas.length).toBe(10);
    expect(errors(c)).toEqual([]);
  });

  it("같은 시드면 같은 결과 (멀티플레이 판정 재현성)", () => {
    const c1 = loadContent(CONTENT);
    const c2 = loadContent(CONTENT);
    const a = simulate(c1, scenario(), { days: 28 });
    const b = simulate(c2, scenario(), { days: 28 });
    expect({ ...a, elapsedMs: 0 }).toEqual({ ...b, elapsedMs: 0 });
  });
});

describe("데이터만 추가해서 확장", () => {
  const dir = withExtras({
    // 새 품목군 + 새 결정 요인
    "categories/processed.json": { id: "processed", name: "가공품" },
    "factors/packaging.json": { id: "packaging", name: "선물 포장", baseline: 0.3 },
    // 기존 품목군의 새 작물 + 새 품목군의 새 작물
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
    // 새 페르소나 (새 요인 가중치 포함)
    "personas/office_gift.json": {
      id: "office_gift", name: "회사 단체 선물 담당자", share: 0.05, tags: ["gift", "b2b"],
      needRate: { processed: 0.1, fruit: 0.05 },
      priceSensitivity: { mean: 0.8, sd: 0.1 },
      weights: { quality: { mean: 0.5, sd: 0.1 }, packaging: { mean: 1.0, sd: 0.1 } },
      relationWeight: { mean: 0.3, sd: 0.1 }, budgetPerOrder: { mean: 80000, sd: 10000 },
      onlinePreference: { mean: 0.9, sd: 0.05 }, cropAffinity: { dried_persimmon: 1.3 },
      followPropensity: 0.2, reviewPropensity: 0.3,
    },
    // 새 판매자 유형
    "sellerTypes/live_commerce.json": {
      id: "live_commerce", name: "라이브커머스 셀러", count: 2, channels: ["online"],
      categories: ["processed", "fruit"], priceMultiplier: { mean: 1.1, sd: 0.05 },
      attributes: { quality: 0.6, rating: 0.7, origin: 0.5, freshness: 0.6, packaging: 0.9 },
      customerShippingFee: 0, stockPerDay: 10, sellsOutOfSeason: false, exposure: 0.6,
    },
  });
  const c = loadContent(dir);
  const s = scenario();
  s.player.plots.dried_persimmon = 3;
  s.player.attributes.packaging = 0.8;
  const r = simulate(c, s);

  it("확장 데이터가 로드되고 참조 오류가 없음", () => {
    expect(c.crops.map((x) => x.id)).toEqual(expect.arrayContaining(["apple", "dried_persimmon"]));
    expect(c.personas.map((x) => x.id)).toContain("office_gift");
    expect(c.sellerTypes.map((x) => x.id)).toContain("live_commerce");
    expect(c.factors.map((x) => x.id)).toContain("packaging");
    expect(validateContent(c, s).filter((i) => i.level === "error")).toEqual([]);
  });

  it("새 작물이 기존 페르소나 수요(품목군)로 팔림", () => {
    expect(r.byCrop.apple!.totalUnits).toBeGreaterThan(0);
  });

  it("새 품목군 작물이 새 페르소나에게 팔리고, 플레이어도 판매", () => {
    expect(r.byCrop.dried_persimmon!.totalUnits).toBeGreaterThan(0);
    expect(r.byCrop.dried_persimmon!.playerUnits).toBeGreaterThan(0);
    expect(r.byPersona.office_gift!.customers).toBeGreaterThan(0);
    expect(r.byPersona.office_gift!.orders).toBeGreaterThan(0);
  });

  it("새 판매자 유형이 시장에서 경쟁", () => {
    const units = r.sellers.filter((x) => x.typeId === "live_commerce").reduce((a, b) => a + b.units, 0);
    expect(units).toBeGreaterThan(0);
  });
});

describe("검증이 잘못된 확장을 막음", () => {
  it("없는 작물·품목군·요인을 참조하면 오류", () => {
    const dir = withExtras({
      "personas/bad.json": {
        id: "bad", name: "잘못된", share: 0.01, needRate: { nope: 0.1 },
        priceSensitivity: { mean: 1, sd: 0 }, weights: { ghost: { mean: 1, sd: 0 } },
        relationWeight: { mean: 0, sd: 0 }, budgetPerOrder: { mean: 1, sd: 0 }, onlinePreference: { mean: 1, sd: 0 },
        cropAffinity: { unknown_crop: 1.2 }, followPropensity: 0, reviewPropensity: 0,
      },
    });
    const msgs = errors(loadContent(dir)).map((i) => i.msg).join("\n");
    expect(msgs).toContain("nope");
    expect(msgs).toContain("ghost");
    expect(msgs).toContain("unknown_crop");
  });

  it("형식이 틀리면 로드 단계에서 어느 항목인지 알려줌", () => {
    const dir = withExtras({ "crops/broken.json": { id: "broken", name: "x", category: "fruit" } });
    expect(() => loadContent(dir)).toThrow(/작물 'broken'/);
  });
});

describe("성능", () => {
  it("고객 10,000명 1년 시뮬레이션", () => {
    const s = scenario();
    s.customers = 10000;
    const r = simulate(loadContent(CONTENT), s);
    expect(r.customers).toBe(10000);
    expect(r.elapsedMs).toBeLessThan(10000);
    console.log(`고객 10,000명 · ${r.days}일: ${r.elapsedMs.toFixed(0)}ms`);
  });
});
