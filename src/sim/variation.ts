import type { Content, Marketing, Variation } from "../content/schema.ts";
import type { Rng } from "./rng.ts";

/**
 * 요인 값의 변동: 데이터의 값은 평균(기준)이고, 해마다 범위 안에서 새로 뽑습니다.
 * 경로 예: "c.calendar.events[id=chuseok].priceLift", "m.pricing.giftSet.retail[*].returnRate"
 * - c. = Content, m. = Marketing
 * - [키=값] 은 배열에서 그 항목, [*] 는 모든 항목
 */
export interface Slot { obj: Record<string, unknown>; key: string; label: string }

export function resolvePath(roots: { c: unknown; m: unknown }, path: string): Slot[] {
  const parts = path.match(/[^.[\]]+|\[[^\]]*\]/g) ?? [];
  const head = parts.shift();
  let cur: { v: unknown; label: string }[] = head === "c" ? [{ v: roots.c, label: "c" }] : head === "m" ? [{ v: roots.m, label: "m" }] : [];
  const last = parts.pop();
  for (const p of parts) {
    const next: { v: unknown; label: string }[] = [];
    for (const { v, label } of cur) {
      if (p.startsWith("[")) {
        if (!Array.isArray(v)) continue;
        const sel = p.slice(1, -1);
        if (sel === "*") v.forEach((x, i) => next.push({ v: x, label: `${label}[${(x as { id?: string; buyer?: string }).id ?? (x as { buyer?: string }).buyer ?? i}]` }));
        else {
          const [k, val] = sel.split("=");
          for (const x of v) if (String((x as Record<string, unknown>)[k!]) === val) next.push({ v: x, label: `${label}[${(x as { id?: string }).id ?? val}]` });
        }
      } else if (v && typeof v === "object") {
        const x = (v as Record<string, unknown>)[p];
        if (x !== undefined) next.push({ v: x, label: `${label}.${p}` });
      }
    }
    cur = next;
  }
  if (!last) return [];
  return cur.filter(({ v }) => v && typeof v === "object" && typeof (v as Record<string, unknown>)[last] === "number")
    .map(({ v, label }) => ({ obj: v as Record<string, unknown>, key: last, label: `${label}.${last}` }));
}

/** 범위의 [최소, 최대]: range는 값 그대로, scale은 기준값 × 배수 */
export function bounds(v: Variation, base: number): [number, number] {
  return v.range ? [v.range[0], v.range[1]] : [base * v.scale![0], base * v.scale![1]];
}

/**
 * 해마다 한 번: base(원본 데이터)의 기준값으로 범위를 정하고, target(시뮬레이터가 쓰는 사본)에 뽑은 값을 넣습니다.
 * 같은 시드·해 → 같은 값. 뽑은 값을 기록용으로 돌려줌
 */
export function drawVariation(list: Variation[], base: { c: Content; m: Marketing }, target: { c: Content; m: Marketing }, rng: Rng): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of list) {
    const from = resolvePath(base, v.path), to = resolvePath(target, v.path);
    from.forEach((s, i) => {
      const t = to[i];
      if (!t) return;
      const [lo, hi] = bounds(v, s.obj[s.key] as number);
      const x = lo + (hi - lo) * rng.next();
      const val = v.integer ? Math.round(x) : x;
      t.obj[t.key] = val;
      out[s.label] = val;
    });
  }
  return out;
}
