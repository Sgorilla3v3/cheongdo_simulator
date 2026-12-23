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
