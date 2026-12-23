import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { eventEffect, activeEvents } from "../src/sim/events.ts";
import { simulate } from "../src/sim/simulation.ts";
import { SupportState } from "../src/sim/support.ts";
import { Rng } from "../src/sim/rng.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "default") => loadScenario(join(DIR, `scenarios/${name}.json`));
const persona = (id: string) => c.personas.find((p) => p.id === id)!;

describe("시즌 이벤트", () => {
  it("추석에는 선물 태그 고객에게 선물 필요도가 따로 쌓이고, 선물 구매의 예산이 늘고 가격 민감도가 낮아짐 (자기 소비는 그대로)", () => {
    const fx = eventEffect(c, activeEvents(c, 9, 4), persona("student"));
    const fruit = c.categories.findIndex((x) => x.id === "fruit");
    expect(fx.giftNeed[fruit]).toBeGreaterThan(1);
    expect(fx.giftBudget).toBeGreaterThan(1);
    expect(fx.giftPriceSensitivity).toBeLessThan(1);
    expect(fx.need[fruit]).toBe(1);
    expect(fx.budget).toBe(1);
    expect(fx.priceSensitivity).toBe(1);
  });
  it("선물 태그가 없는 고객에게는 선물 이벤트가 적용되지 않음", () => {
    const fx = eventEffect(c, activeEvents(c, 9, 4), persona("restaurant"));
    expect(fx.active).toEqual([]);
  });
  it("김장철은 모든 고객의 채소 수요를 늘림", () => {
    const fx = eventEffect(c, activeEvents(c, 11, 3), persona("restaurant"));
    const veg = c.categories.findIndex((x) => x.id === "vegetable");
    expect(fx.need[veg]).toBeGreaterThan(1);
  });
  it("지역 축제는 로컬 판매처 수요만 늘림", () => {
    const fx = eventEffect(c, activeEvents(c, 10, 5), persona("senior"));
    const fruit = c.categories.findIndex((x) => x.id === "fruit");
    expect(fx.needLocal[fruit]).toBeGreaterThan(1);
    expect(fx.needOnline[fruit]).toBe(1);
  });
});

describe("지원사업", () => {
  const stage = (id: string) => m.stages.find((x) => x.id === id)!;

  it("나이·영농 경력·등록 여부로 자격을 판정", () => {
    const s = scenario();
    s.player.profile.age = 45;
    const st = new SupportState(c, m, s);
    const prog = m.support.find((x) => x.id === "youth_settlement")!;
    expect(st.ineligible(prog, 1, 1, stage("registered"))).toMatch(/나이/);
    s.player.profile.age = 30;
    s.player.profile.farmerRegisteredMonth = undefined;
    expect(st.ineligible(prog, 1, 1, stage("registered"))).toMatch(/농업경영체/);
  });

  it("비용 지원은 해당 비용 항목 비율만큼만 생산 단가를 낮춤", () => {
    const s = scenario();
    s.player.programs = [{ id: "machine_rental", applyMonth: 1 }];
    const st = new SupportState(c, m, s);
    st.apply(1, 1, stage("registered"), new Rng(1));
    const crop = c.crops[0]!;
    // 기계 비중 0.2 × 40% = 8% 절감
    expect(st.costMultiplier(crop)).toBeCloseTo(1 - c.economy.costShares.machinery! * 0.4, 5);
  });

  it("단위 지원은 연간 한도를 넘지 않음", () => {
    const s = scenario();
    s.player.programs = [{ id: "shipping_support", applyMonth: 1 }];
    const st = new SupportState(c, m, s);
    st.apply(1, 1, stage("online_seller"), { next: () => 0 } as unknown as Rng);
    let total = 0;
    for (let i = 0; i < 5000; i++) total += st.subsidy("shipping", 3500, 1, 1);
    expect(total).toBe(1500000);
  });

  it("거치 기간에는 이자만 냄", () => {
    const s = scenario();
    s.player.programs = [{ id: "youth_startup_loan", applyMonth: 1, amount: 120_000_000 }];
    const st = new SupportState(c, m, s);
    st.apply(1, 1, stage("registered"), { next: () => 0 } as unknown as Rng);
    const p = st.loanPayments(2);
    expect(p.principal).toBe(0);
    expect(p.interest).toBeCloseTo(120_000_000 * 0.015 / 12, 0);
  });

  it("지원사업을 받으면 같은 조건에서 생산 비용이 줄어듦", () => {
    const withS = simulate(c, m, scenario());
    const without = simulate(c, m, scenario("no-support"));
    const prod = (r: ReturnType<typeof simulate>) => r.days.reduce((a, d) => a + d.cost.operating, 0);
    expect(prod(withS)).toBeLessThan(prod(without));
    expect(withS.days.reduce((a, d) => a + d.support.subsidies, 0)).toBeGreaterThan(0);
  });

  it("현금 잔액은 매일 기록되고 대출 실행이 반영됨", () => {
    const r = simulate(c, m, scenario());
    const loanIn = r.days.reduce((a, d) => a + d.support.loanIn, 0);
    expect(r.days.every((d) => Number.isFinite(d.cash))).toBe(true);
    if (loanIn > 0) expect(r.days.find((d) => d.support.loanIn > 0)!.cash).toBeGreaterThan(0);
  });
});
