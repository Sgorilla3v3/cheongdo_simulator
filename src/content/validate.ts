import type { Content, Scenario } from "./schema.ts";

export interface Issue { level: "error" | "warn"; msg: string }

/** 데이터끼리의 참조(작물→품목군, 페르소나→요인 등)를 검사합니다. 형식 검사는 load 단계에서 끝납니다. */
export function validateContent(c: Content, scenario?: Scenario): Issue[] {
  const issues: Issue[] = [];
  const err = (msg: string) => issues.push({ level: "error", msg });
  const warn = (msg: string) => issues.push({ level: "warn", msg });

  const dupes = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) err(`${kind} id 중복: ${id}`);
      seen.add(id);
    }
    return seen;
  };
  const cats = dupes("품목군", c.categories.map((x) => x.id));
  const factors = dupes("결정 요인", c.factors.map((x) => x.id));
  const crops = dupes("작물", c.crops.map((x) => x.id));
  dupes("페르소나", c.personas.map((x) => x.id));
  dupes("판매자 유형", c.sellerTypes.map((x) => x.id));

  for (const crop of c.crops) {
    if (!cats.has(crop.category)) err(`작물 ${crop.id}: 없는 품목군 '${crop.category}'`);
    if (crop.kind === "annual" && crop.growDays === 0) err(`작물 ${crop.id}: 한해살이인데 growDays가 0`);
    if (crop.kind === "perennial" && crop.yearsToFirstHarvest === 0) warn(`작물 ${crop.id}: 여러해살이인데 첫 수확 햇수가 0`);
    if (crop.productionCost >= crop.basePrice) warn(`작물 ${crop.id}: 생산 단가가 기준가 이상`);
    if (crop.kind === "annual") {
      // 심을 수 있는 달 중 하나에서 growDays 뒤가 수확기 안에 들어오는지
      const months = Math.max(1, Math.round(crop.growDays / c.calendar.realDaysPerMonth));
      const ok = crop.plantMonths.some((m) => crop.harvestMonths.includes(((m - 1 + months) % 12) + 1));
      if (!ok) warn(`작물 ${crop.id}: 심는 달 + 재배 기간(${months}개월)이 수확기와 맞지 않음`);
    }
    if (!crop.verified) warn(`작물 ${crop.id}: 재배력 미검증(verified=false)`);
  }

  const shareSum = c.personas.reduce((s, p) => s + p.share, 0);
  if (Math.abs(shareSum - 1) > 0.01) warn(`페르소나 비율 합계 ${shareSum.toFixed(2)} (1이 아니면 자동 정규화)`);
  for (const p of c.personas) {
    for (const cat of Object.keys(p.needRate)) if (!cats.has(cat)) err(`페르소나 ${p.id}: 없는 품목군 '${cat}'`);
    for (const f of Object.keys(p.weights)) if (!factors.has(f)) err(`페르소나 ${p.id}: 없는 결정 요인 '${f}'`);
    for (const f of factors) if (!(f in p.weights)) warn(`페르소나 ${p.id}: 요인 '${f}' 가중치 없음 (0으로 처리)`);
    for (const cr of Object.keys(p.cropAffinity)) if (!crops.has(cr)) err(`페르소나 ${p.id}: 없는 작물 '${cr}'`);
  }

  for (const s of c.sellerTypes) {
    for (const cat of s.categories) if (!cats.has(cat)) err(`판매자 ${s.id}: 없는 품목군 '${cat}'`);
    for (const cr of s.crops) if (!crops.has(cr)) err(`판매자 ${s.id}: 없는 작물 '${cr}'`);
    for (const f of Object.keys(s.attributes)) if (!factors.has(f)) err(`판매자 ${s.id}: 없는 결정 요인 '${f}'`);
    for (const f of factors) if (!(f in s.attributes)) warn(`판매자 ${s.id}: 요인 '${f}' 값 없음 (기준값으로 처리)`);
    if (s.categories.length === 0 && s.crops.length === 0) err(`판매자 ${s.id}: 취급 품목이 없음`);
  }

  // 아무도 사지 않거나 아무도 팔지 않는 품목군
  for (const cat of cats) {
    if (!c.personas.some((p) => (p.needRate[cat] ?? 0) > 0)) warn(`품목군 ${cat}: 수요가 있는 페르소나가 없음`);
    if (!c.crops.some((cr) => cr.category === cat)) warn(`품목군 ${cat}: 작물이 없음`);
  }

  if (scenario) {
    for (const id of Object.keys(scenario.player.plots)) if (!crops.has(id)) err(`시나리오: 없는 작물 '${id}'`);
    for (const f of Object.keys(scenario.player.attributes)) if (!factors.has(f)) err(`시나리오: 없는 결정 요인 '${f}'`);
  }
  return issues;
}
