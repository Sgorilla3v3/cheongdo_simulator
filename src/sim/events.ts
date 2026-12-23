import type { Content, GameEvent, Persona } from "../content/schema.ts";
import type { Channel } from "./sellers.ts";

/** 오늘 한 페르소나에게 적용되는 이벤트 효과 */
export interface EventEffect {
  need: Float64Array; // 품목군별 필요도 배수 [channel 무관]
  needOnline: Float64Array;
  needLocal: Float64Array;
  budget: number;
  priceSensitivity: number;
  cropBoost: Set<string>;
  active: string[];
  /** 이 고객에게 해당하는 오늘 이벤트 종류 (gift · seasonal · festival) */
  kinds: Set<string>;
  /**
   * 선물 목적 구매 (구매 목적 분리, DESIGN 10-27): 선물 이벤트의 수요 배수는 자기 소비 필요도가 아니라
   * 선물 필요도로 쌓임 (평소 필요도 × (배수 − 1)). 예산·가격 민감도 배수도 선물 구매에만
   */
  giftNeed: Float64Array;
  giftBudget: number;
  giftPriceSensitivity: number;
}

export function activeEvents(c: Content, month: number, day: number): GameEvent[] {
  return c.calendar.events.filter((e) => e.month === month && e.days.includes(day));
}

const applies = (e: GameEvent, p: Persona) => e.tags.length === 0 || e.tags.some((t) => p.tags.includes(t));

export function eventEffect(c: Content, events: GameEvent[], p: Persona): EventEffect {
  const n = c.categories.length;
  const fx: EventEffect = {
    need: new Float64Array(n).fill(1), needOnline: new Float64Array(n).fill(1), needLocal: new Float64Array(n).fill(1),
    budget: 1, priceSensitivity: 1, cropBoost: new Set(), active: [], kinds: new Set(),
    giftNeed: new Float64Array(n).fill(1), giftBudget: 1, giftPriceSensitivity: 1,
  };
  for (const e of events) {
    if (!applies(e, p)) continue;
    fx.active.push(e.id);
    fx.kinds.add(e.kind);
    for (const cr of e.crops) fx.cropBoost.add(cr);
    if (e.kind === "gift") {
      fx.giftBudget = Math.max(fx.giftBudget, e.budgetMultiplier);
      fx.giftPriceSensitivity = Math.min(fx.giftPriceSensitivity, e.priceSensitivityMultiplier);
      c.categories.forEach((cat, ci) => { if (!e.categories.length || e.categories.includes(cat.id)) fx.giftNeed[ci]! *= e.needMultiplier; });
      continue;
    }
    fx.budget = Math.max(fx.budget, e.budgetMultiplier);
    fx.priceSensitivity = Math.min(fx.priceSensitivity, e.priceSensitivityMultiplier);
    c.categories.forEach((cat, ci) => {
      if (e.categories.length && !e.categories.includes(cat.id)) return;
      if (!e.channel) fx.need[ci]! *= e.needMultiplier;
      else if (e.channel === "online") fx.needOnline[ci]! *= e.needMultiplier;
      else fx.needLocal[ci]! *= e.needMultiplier;
    });
  }
  return fx;
}

/** 자기 소비 필요도 배수 (선물 이벤트 제외) */
export const channelNeed = (fx: EventEffect, ch: Channel, ci: number) =>
  fx.need[ci]! * (ch === "online" ? fx.needOnline[ci]! : fx.needLocal[ci]!);
/** 선물 필요도가 쌓이는 비율 (평소 필요도 대비, 선물 이벤트가 없으면 0) */
export const giftNeedExtra = (fx: EventEffect, ci: number) => fx.giftNeed[ci]! - 1;
