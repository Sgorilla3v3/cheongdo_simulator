import type { Content, FunnelStageId, Persona } from "../content/schema.ts";
import { Rng, clamp, hashSeed } from "./rng.ts";

/** 구매 판단에 쓰는 특성. 개인 고객과 페르소나 대표값이 같은 구조를 씁니다. */
export interface Buyer {
  persona: Persona;
  personaIndex: number;
  priceSensitivity: number;
  weights: Float64Array; // factor 순서
  relationWeight: number;
  budget: number;
  onlinePreference: number;
  needRate: Float64Array; // category 순서
}

/** 내 가게를 아는 개인 고객 (관심 단계 이후) */
export interface Customer extends Buyer {
  id: number;
  regionIndex: number;
  acquiredBy: string; // 광고 채널 id 또는 "referral"
  acquiredDay: number;
  stage: FunnelStageId;
  need: Float64Array;
  /** 선물할 필요도 (선물 시즌에만 쌓임, 1이 되면 선물을 하나 삼). 자기가 먹을 필요도(need)와 따로 */
  giftNeed: Float64Array;
  relation: Map<string, number>; // 판매자 id → 관계 점수
  /** 가입한 고객 관리 채널 (economy.crm.channels id) */
  crm: Set<string>;
  orders: number; // 플레이어에게 산 횟수
  spend: number;
  lastOrderDay: number;
  satisfaction: number; // 플레이어 구매 만족도 평균
  /** 작물별로 지난번에 낸 가격 (판매자 무관). 다음 구매의 기준가에 섞임 */
  lastPaid: Map<string, number>;
}

function traits(c: Content, persona: Persona, pi: number, r: Rng | null): Buyer {
  const draw = (d: { mean: number; sd: number }) => (r ? r.normal(d.mean, d.sd) : d.mean);
  const weights = new Float64Array(c.factors.length);
  c.factors.forEach((f, fi) => {
    const d = persona.weights[f.id];
    weights[fi] = d ? Math.max(0, draw(d)) : 0;
  });
  const needRate = new Float64Array(c.categories.length);
  c.categories.forEach((cat, ci) => {
    needRate[ci] = (persona.needRate[cat.id] ?? 0) * (r ? clamp(r.normal(1, 0.25), 0.3, 2) : 1);
  });
  return {
    persona, personaIndex: pi,
    priceSensitivity: Math.max(0.2, draw(persona.priceSensitivity)),
    weights,
    relationWeight: Math.max(0, draw(persona.relationWeight)),
    budget: Math.max(5000, draw(persona.budgetPerOrder)),
    onlinePreference: clamp(draw(persona.onlinePreference), 0, 1),
    needRate,
  };
}

/** 페르소나 평균값으로 만든 대표 구매자 (잠재 고객 집단 수요 계산용) */
export function representative(c: Content, pi: number): Buyer {
  return traits(c, c.personas[pi]!, pi, null);
}

/** 개인 고객 생성. (월드 시드, 페르소나, 지역, 일련번호)가 같으면 특성이 같습니다. */
export function createCustomer(
  c: Content, worldSeed: number, id: number, pi: number, regionIndex: number,
  stage: FunnelStageId, acquiredBy: string, day: number,
): Customer {
  const persona = c.personas[pi]!;
  const r = new Rng(hashSeed(worldSeed, persona.id, regionIndex, id));
  const need = new Float64Array(c.categories.length);
  for (let ci = 0; ci < need.length; ci++) need[ci] = r.next();
  return {
    ...traits(c, persona, pi, r),
    id, regionIndex, acquiredBy, acquiredDay: day, stage,
    need, giftNeed: new Float64Array(c.categories.length), relation: new Map(), crm: new Set(),
    orders: 0, spend: 0, lastOrderDay: day, satisfaction: 0.6, lastPaid: new Map(),
  };
}
