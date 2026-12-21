import type { Content, Marketing, Scenario } from "./schema.ts";

export interface Issue { level: "error" | "warn"; msg: string }

/** 데이터끼리의 참조(작물→품목군, 페르소나→요인 등)를 검사합니다. 형식 검사는 load 단계에서 끝납니다. */
export function validateContent(c: Content, scenario?: Scenario, m?: Marketing): Issue[] {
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

  for (const e of c.calendar.events) {
    for (const cat of e.categories) if (!cats.has(cat)) err(`이벤트 ${e.id}: 없는 품목군 '${cat}'`);
    for (const cr of e.crops) if (!crops.has(cr)) err(`이벤트 ${e.id}: 없는 작물 '${cr}'`);
    if (e.tags.length && !c.personas.some((p) => e.tags.some((t) => p.tags.includes(t)))) warn(`이벤트 ${e.id}: 해당 태그(${e.tags.join(", ")})를 가진 페르소나가 없음`);
    if (e.days.some((d) => d > c.calendar.daysPerMonth)) err(`이벤트 ${e.id}: 날짜가 한 달 일수(${c.calendar.daysPerMonth})를 넘음`);
  }

  // 아무도 사지 않거나 아무도 팔지 않는 품목군
  for (const cat of cats) {
    if (!c.personas.some((p) => (p.needRate[cat] ?? 0) > 0)) warn(`품목군 ${cat}: 수요가 있는 페르소나가 없음`);
    if (!c.crops.some((cr) => cr.category === cat)) warn(`품목군 ${cat}: 작물이 없음`);
  }

  if (scenario) {
    for (const id of Object.keys(scenario.player.plots)) if (!crops.has(id)) err(`시나리오: 없는 작물 '${id}'`);
    for (const f of Object.keys(scenario.player.attributes)) if (!factors.has(f)) err(`시나리오: 없는 결정 요인 '${f}'`);
    if (m) {
      const stages = new Set(m.stages.map((x) => x.id));
      const chans = new Map(m.ads.channels.map((x) => [x.id, x]));
      for (const st of scenario.player.stages) if (!stages.has(st.stage)) err(`시나리오: 없는 사업 단계 '${st.stage}'`);
      for (const pr of scenario.player.programs) if (!m.support.some((x) => x.id === pr.id)) err(`시나리오: 없는 지원사업 '${pr.id}'`);
      for (const cp of scenario.player.campaigns) {
        const ch = chans.get(cp.channel);
        if (!ch) { err(`시나리오: 없는 광고 채널 '${cp.channel}'`); continue; }
        if (ch.pricing === "fixed" && cp.budget < ch.unitCost) warn(`시나리오: '${cp.channel}' 예산이 1회 비용보다 적어 실행되지 않음`);
      }
    }
  }
  return issues;
}

/** 모든 페르소나가 최소 하나의 경로로 새 고객을 얻을 수 있는지 등 마케팅 데이터 검사 */
export function validateMarketing(c: Content, m: Marketing): Issue[] {
  const issues: Issue[] = [];
  const err = (msg: string) => issues.push({ level: "error", msg });
  const warn = (msg: string) => issues.push({ level: "warn", msg });
  const channels = new Set(m.ads.channels.map((x) => x.id));
  const stages = new Set(m.stages.map((x) => x.id));
  for (const ch of m.ads.channels) if (!stages.has(ch.minStage)) err(`광고 채널 ${ch.id}: 없는 사업 단계 '${ch.minStage}'`);
  if (!m.regions.regions.some((r) => r.id === m.regions.home)) err(`지역: 출발지 '${m.regions.home}'가 목록에 없음`);
  for (const p of c.personas) {
    for (const id of Object.keys(p.channelAffinity)) if (!channels.has(id)) err(`페르소나 ${p.id}: 없는 광고 채널 '${id}'`);
    const usable = Object.entries(p.channelAffinity).filter(([, v]) => v > 0).map(([k]) => k);
    if (usable.length === 0) err(`페르소나 ${p.id}: 새 고객을 얻을 경로가 없음 (channelAffinity가 모두 0)`);
    else if (usable.every((id) => id === "word_of_mouth")) warn(`페르소나 ${p.id}: 획득 경로가 입소문뿐`);
    for (const ch of m.ads.channels) if (!(ch.id in p.channelAffinity)) warn(`페르소나 ${p.id}: 채널 '${ch.id}' 반응도 없음 (0으로 처리)`);
  }
  for (const r of m.regions.regions) if (!r.verified) warn(`지역 ${r.id}: 인구 미검증 추정치`);
  const components = new Set(Object.keys(c.economy.costShares));
  for (const pg of m.support) {
    if (!stages.has(pg.eligibility.minStage)) err(`지원사업 ${pg.id}: 없는 사업 단계 '${pg.eligibility.minStage}'`);
    for (const e of pg.effects) if (e.type === "costReduction" && !components.has(e.component)) err(`지원사업 ${pg.id}: 없는 비용 항목 '${e.component}'`);
    if (!pg.verified) warn(`지원사업 ${pg.id}: 조건 미검증 추정치`);
  }
  const shareSum = Object.values(c.economy.costShares).reduce((a, b) => a + b, 0);
  if (Math.abs(shareSum - 1) > 0.01) err(`economy.costShares 합계가 1이 아님 (${shareSum})`);
  const cropIds = new Set(c.crops.map((x) => x.id));
  for (const mk of m.auctions.markets) {
    for (const id of mk.crops) if (!cropIds.has(id)) err(`공판장 ${mk.id}: 없는 작물 '${id}'`);
    if (!mk.verified) warn(`공판장 ${mk.id}: 운영 정보 미검증`);
  }
  return issues;
}
