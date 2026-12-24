import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "..", "content");
const c = { ...loadContent(DIR), variation: [] };
const m = loadMarketing(DIR);
const scenario = () => ({ ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 1, seed: 7 });

describe("경쟁업체 재고와 품절 (DESIGN 10-29)", () => {
  const r = simulate(c, m, scenario());

  it("유통업체도 재고가 있어 품절되는 날이 있고, 수요는 '안 삼'과 '품절로 못 삼'으로 나뉨", () => {
    const marts = r.npc.filter((x) => x.typeId === "big_mart");
    expect(marts.reduce((a, x) => a + x.soldOutDays, 0)).toBeGreaterThan(0);
    expect(r.npcShort).toBeGreaterThan(0);
    expect(r.npcNoBuy).toBeGreaterThan(0);
  });

  it("유통업체 재고를 무제한으로 두면 유통업체가 더 많이 팔고 내 온라인 판매는 줄어듦", () => {
    const cc = structuredClone(c);
    for (const t of cc.sellerTypes) delete t.supplyShare;
    const r0 = simulate(cc, m, scenario());
    const mart = (x: typeof r) => x.npc.filter((n) => !n.typeId.startsWith("farm:")).reduce((a, n) => a + n.units, 0);
    const mine = (x: typeof r) => x.days.reduce((a, d) => a + d.units.online, 0);
    expect(mart(r0)).toBeGreaterThan(mart(r));
    expect(mine(r0)).toBeLessThan(mine(r));
  }, 120_000);
});

describe("온라인 판매 농가 비율 (DESIGN 10-30)", () => {
  it("시작 때 전체 농가의 15~20%, 해마다 늘어 최대 +5%p. 성향별 농가 수는 시드와 관계없이 같음", async () => {
    const { generateFarms, onlineActive } = await import("../src/sim/farms.ts");
    const counts: string[] = [];
    for (const seed of [42, 7, 99, 1]) {
      const fs = generateFarms(c, m, seed);
      const rate = (y: number) => fs.filter((f) => onlineActive(f, y)).length / fs.length;
      expect(rate(1)).toBeGreaterThanOrEqual(0.149);
      expect(rate(1)).toBeLessThanOrEqual(0.201);
      expect(rate(3)).toBeGreaterThan(rate(1));
      expect(rate(10) - rate(1)).toBeLessThanOrEqual(0.051);
      counts.push(c.farmerPersonas.map((_, i) => fs.filter((f) => f.personaIndex === i).length).join(","));
    }
    expect(new Set(counts).size).toBe(1);
  });
});

describe("같이 지을 수 있는 작목 (DESIGN 10-31)", () => {
  it("과수만인 기본 시나리오는 경고가 없고, 8종 비교 시나리오는 드문 땅 조합·시설·땅 종류 수를 경고함", async () => {
    const { validateContent } = await import("../src/content/validate.ts");
    const msgs = (name: string) => validateContent(c, loadScenario(join(DIR, "scenarios", `${name}.json`)), m).filter((x) => x.msg.startsWith("시나리오:")).map((x) => x.msg);
    expect(msgs("orchard")).toEqual([]);
    const mixed = msgs("orchard-mixed").join("\n");
    expect(mixed).toContain("드문 조합");
    expect(mixed).toContain("재배사");
    expect(mixed).toContain("땅 종류가 4가지");
  });
});

describe("고르는 방식: 확률 선택 (DESIGN 10-32)", () => {
  it("무게: 예산 초과·노출 0이면 0, 값 대비 이득이 크면 무게가 큼, 온도가 낮을수록 차이가 커짐", async () => {
    const { choiceWeight } = await import("../src/sim/market.ts");
    expect(choiceWeight(-Infinity, 1000, 0.08, 1)).toBe(0);
    expect(choiceWeight(500, 1000, 0.08, 0)).toBe(0);
    expect(choiceWeight(600, 1000, 0.08, 1)).toBeGreaterThan(choiceWeight(500, 1000, 0.08, 1));
    const ratio = (T: number) => choiceWeight(600, 1000, T, 1) / choiceWeight(500, 1000, T, 1);
    expect(ratio(0.05)).toBeGreaterThan(ratio(0.12));
    // 이득이 0인 상품 무게 = 사지 않음 무게 1과 같음 (사지 않음 = 이득 0 선택지)
    expect(choiceWeight(0, 1000, 0.08, 1)).toBeCloseTo(1, 9);
  });

  it("과일 품질을 올리면 나를 아는 고객의 구매 중 내 몫이 오름", () => {
    const share = (q: number) => {
      const s = { ...loadScenario(join(DIR, "scenarios", "default.json")), seed: 7 };
      s.player.attributes.quality = q;
      const k = simulate(c, m, s).known;
      return k.player / k.buys;
    };
    expect(share(0.95)).toBeGreaterThan(share(0.5) * 1.5);
  }, 120_000);

  it("argmax(예전 방식)도 돌아가고, 두 방식 모두 고르러 온 횟수가 기록됨", () => {
    const cc = structuredClone(c);
    cc.economy.choice.mode = "argmax";
    const s = { ...loadScenario(join(DIR, "scenarios", "default.json")), seed: 7 };
    for (const x of [simulate(c, m, s).known, simulate(cc, m, s).known]) {
      expect(x.buys).toBeGreaterThan(0);
      expect(x.noBuy).toBeGreaterThan(0);
      expect(x.player).toBeLessThanOrEqual(x.buys);
    }
  }, 120_000);
});
