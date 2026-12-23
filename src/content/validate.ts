import { resolvePath, bounds } from "../sim/variation.ts";
import { landPair } from "../sim/farms.ts";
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
    // 같이 지을 수 있는 작목인지 (DESIGN 10-31): 가장 큰 작목과 땅 종류 짝이 드물면 경고, 시설 작목은 시설비 미반영
    const grown = Object.entries(scenario.player.plots).filter(([id, n]) => n > 0 && crops.has(id))
      .sort((a, b) => b[1] - a[1]).map(([id]) => c.crops.find((x) => x.id === id)!);
    if (grown.length) {
      const main = grown[0]!;
      for (const cr of grown.slice(1)) {
        const w = landPair(c, main, cr);
        if (w < c.farms.rotation.warnBelow) warn(`시나리오: ${main.name}(${main.land})와 ${cr.name}(${cr.land})은 같이 짓는 일이 드문 조합 (땅 짝 ${w})`);
      }
      for (const cr of grown) if (cr.land === "greenhouse" || cr.land === "shed") warn(`시나리오: ${cr.name}은 ${cr.land === "greenhouse" ? "하우스" : "재배사"}가 있어야 함 (시설비는 아직 반영 안 됨)`);
      const lands = new Set(grown.map((x) => x.land));
      if (lands.size > 2) warn(`시나리오: 땅 종류가 ${lands.size}가지 (${[...lands].join(", ")}). 보통 농가는 1~2가지`);
    }
    for (const f of Object.keys(scenario.player.attributes)) if (!factors.has(f)) err(`시나리오: 없는 결정 요인 '${f}'`);
    for (const e of scenario.player.storage.equipment) if (!c.storage.some((x) => x.id === e.id)) err(`시나리오: 없는 보관 장비 '${e.id}'`);
    if (scenario.player.storage.equipment.filter((e) => c.storage.find((x) => x.id === e.id)?.kind === "precool").length > 1) err("시나리오: 예냉 장비는 하나만");
    const sw = c.economy.labor.seasonalWorker;
    const swMonths = Array.from({ length: 12 }, () => 0);
    for (const w of scenario.player.labor.seasonalWorkers) {
      if (w.months < sw.minMonths || w.months > sw.maxMonths) err(`시나리오: 계절근로 계약 ${w.months}개월은 ${sw.minMonths}~${sw.maxMonths}개월 범위 밖`);
      for (let i = 0; i < Math.min(w.months, 12); i++) swMonths[(w.startMonth - 1 + i) % 12]! += w.count;
    }
    const peak = Math.max(...swMonths);
    if (peak > sw.maxWorkers) err(`시나리오: 계절근로자 동시 ${peak}명 (고용주당 최대 ${sw.maxWorkers}명)`);
    if (m) {
      const stages = new Set(m.stages.map((x) => x.id));
      const chans = new Map(m.ads.channels.map((x) => [x.id, x]));
      for (const st of scenario.player.stages) if (!stages.has(st.stage)) err(`시나리오: 없는 사업 단계 '${st.stage}'`);
      for (const pr of scenario.player.programs) if (!m.support.some((x) => x.id === pr.id)) err(`시나리오: 없는 지원사업 '${pr.id}'`);
      const pz = scenario.player.pricing;
      if (!m.pricing.intelLevels.some((x) => x.id === pz.intel)) err(`시나리오: 없는 가격 정보 수준 '${pz.intel}'`);
      const br = m.pricing.brandStrategies.find((x) => x.id === pz.brand);
      if (!br) err(`시나리오: 없는 브랜드 전략 '${pz.brand}'`);
      else if ((scenario.player.attributes.quality ?? 0.5) < br.minQuality) {
        warn(`시나리오: 품질 ${scenario.player.attributes.quality ?? 0.5}이 '${br.name}' 브랜드 기준 ${br.minQuality}보다 낮음 (실망 주문으로 브랜드 신뢰가 깎임)`);
      }
      const pj = m.pricing.developmentProjects;
      for (const x of scenario.player.projects) {
        const y = pj.find((q) => q.id === x.id);
        if (!y) err(`시나리오: 없는 개발 사업 '${x.id}'`);
        else if (x.tier && !y.tiers?.[x.tier]) err(`시나리오: 개발 사업 '${x.id}'에 제작 방식 '${x.tier}'가 없음`);
      }
      for (const g of scenario.player.giftSets) {
        if (!c.crops.some((cr) => cr.id === g.crop)) err(`시나리오: 선물 세트에 없는 작물 '${g.crop}'`);
        else if (!(g.crop in scenario.player.plots)) warn(`시나리오: 선물 세트 작물 '${g.crop}'을 재배하지 않음`);
      }
      for (const b of scenario.player.giftRetail) {
        if (!m.pricing.giftSet?.retail.some((x) => x.buyer === b)) err(`시나리오: 선물 세트 납품 조건이 없는 유통업체 '${b}'`);
      }
      if (scenario.player.giftRetail.length && !scenario.player.giftSets.length) warn("시나리오: 선물 세트 작물(giftSets) 없이 납품 계약만 있음");
      const pkg = scenario.player.giftPackage;
      if (pkg !== "premium" && !m.pricing.giftSet?.packages[pkg]) err(`시나리오: 없는 선물 세트 포장 '${pkg}'`);
      for (const b of scenario.player.giftRetail) {
        const r = m.pricing.giftSet?.retail.find((x) => x.buyer === b);
        if (r?.packages.length && !r.packages.includes(pkg)) err(`시나리오: '${b}'는 '${pkg}' 포장 선물 세트를 받지 않음`);
      }
      if (scenario.player.giftSets.length && !m.pricing.giftSet) err("시나리오: 선물 세트를 골랐지만 pricing.json에 giftSet이 없음");
      if (pz.mode === "fixed" && pz.intel !== "gut") warn(`시나리오: 가격 고정 모드에서는 가격 정보 수준 '${pz.intel}'을 쓰지 않음`);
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
  const dupes = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) { if (seen.has(id)) err(`${kind} id 중복: ${id}`); seen.add(id); }
  };
  dupes("광고 채널", m.ads.channels.map((x) => x.id));
  dupes("공판장", m.auctions.markets.map((x) => x.id));
  dupes("지원사업", m.support.map((x) => x.id));
  dupes("사업 단계", m.stages.map((x) => x.id));
  dupes("지역", m.regions.regions.map((x) => x.id));
  dupes("가격 정보 수준", m.pricing.intelLevels.map((x) => x.id));
  dupes("브랜드 전략", m.pricing.brandStrategies.map((x) => x.id));
  dupes("고객 관리 채널", c.economy.crm.channels.map((x) => x.id));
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
  for (const ch of c.economy.crm.channels) if (!stages.has(ch.minStage)) err(`고객 관리 채널 ${ch.id}: 없는 사업 단계 '${ch.minStage}'`);
  for (const lv of m.pricing.intelLevels) if (!stages.has(lv.minStage)) err(`가격 정보 수준 ${lv.id}: 없는 사업 단계 '${lv.minStage}'`);
  const firstStage = m.stages[0]?.id;
  if (!m.pricing.intelLevels.some((x) => x.minStage === firstStage)) err(`가격 정보 수준: 첫 사업 단계 '${firstStage}'에서 쓸 수 있는 수준이 없음`);
  const factorIdSet = new Set(c.factors.map((f) => f.id));
  const projIds = new Set(m.pricing.developmentProjects.map((x) => x.id));
  dupes("개발 사업", m.pricing.developmentProjects.map((x) => x.id));
  for (const b of m.pricing.brandStrategies) {
    for (const k of Object.keys(b.attributeBonus)) if (!factorIdSet.has(k)) err(`브랜드 전략 ${b.id}: 없는 결정 요인 '${k}'`);
    for (const r of b.requires) if (!projIds.has(r)) err(`브랜드 전략 ${b.id}: 없는 개발 사업 '${r}'`);
  }
  for (const pj of m.pricing.developmentProjects) {
    for (const r of pj.requires) if (!projIds.has(r)) err(`개발 사업 ${pj.id}: 없는 선행 사업 '${r}'`);
    if (pj.defaultTier && !pj.tiers?.[pj.defaultTier]) err(`개발 사업 ${pj.id}: 기본 제작 방식 '${pj.defaultTier}'가 tiers에 없음`);
    if (pj.tiers && !pj.verified) warn(`개발 사업 ${pj.id}: 제작 방식별 비용·완성도 미검증 추정치`);
    if (pj.tiers) {
      const ts = Object.values(pj.tiers).sort((a, b) => a.cost - b.cost);
      for (let i = 1; i < ts.length; i++) if (ts[i]!.quality < ts[i - 1]!.quality) warn(`개발 사업 ${pj.id}: 더 비싼 '${ts[i]!.name}'의 완성도가 '${ts[i - 1]!.name}'보다 낮음`);
    }
  }
  const gs = m.pricing.giftSet;
  if (gs) {
    for (const r of gs.requires) if (!projIds.has(r)) err(`선물 세트: 없는 개발 사업 '${r}'`);
    for (const k of Object.keys(gs.attributeBonus)) if (!factorIdSet.has(k)) err(`선물 세트: 없는 결정 요인 '${k}'`);
    if (!factorIdSet.has("presentation")) err("선물 세트: factors.json에 포장·선물 품격 요인 'presentation'이 없음");
    else if (c.factors.find((f) => f.id === "presentation")!.scope !== "package") err("factors.json: 포장·선물 품격 'presentation'은 scope 'package'여야 함 (포장 몫에만 붙음)");
    if (gs.attributeBonus.quality) warn("선물 세트: 포장이 과일 품질을 올림 (attributeBonus.quality). 포장은 presentation으로");
    for (const r of gs.retail) if (r.minPresentation > r.expectedPresentation) err(`선물 세트 납품 ${r.buyer}: 포장 기준이 기대 수준보다 높음`);
    const meets = [...gs.retail.map((r) => [r.buyer, r.meeting] as const), ["기업", gs.corporate?.meeting] as const];
    for (const [who, mt] of meets) if (mt) for (const id of [...mt.requires, ...mt.materials]) if (!projIds.has(id)) err(`선물 세트 ${who} 상담: 없는 준비물 '${id}'`);
    if (gs.corporate?.inboundProject && !projIds.has(gs.corporate.inboundProject)) err(`선물 세트 기업: 없는 준비물 '${gs.corporate.inboundProject}'`);
    for (const r of gs.retail) if (r.meeting) {
      if (r.meeting.deadlineDays < r.leadDays) err(`선물 세트 납품 ${r.buyer}: 상담 마감(${r.meeting.deadlineDays}일 전)이 발주(${r.leadDays}일 전)보다 늦음`);
      if (r.meeting.opensDays < r.meeting.deadlineDays) err(`선물 세트 납품 ${r.buyer}: 상담 시작이 마감보다 늦음`);
      if (!r.meeting.verified) warn(`선물 세트 납품 ${r.buyer}: 상담 조건 미검증 추정치`);
    }
    if (gs.corporate) {
      for (const q of gs.corporate.requires) if (!projIds.has(q)) err(`기업 선물 주문: 없는 개발 사업 '${q}'`);
      for (const e of gs.corporate.events) if (!c.calendar.events.some((x) => x.id === e)) err(`기업 선물 주문: 없는 이벤트 '${e}'`);
      if (gs.corporate.minSets > gs.corporate.maxSets) err("기업 선물 주문: minSets > maxSets");
    }
    for (const r of gs.retail) {
      if (!c.sellerTypes.some((x) => x.id === r.buyer && x.buyer)) err(`선물 세트 납품: 없는 유통업체 '${r.buyer}'`);
      for (const q of r.requires) if (!projIds.has(q)) err(`선물 세트 납품 ${r.buyer}: 없는 개발 사업 '${q}'`);
      for (const q of r.packages) if (q !== "premium" && !gs.packages[q]) err(`선물 세트 납품 ${r.buyer}: 없는 포장 '${q}'`);
    }
    for (const [id, pk] of Object.entries(gs.packages)) {
      for (const q of pk.requires ?? []) if (!projIds.has(q)) err(`선물 세트 포장 ${id}: 없는 개발 사업 '${q}'`);
      for (const k of Object.keys(pk.attributeBonus ?? {})) if (!factorIdSet.has(k)) err(`선물 세트 포장 ${id}: 없는 결정 요인 '${k}'`);
      if (!pk.verified) warn(`선물 세트 포장 ${id}: 값·상자 단가 미검증 추정치`);
    }
  }
  const shareSum = Object.values(c.economy.costShares).reduce((a, b) => a + b, 0);
  if (Math.abs(shareSum - 1) > 0.01) err(`economy.costShares 합계가 1이 아님 (${shareSum})`);
  const cropIds = new Set(c.crops.map((x) => x.id));
  // 보관 장비
  {
    const seen = new Set<string>();
    for (const eq of c.storage) {
      if (seen.has(eq.id)) err(`보관 장비 id 중복: ${eq.id}`);
      seen.add(eq.id);
      for (const id of Object.keys(eq.days)) if (!cropIds.has(id)) err(`보관 장비 ${eq.id}: 없는 작물 '${id}'`);
      for (const [id, d] of Object.entries(eq.days)) {
        const cr = c.crops.find((x) => x.id === id);
        if (cr && d <= cr.shelfLifeDays) warn(`보관 장비 ${eq.id}: ${cr.name} 보관 기간 ${d}일이 상온(${cr.shelfLifeDays}일)보다 길지 않음`);
      }
      if (eq.kind !== "precool" && eq.capacityKg <= 0) err(`보관 장비 ${eq.id}: 용량이 0`);
      if (!eq.verified) warn(`보관 장비 ${eq.id}: 보관 기간·설치비 미검증 추정치`);
    }
  }
  // 농가 풀
  const regionIds = new Set(m.regions.regions.map((r) => r.id));
  const catIds = new Set(c.categories.map((x) => x.id));
  const factorIds = new Set(c.factors.map((x) => x.id));
  const fpSeen = new Set<string>();
  for (const fp of c.farmerPersonas) {
    if (fpSeen.has(fp.id)) err(`농가 성향 id 중복: ${fp.id}`);
    fpSeen.add(fp.id);
    if (Object.values(fp.channels).reduce((a, b) => a + (b ?? 0), 0) <= 0) err(`농가 성향 ${fp.id}: 판매처 비중이 모두 0`);
    for (const k of [...Object.keys(fp.cropFocus), ...Object.keys(fp.plotScale)]) {
      if (k !== "default" && !cropIds.has(k) && !catIds.has(k)) err(`농가 성향 ${fp.id}: 없는 작물·품목군 '${k}'`);
    }
    const online = (fp.channels.online ?? 0) > 0;
    if (online && !fp.online) err(`농가 성향 ${fp.id}: 온라인 비중이 있는데 online 설정이 없음`);
    if (!online && fp.online) warn(`농가 성향 ${fp.id}: online 설정이 있지만 온라인 비중이 0`);
    for (const f of Object.keys(fp.online?.attributes ?? {})) if (!factorIds.has(f)) err(`농가 성향 ${fp.id}: 없는 결정 요인 '${f}'`);
    if (!fp.verified) warn(`농가 성향 ${fp.id}: 비율·판매처 비중 미검증 추정치`);
    if (fp.online?.giftSet && c.farms.giftSetRule && !fp.online.yearsSelling) warn(`농가 성향 ${fp.id}: 선물 세트 자격에 쓸 판매 업력(yearsSelling)이 없어 0년으로 봄`);
  }
  if (c.farmerPersonas.length === 0) warn("농가 성향이 없어 경쟁 농가가 생기지 않음");
  const farmRegions = new Set<string>();
  for (const r of c.farms.regions) {
    if (!regionIds.has(r.region)) err(`농가 수: 없는 지역 '${r.region}'`);
    if (farmRegions.has(r.region)) err(`농가 수: 지역 중복 '${r.region}'`);
    farmRegions.add(r.region);
    if (!r.verified) warn(`농가 수 ${r.region}: 미검증 추정치`);
  }
  for (const id of regionIds) if (!farmRegions.has(id)) warn(`지역 ${id}: 농가 수가 없어 경쟁 농가 0`);
  const farmSum = c.farms.regions.reduce((a, r) => a + r.farms, 0);
  if (Math.abs(farmSum - c.farms.totalFarms) / c.farms.totalFarms > 0.01) warn(`시도별 농가 수 합계 ${farmSum}가 전체 ${c.farms.totalFarms}와 다름`);
  for (const crop of c.crops) {
    if (!crop.supply) { warn(`작물 ${crop.id}: supply가 없어 경쟁 농가와 시세 변동이 없음`); continue; }
    for (const k of Object.keys(crop.supply.regionWeights)) if (k !== "*" && !regionIds.has(k)) err(`작물 ${crop.id}: 재배 지역에 없는 지역 '${k}'`);
    if (!crop.supply.verified) warn(`작물 ${crop.id}: 재배 농가 비율·지역 분포 미검증`);
  }
  if (!c.calendar.roomTemperature) warn("calendar.roomTemperature가 없어 상온 노화가 계절과 무관함");
  else if (!c.calendar.roomTemperature.verified) warn("상온 창고 월 기온·q10 미검증");
  const pc = c.economy.parcel;
  if (pc && !pc.methods.some((x) => x.id === "basic")) err("economy.parcel.methods에 basic 포장이 없음 (기본값·auto에서 씀)");
  if (!m.auctions.markets.some((mk) => mk.id === c.economy.collector.resellMarket)) err(`산지유통인 resellMarket ${c.economy.collector.resellMarket}: 공판장 목록에 없음`);
  for (const [id, r] of Object.entries(m.auctions.priceModel.cropRates)) {
    if (!cropIds.has(id)) err(`경락 비율 cropRates: 없는 작물 '${id}'`);
    if (!r.verified) warn(`경락 비율 ${id}: 미검증 (${r.rate})`);
  }
  for (const [id, g] of Object.entries(m.grades.crops)) {
    if (!cropIds.has(id)) err(`크기 등급: 없는 작물 '${id}'`);
    const share = g.grades.reduce((a, x) => a + x.share, 0);
    const mean = g.grades.reduce((a, x) => a + x.share * x.priceFactor, 0) / share;
    if (Math.abs(share - 1) > 0.01) err(`크기 등급 ${id}: 물량 비중 합 ${share.toFixed(3)} (1이어야 함)`);
    if (Math.abs(mean - 1) > 0.02) err(`크기 등급 ${id}: 비중 가중 값 배수 평균 ${mean.toFixed(3)} (1이어야 함)`);
    for (let i = 1; i < g.grades.length; i++) if (g.grades[i]!.priceFactor > g.grades[i - 1]!.priceFactor) warn(`크기 등급 ${id}: ${g.grades[i]!.id}가 더 큰 등급보다 값이 높음`);
    if (!g.verified) warn(`크기 등급 ${id}: 미검증`);
  }
  if (!m.grades.sorting.verified) warn("선별 (grades.sorting): 노동 시간·등급 상품 값·감점 미검증");
  for (const mk of m.auctions.markets) {
    for (const id of mk.crops) if (!cropIds.has(id)) err(`공판장 ${mk.id}: 없는 작물 '${id}'`);
    if (!mk.verified) warn(`공판장 ${mk.id}: 운영 정보 미검증`);
    if (mk.dailyCapKg !== undefined) for (const id of mk.crops) {
      const kg = c.crops.find((x) => x.id === id)?.farming?.unitKg ?? 1;
      if (mk.dailyCapKg < kg) err(`공판장 ${mk.id}: 하루 배정량 ${mk.dailyCapKg}kg이 ${id} 한 단위(${kg}kg)보다 작아 출하할 수 없음`);
    }
  }
  // 판매처 (content/channels.json)
  {
    const ids = new Set<string>(c.channels.channels.map((x) => x.id));
    for (const id of ["online", "localStore", "auction", "collector", "retail", "giftRetail", "corporate"]) if (!ids.has(id)) err(`판매처: '${id}'가 없음`);
    for (const x of c.channels.channels) {
      const s = Object.values(x.looksAt).reduce((a, b) => a + (b ?? 0), 0);
      if (Math.abs(s - 1) > 0.01) warn(`판매처 ${x.id}: looksAt 합 ${s.toFixed(2)} (1이어야 함)`);
      if (x.kind === "market" && x.brandWeight > 0) warn(`판매처 ${x.id}: 시장 판로인데 브랜드 가중치 ${x.brandWeight}`);
    }
    const A = c.channels.account;
    if (A.orderScale[0] > A.orderScale[1]) err("바이어 계정: orderScale 최소 > 최대");
    if (A.volumeTiers[0]!.share !== 0) err("바이어 계정: 첫 물량 구간은 share 0이어야 함");
    for (let i = 1; i < A.volumeTiers.length; i++) if (A.volumeTiers[i]!.share <= A.volumeTiers[i - 1]!.share) err("바이어 계정: 물량 구간 share가 오름차순이 아님");
    if (A.reentryTrust <= A.suspendBelow) err("바이어 계정: 재입점 신뢰가 중단 기준 이하라 다시 바로 끊김");
    if (A.giftSellThrough.min > A.giftSellThrough.max) err("선물 세트 판매율: min > max");
  }
  // 요인 값 변동 범위 (content/variation.json)
  for (const v of c.variation) {
    const slots = resolvePath({ c, m }, v.path);
    if (!slots.length) err(`변동 범위: 경로 '${v.path}'에 숫자 값이 없음`);
    for (const s of slots) {
      const [lo, hi] = bounds(v, s.obj[s.key] as number);
      if (lo > hi) err(`변동 범위: '${s.label}' 최소 ${lo} > 최대 ${hi}`);
      if (v.range && !(lo <= (s.obj[s.key] as number) && (s.obj[s.key] as number) <= hi)) warn(`변동 범위: '${s.label}' 기준값 ${s.obj[s.key]}이 범위 [${lo}, ${hi}] 밖`);
    }
  }
  return issues;
}
