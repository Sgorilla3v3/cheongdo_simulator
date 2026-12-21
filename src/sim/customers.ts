import type { Content, Persona } from "../content/schema.ts";
import { Rng, clamp, hashSeed } from "./rng.ts";

/**
 * 고객 한 명. 고정 특성은 (월드 시드, 고객 번호)로 언제든 다시 만들 수 있어 저장하지 않고,
 * 변하는 상태(need, relation, follows, buyers)만 저장 대상입니다.
 */
export interface Customer {
  id: number;
  persona: Persona;
  personaIndex: number;
  // 고정 특성
  priceSensitivity: number;
  weights: Float64Array; // factor 순서
  relationWeight: number;
  budget: number;
  onlinePreference: number;
  needRate: Float64Array; // category 순서
  // 변하는 상태
  need: Float64Array;
  relation: Map<string, number>;
  follows: Set<string>;
  boughtFrom: Set<string>;
}

/** 비율(share)대로 페르소나별 인원을 나눕니다. 합계가 1이 아니어도 정규화합니다. */
export function allocate(personas: Persona[], total: number): number[] {
  const sum = personas.reduce((s, p) => s + p.share, 0);
  const raw = personas.map((p) => (p.share / sum) * total);
  const counts = raw.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k++, left--) counts[order[k % order.length]![1]]!++;
  return counts;
}

export function generateCustomers(c: Content, worldSeed: number, total: number): Customer[] {
  const counts = allocate(c.personas, total);
  const out: Customer[] = [];
  let id = 0;
  c.personas.forEach((p, pi) => {
    for (let k = 0; k < counts[pi]!; k++, id++) {
      const r = new Rng(hashSeed(worldSeed, p.id, k));
      const weights = new Float64Array(c.factors.length);
      c.factors.forEach((f, fi) => {
        const d = p.weights[f.id];
        weights[fi] = d ? Math.max(0, r.normal(d.mean, d.sd)) : 0;
      });
      const needRate = new Float64Array(c.categories.length);
      c.categories.forEach((cat, ci) => {
        // 개인별 소비 속도 ±25%
        needRate[ci] = (p.needRate[cat.id] ?? 0) * clamp(r.normal(1, 0.25), 0.3, 2);
      });
      const need = new Float64Array(c.categories.length);
      for (let ci = 0; ci < need.length; ci++) need[ci] = r.next(); // 시작 시점 분산
      out.push({
        id, persona: p, personaIndex: pi,
        priceSensitivity: Math.max(0.2, r.normal(p.priceSensitivity.mean, p.priceSensitivity.sd)),
        weights,
        relationWeight: Math.max(0, r.normal(p.relationWeight.mean, p.relationWeight.sd)),
        budget: Math.max(5000, r.normal(p.budgetPerOrder.mean, p.budgetPerOrder.sd)),
        onlinePreference: clamp(r.normal(p.onlinePreference.mean, p.onlinePreference.sd), 0, 1),
        needRate, need,
        relation: new Map(), follows: new Set(), boughtFrom: new Set(),
      });
    }
  });
  return out;
}
