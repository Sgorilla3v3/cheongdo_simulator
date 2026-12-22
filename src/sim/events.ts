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
  };
  for (const e of events) {
    if (!applies(e, p)) continue;
    fx.active.push(e.id);
    fx.kinds.add(e.kind);
    fx.budget = Math.max(fx.budget, e.budgetMultiplier);
    fx.priceSensitivity = Math.min(fx.priceSensitivity, e.priceSensitivityMultiplier);
    for (const cr of e.crops) fx.cropBoost.add(cr);
    c.categories.forEach((cat, ci) => {
      if (e.categories.length && !e.categories.includes(cat.id)) return;
      if (!e.channel) fx.need[ci]! *= e.needMultiplier;
      else if (e.channel === "online") fx.needOnline[ci]! *= e.needMultiplier;
      else fx.needLocal[ci]! *= e.needMultiplier;
    });
  }
  return fx;
}

export const channelNeed = (fx: EventEffect, ch: Channel, ci: number) =>
  fx.need[ci]! * (ch === "online" ? fx.needOnline[ci]! : fx.needLocal[ci]!);
