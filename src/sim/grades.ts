import type { Grades } from "../content/schema.ts";
import type { Rng } from "./rng.ts";

type GradeTable = Grades["crops"][string];

/** 등급 순위 점수: 가장 큰 등급이 +, 가장 작은 등급이 − (가운데 0) */
const rankOf = (i: number, n: number) => (n - 1) / 2 - i;

/** 크기 점수 s일 때 등급별 비중: share × exp(s × 순위)를 합 1로 맞춤 */
export function gradeShares(g: GradeTable, score: number): number[] {
  const n = g.grades.length;
  const w = g.grades.map((x, i) => x.share * Math.exp(score * rankOf(i, n)));
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / t);
}

/** 등급 구성의 값 배수 (같은 날 평균 경락가 대비) */
export function mixFactor(g: GradeTable, score: number): number {
  return gradeShares(g, score).reduce((a, s, i) => a + s * g.grades[i]!.priceFactor, 0);
}

// 크기 점수 분포에 대한 값 배수 기대값 (가우스-에르미트 9점). 하루 배수를 이 값으로 나눠 평균이 1이 되게 함
const GH = [
  [0, 0.7202352156], [0.7235510187, 0.4326515590], [-0.7235510187, 0.4326515590],
  [1.4685532892, 0.0884745273], [-1.4685532892, 0.0884745273], [2.2665805845, 0.0049436243],
  [-2.2665805845, 0.0049436243], [3.1909932018, 0.0000396070], [-3.1909932018, 0.0000396070],
] as const;
const meanCache = new WeakMap<GradeTable, Map<number, number>>();
export function expectedMix(g: GradeTable, sd: number): number {
  let byS = meanCache.get(g);
  if (!byS) meanCache.set(g, (byS = new Map()));
  let v = byS.get(sd);
  if (v === undefined) {
    v = GH.reduce((a, [x, w]) => a + w * mixFactor(g, Math.SQRT2 * sd * x), 0) / Math.sqrt(Math.PI);
    byS.set(sd, v);
  }
  return v;
}

/**
 * 오늘 수확 묶음의 등급 값 배수. 등급표가 없는 작물은 1.
 * offset: 관리 수준 등으로 크기 점수를 옮기는 값 (Q2, 지금은 0)
 */
export function dailyGradeFactor(grades: Grades, cropId: string, rng: Rng, offset = 0): number {
  const g = grades.crops[cropId];
  if (!g) return 1;
  const sd = grades.dailyScoreSd;
  return mixFactor(g, offset + rng.normal(0, sd)) / expectedMix(g, sd);
}
