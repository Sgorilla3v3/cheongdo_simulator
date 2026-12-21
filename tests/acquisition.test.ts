import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing } from "../src/content/load.ts";
import { validateMarketing } from "../src/content/validate.ts";
import { createLatentPool, regionEfficiency, runCampaign, toInt } from "../src/sim/acquisition.ts";
import { Rng } from "../src/sim/rng.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const stage = (id: string) => m.stages.find((s) => s.id === id)!;
const top = m.stages[m.stages.length - 1]!;

describe("고객 획득", () => {
  it("마케팅 데이터 참조 오류 없음", () => {
    expect(validateMarketing(c, m).filter((i) => i.level === "error")).toEqual([]);
  });

  it("잠재 고객 = 인구 × 1/1000 (반올림 오차 이내)", () => {
    const pool = createLatentPool(c, m);
    const total = pool.potential.flat().reduce((a, b) => a + b, 0);
    const pop = m.regions.regions.reduce((a, r) => a + r.population, 0) * m.regions.scale;
    expect(Math.abs(total - pop)).toBeLessThan(m.regions.regions.length * c.personas.length);
  });

  it("모든 페르소나가 어떤 채널로든 새 고객을 얻을 수 있음", () => {
    const gained = new Map<string, number>();
    for (let t = 0; t < 20; t++) {
      for (const ch of m.ads.channels) {
        const r = runCampaign(c, m, createLatentPool(c, m), ch.id, 1_000_000, top, new Rng(t * 31 + 7));
        for (const cell of r.cells) gained.set(cell.persona, (gained.get(cell.persona) ?? 0) + cell.customers);
      }
    }
    for (const p of c.personas) expect(gained.get(p.id) ?? 0, p.name).toBeGreaterThan(0);
  });

  it("결과는 정수이고 인지 ≥ 관심 ≥ 구매", () => {
    const r = runCampaign(c, m, createLatentPool(c, m), "naver_shopping_ads", 500_000, top, new Rng(3));
    for (const cell of r.cells) {
      expect(Number.isInteger(cell.reached) && Number.isInteger(cell.interested) && Number.isInteger(cell.customers)).toBe(true);
      expect(cell.reached).toBeGreaterThanOrEqual(cell.interested);
      expect(cell.interested).toBeGreaterThanOrEqual(cell.customers);
    }
  });

  it("사업 단계가 낮으면 채널을 쓸 수 없음", () => {
    const r = runCampaign(c, m, createLatentPool(c, m), "naver_shopping_ads", 1_000_000, stage("registered"), new Rng(1));
    expect(r.allowed).toBe(false);
  });

  it("관심 이상이 된 고객은 잠재 고객 풀에서 빠짐", () => {
    const pool = createLatentPool(c, m);
    const before = pool.latent.flat().reduce((a, b) => a + b, 0);
    const r = runCampaign(c, m, pool, "instagram_ads", 1_000_000, top, new Rng(5));
    expect(pool.latent.flat().reduce((a, b) => a + b, 0)).toBe(before - r.interested);
  });

  it("멀수록 효율이 낮음 (대구 > 서울 > 제주)", () => {
    const ch = m.ads.channels.find((x) => x.id === "instagram_ads")!;
    const eff = (id: string) => regionEfficiency(m, ch, m.regions.regions.find((r) => r.id === id)!);
    expect(eff("daegu")).toBeGreaterThan(eff("seoul"));
    expect(eff("seoul")).toBeGreaterThan(eff("jeju"));
  });

  it("확률적 반올림은 평균을 유지하고, 버림은 작은 값을 0으로 만듦", () => {
    const rng = new Rng(9);
    let s = 0, f = 0;
    for (let i = 0; i < 20000; i++) { s += toInt(0.4, rng, 0.3, "stochastic"); f += toInt(0.4, rng, 0, "floor"); }
    expect(s / 20000).toBeGreaterThan(0.37);
    expect(s / 20000).toBeLessThan(0.43);
    expect(f).toBe(0);
  });
});
