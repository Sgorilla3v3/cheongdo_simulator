# 07. 단골과 브랜드

## 현실에서는

직거래 농가의 매출은 결국 **다시 사는 고객**에게서 나옵니다. 한 번 산 고객이 인스타그램을 팔로우하고 카카오톡 채널 친구가 되면, 다음 수확 소식을 광고비 없이 전할 수 있습니다. 명절 선물 시즌에는 같은 고객도 예산이 커지고 값을 덜 따집니다. 브랜드는 "청도에서 온 믿을 만한 농가"라는 기억이고, 실망한 주문 한 건이 만족한 주문 여러 건보다 크게 깎습니다.

## 게임 규칙

### 관계 점수와 고객 관리 채널

- 고객은 판매자마다 **관계 점수**(0~{{eco.crm.maxRelation}})를 가집니다. 처음 사면 생기고, 다시 살 때마다 +{{eco.crm.repeatRelation}}, 매일 −{{eco.crm.relationDecayPerDay}}씩 줄어듭니다.
- 관계 점수는 지불의사 점수에 **관계 가중치(페르소나별) × 관계**로 더해집니다 (05장 공식).
- 만족도 0.6을 넘는 구매를 하면, 운영 중인 채널마다 **팔로우 성향(페르소나) × 가입률** 확률로 가입합니다.

{{T.crm()}}

가입하면:
- 관계 점수가 채널 값만큼 오르고, 관계가 아무리 줄어도 **가입 채널 관계 합 × 0.5** 아래로는 안 내려갑니다.
- 이탈 기준({{m.funnel.rules.churnAfterDays}}일 안 삼)에 채널의 유예 일수가 더해집니다.
- 가격 민감도에 채널 배수가 곱해집니다 (카카오톡 채널 = 쿠폰·소식).
- **항상 노출**: 가격 비교에서 밀려도 내 상품이 보입니다 (06장 노출 보정 제외).

### 시즌 이벤트

이벤트 기간에는 대상 페르소나의 필요도·예산·가격 민감도와 대상 작물 선호가 바뀝니다. 대상이 정해진 이벤트(선물 등)는 태그가 맞는 페르소나에만 적용됩니다.

**구매 목적: 자기가 먹을 것과 선물할 것** (`DESIGN.md` 10-27)
- 선물 이벤트의 필요도 배수는 자기 소비 필요도를 늘리지 않습니다. 선물 시즌 하루마다 평소 필요도 × (배수 − 1)이 그날 **선물을 살 확률**이 됩니다 (1을 넘으면 여러 개). 예산·가격 민감도 배수도 선물 구매에만 붙습니다 (`DESIGN.md` 10-28).
- 선물 구매는 온라인이면 **선물 세트끼리** 비교합니다: 내 선물 세트와 경쟁 농가 선물 세트. 오프라인(시장·마트)이면 그곳의 일반 상품을 상자째 선물합니다. 자기 소비 구매에는 선물 세트가 안 보입니다.
- 내 선물 세트가 없으면 온라인 선물 수요는 경쟁 농가 선물 세트로 갑니다. 선물할 일은 그날 못 사면 사라집니다 (다른 날로 미루지 않음).
- **경쟁 농가 선물 세트**: 모든 농가가 내지는 않습니다. 직거래 업력 {{c.farms.giftSetRule.minYearsSelling}}년 이상, 상품 품질 {{c.farms.giftSetRule.minQuality}} 이상인 농가 중 성향별 비율만 냅니다 (업력은 해마다 1년씩 늘어남). 그날 물량 중 선물 세트 몫, 포장 품격, 값 배수도 성향별입니다 (`farms.json` `giftSetRule`, `farmerPersonas.json` `online.giftSet`·`yearsSelling`, 모두 추정).

{{table(["농가 성향", "평균 업력(년)", "상품 품질", "자격 있는 농가 중 내는 비율", "물량 몫", "포장 품격", "값 배수"], c.farmerPersonas.filter(x => x.online?.giftSet).map(x => { const g = x.online.giftSet; return [x.name, x.online.yearsSelling ? x.online.yearsSelling.mean : "–", x.online.attributes.quality ?? "–", pct(g.offerShare), pct(g.stockShare), g.presentation, `× ${g.priceMultiplier}`]; }))}}

**명절 성수기 시세**: 명절에는 출하도 늘지만 수요가 더 늘어 값이 오릅니다. 이벤트 기간과 그 며칠 전(대목) 동안 대상 작물의 도매 시세·소매 기준가·경쟁 상품 값이 함께 오릅니다 (가격 고정 모드는 무시). 오르는 폭은 해마다 범위 안에서 새로 정해집니다 (부록 A "요인 값의 변동"). 공판장에 내든 온라인으로 팔든 이때 팔 재고가 있으면 이득입니다.

{{T.events()}}

### 브랜드 전략

{{T.brands()}}

- **가격 배수**는 06장의 내 가격에 곱해집니다.
- **요인 보너스**는 내 상품의 결정 요인 값에 더해집니다 (최대 1). 예: 산지 스토리 → 원산지 +{{brand("origin_story").attributeBonus.origin}}.
- **이벤트 점수**는 그 종류의 이벤트 기간에 지불의사 점수에 `이벤트 점수 × 브랜드 신뢰`로 더해집니다.
- **단골 가격 민감도**: 재구매·추천 단계 고객의 가격 민감도를 (1 − 값)배로 낮춥니다.
- **광고 전환**: 광고 전환율에 (1 + 값 × 브랜드 신뢰)를 곱합니다.
- **권장 품질**보다 품질이 낮으면 검증 도구가 경고합니다. 비싸게 받으면서 실망시키면 신뢰가 깎입니다.

### 브랜드 신뢰

```
만족 주문(만족도 > {{m.pricing.brandEquity.satisfiedAbove}}): 신뢰 += {{m.pricing.brandEquity.perSatisfiedOrder}} × ({{m.pricing.brandEquity.max}} − 신뢰)     ← 높을수록 덜 오름
실망 주문(만족도 < {{m.pricing.brandEquity.disappointedBelow}}): 신뢰 − {{-m.pricing.brandEquity.perDisappointedOrder}}
매일: 신뢰 − {{m.pricing.brandEquity.decayPerDay}}
시작 {{m.pricing.brandEquity.initial}}
```
실망 한 건은 신뢰 0.3일 때 만족 약 {{Math.round(-m.pricing.brandEquity.perDisappointedOrder / (m.pricing.brandEquity.perSatisfiedOrder * (1 - 0.3)))}}건, 0.8일 때 약 {{Math.round(-m.pricing.brandEquity.perDisappointedOrder / (m.pricing.brandEquity.perSatisfiedOrder * (1 - 0.8)))}}건을 지웁니다.

### 브랜드·포장 개발과 선물 세트

선물 세트는 상자만 바꾼다고 되는 상품이 아닙니다. **브랜드(이름·로고·라벨·상세 페이지)가 먼저 있어야** 상자에 얹을 디자인이 생기고, 그다음 **선물 포장 패키지(상자 구조·인쇄판·목형·시제품)**를 개발해야 합니다. 두 단계 모두 돈과 시간이 듭니다.

{{T.projects()}}

**개발하면 열리는 판매처**

{{T.unlocks()}}


- **순서**: 선행 사업이 끝나야 다음 사업을 시작합니다. 시나리오에서 시작하는 달을 정하되(`player.projects`), 선행 사업이 안 끝났으면 끝날 때까지 기다립니다.
- **비용**: 시작하는 달에 현금으로 다 냅니다. 손익표에서는 무형자산으로 보고 감가상각(경영비)으로 나눠 잡습니다. 그래서 첫해 현금은 크게 줄지만 농업소득은 조금만 줄어듭니다.
- **브랜드 전략도 개발이 필요합니다**: {{m.pricing.brandStrategies.filter(b => b.requires.length).map(b => `${b.name}(${b.requires.map(r => m.pricing.developmentProjects.find(x => x.id === r).name).join(" → ")})`).join(", ")}} 전략은 괄호 안의 개발이 끝나야 쓸 수 있고, 그 전에는 시장가로 팝니다. 시나리오에 개발 사업을 안 넣었으면 첫 달에 자동으로 시작합니다.

**선물 세트 규칙** (`pricing.json` `giftSet`, 시나리오 `player.giftSets`)
- 선물 포장 개발이 끝난 뒤, **선물 시즌**(설·어버이날·추석·연말)에만 온라인에 올라가고, **선물 목적 구매**(선물 태그 페르소나의 선물 필요도)에서만 경쟁 농가 선물 세트와 비교됩니다.
- 값은 일반 상품의 {{m.pricing.giftSet.priceMultiplier}}배, 선물 고객이 선물 세트에 두는 기준가도 {{m.pricing.giftSet.refMultiplier}}배입니다.
- **포장은 과일 품질을 올리지 않습니다.** 포장은 따로 **포장·선물 품격** 요인(`presentation`)입니다: 일반 택배 상자 {{c.factors.find(x => x.id === "presentation").baseline}}(기준), 고급 포장 {{m.pricing.giftSet.presentation}}. 선물을 사는 고객만 이 요인을 봅니다 (선물 전문 고객 가중 {{c.personas.find(x => x.id === "gift_buyer").weights.presentation.mean}}). 고급 포장은 디자인에 산지 이야기를 담아 {{Object.entries(m.pricing.giftSet.attributeBonus).map(([k, v]) => `${c.factors.find(x => x.id === k).name} +${v}`).join(", ")}}.
- **선물 상자는 {{n(m.pricing.giftSet.lotSize)}}개 단위로 인쇄 주문**합니다 (개당 {{won(m.pricing.giftSet.boxCost)}}, 한 번에 {{won(m.pricing.giftSet.lotSize * m.pricing.giftSet.boxCost)}}). 상자가 떨어지는 순간 다음 묶음을 주문하므로, 다 못 쓰면 상자가 남습니다. 포장재 지원사업 대상입니다.
- **포장 단계** (`giftSet.packages`, 시나리오 `player.giftPackage`): 기본은 위의 고급 포장입니다. {{Object.entries(m.pricing.giftSet.packages).map(([id, p]) => `**${p.name}**(\`${id}\`)은 ${p.requires?.length ? p.requires.map(q => m.pricing.developmentProjects.find(x => x.id === q).name).join(" → ") + "이 필요하고" : "개발 없이 첫 명절부터 쓸 수 있고"}, 포장 품격 ${p.presentation ?? m.pricing.giftSet.presentation}, 값 ${p.priceMultiplier ?? m.pricing.giftSet.priceMultiplier}배, 상자 ${n(p.lotSize ?? m.pricing.giftSet.lotSize)}개 단위 × ${won(p.boxCost ?? m.pricing.giftSet.boxCost)}입니다`).join(". ")}}. {{m.pricing.giftSet.retail.filter(r => r.packages.length).map(r => c.sellerTypes.find(x => x.id === r.buyer).buyer.name).join("·")}}은 고급 포장만 받습니다. 기업 주문은 브랜드가 있어야 받습니다.
- **상자 값**: 인쇄 주문할 때 현금이 나가고, 경영비(포장비)는 **쓴 상자만큼** 잡습니다. 남은 상자는 다음 시즌에 쓸 재고입니다.
- 첫 시즌을 준비하는 총비용은 개발 {{won(m.pricing.developmentProjects.filter(x => !x.tiers).reduce((a, x) => a + x.cost, 0))}} + 상자 {{won(m.pricing.giftSet.lotSize * m.pricing.giftSet.boxCost)}} = **{{won(m.pricing.developmentProjects.filter(x => !x.tiers).reduce((a, x) => a + x.cost, 0) + m.pricing.giftSet.lotSize * m.pricing.giftSet.boxCost)}}**입니다. 납품하려면 아래 상담 준비물(업체 소개서 등)이 더 듭니다.
- **설 선물과 저장고**: 반시 제철은 10~11월이라 설(1월)에 팔려면 저장해야 합니다. 저온저장고({{storageDays(eq("cold_storage"), crop("bansi"))}}일)로는 설까지 못 버티고, CA 저장고({{storageDays(eq("ca_storage"), crop("bansi"))}}일)가 있어야 합니다. `giftSets[].reserveUnits`만큼은 다음 선물 시즌까지 공판장·일반 상품으로 풀지 않고 선물 세트용으로 남깁니다.

**명절 예약 판매** (`giftSet.preorder`, 시나리오 `giftSets[].preorder`)
- 선물 시즌 첫날이 **출하일**입니다. 그 {{m.pricing.giftSet.preorder.leadDays}}일 전(실제 약 한 달)부터 예약을 받습니다. 예약가는 선물 세트 값에서 {{pct(m.pricing.giftSet.preorder.discount)}} 할인합니다.
- 선물 고객 수요의 {{pct(m.pricing.giftSet.preorder.demandShare)}}는 예약 기간으로 앞당겨 생기고, 그만큼 시즌 당일 수요가 줄어듭니다. **예약을 안 받으면 앞당겨진 수요는 경쟁 농가로 갑니다.**
- 예약은 출하일까지 버틸 재고(그 전에 상할 물량과 이미 받은 예약 제외)만큼만 받습니다. 예약분은 공판장·일반 상품으로 풀지 않습니다.
- 매출·포장·택배비는 **출하일**에 잡습니다. 출하일에 재고가 모자라면 예약을 취소하고, 그 고객은 떠나며 브랜드 신뢰가 깎입니다.
- 출하일은 명절 택배 물량이 몰리는 날이라 사고 확률도 높습니다 (05장).

**기업·단체 선물 주문** (`giftSet.corporate`, 시나리오 `player.giftCorporate`)
- {{m.pricing.giftSet.corporate.events.map(id => c.calendar.events.find(e => e.id === id).name).join(", ")}} 첫날 {{m.pricing.giftSet.corporate.leadDays}}일 전에 주문이 들어옵니다. 시즌마다 주문 수는 평균 {{m.pricing.giftSet.corporate.ordersBase}}건 + 단골 고객 100명당 {{m.pricing.giftSet.corporate.ordersPerHundredLoyal}}건, 한 건에 {{m.pricing.giftSet.corporate.minSets}}~{{m.pricing.giftSet.corporate.maxSets}}세트입니다.
- 주문 수에는 브랜드 신뢰가 조금 들어갑니다 (× (1 + {{c.channels.channels.find(x => x.id === "corporate").brandWeight}} × 브랜드 신뢰)).
- 주문 수에는 포장도 들어갑니다 (× (1 + {{m.pricing.giftSet.corporate.presentationWeight}} × (포장 품격 − 기준)), 담당자가 견적을 비교할 때 상자를 봄).
- 값은 선물 세트의 {{pct(1 - m.pricing.giftSet.corporate.discount)}}(대량 할인 {{pct(m.pricing.giftSet.corporate.discount)}})이고, **받는 사람마다 택배로 보내는 비용은 농가가 냅니다**. 대금은 {{m.pricing.giftSet.corporate.settlementDays}}일 뒤.
- 그 명절까지 버틸 재고가 없으면 주문을 못 받습니다. 다 보내면 {{pct(m.pricing.giftSet.corporate.repeatRate)}} 확률로 다음 해 같은 명절에 다시 주문합니다. 못 채우면 브랜드 신뢰가 깎입니다.

**선물 세트 납품 (백화점·마트)** (`giftSet.retail`, 시나리오 `player.giftRetail`)

{{table(["업체", "매장 값 (온라인 선물 세트 대비)", "수수료", "농가가 받는 값", "시즌당 발주", "반품", "발주 시점", "과일 품질 기준", "포장 기준 · 기대", "필요한 개발"], m.pricing.giftSet.retail.map(r => { const b = c.sellerTypes.find(x => x.id === r.buyer).buyer; return [b.name, `× ${r.priceIndex}`, pct(r.commission), `× ${f(r.priceIndex * (1 - r.commission), 2)}`, `${r.setsPerSeason}세트`, pct(r.returnRate), `${r.leadDays}일 전`, b.minQuality, `${r.minPresentation} · ${r.expectedPresentation}`, r.requires.map(q => m.pricing.developmentProjects.find(x => x.id === q).name).join(" → ")]; }))}}

- 선물 시즌 첫날 며칠 전에 발주가 옵니다. 그날까지 버틸 재고(예약·다른 발주 제외) 안에서 수량을 정하고, 그만큼 묶어 둡니다. 납품은 시즌 첫날입니다.
- **특약매입**: 안 팔린 세트는 반품됩니다. 농산물이라 되팔 수 없어 폐기하고, 그만큼 돈을 못 받습니다. 대금은 {{c.sellerTypes.find(x => x.id === "department_store").buyer.settlementDays}}일(백화점) 뒤에 들어옵니다.
- **발주량과 납품가는 바이어가 정합니다.** 발주량 = 시즌당 발주 × 신뢰 배수(04장 바이어 계정). 납품가 = 소매 기준가 × 선물 세트 가치({{m.pricing.giftSet.refMultiplier}}) × 업체 가격대 × (1 + 물량·신뢰 협상 + 정보 수준 협상). 내 온라인 가격이나 브랜드 배수와는 무관합니다.
- **브랜드는 매장 판매율에 들어갑니다.** 매장 판매율 = (1 − 반품률) + {{c.channels.channels.find(x => x.id === "giftRetail").brandWeight}} × {{c.channels.account.giftSellThrough.brandSlope}} × (브랜드 신뢰 − {{c.channels.account.giftSellThrough.brandRef}}) − {{c.channels.account.giftSellThrough.priceElasticity}} × (납품가 ÷ 바이어 기준가 − 1) + {{c.channels.account.giftSellThrough.presentationSlope}} × (포장 품격 − 업체 기대 포장), {{pct(c.channels.account.giftSellThrough.min)}}~{{pct(c.channels.account.giftSellThrough.max)}}. 안 팔린 만큼 반품되고, 판매율이 기대보다 높으면 신뢰가 올라 다음 발주가 늘어납니다.
- 납품을 못 채우면 신뢰가 깎이고, 바닥이면 거래가 끊깁니다.
- 선물 상자를 쓰고, 물류·검품비(세트당 {{won(c.sellerTypes.find(x => x.id === "department_store").buyer.logisticsPerUnit)}}, 백화점)가 듭니다. 택배비·온라인 수수료는 없습니다.
- **입점 심사는 둘로 봅니다**: 과일 품질 ≥ 업체 기준, 포장 품격 ≥ 납품 조건. 포장으로 과일 품질 기준을 넘을 수 없습니다. 예시 농장(과일 품질 {{exS.player.attributes.quality}})의 고급 포장 선물 세트를 받는 곳: {{m.pricing.giftSet.retail.filter(r => exS.player.attributes.quality >= c.sellerTypes.find(x => x.id === r.buyer).buyer.minQuality - 1e-9 && m.pricing.giftSet.presentation >= r.minPresentation - 1e-9).map(r => c.sellerTypes.find(x => x.id === r.buyer).buyer.name).join(", ") || "없음"}}.

**바이어 상담** (`giftSet.retail[].meeting`, `giftSet.corporate.meeting`)

백화점·마트 납품은 **상담해서 계약해야** 발주가 옵니다. 상담 기간은 선물 시즌 첫날(납품일) 기준으로 정해져 있고, 마감을 넘기면 그 명절은 놓칩니다. 포장 개발이 끝나야 샘플을 들고 상담할 수 있으므로, **개발을 언제 시작하느냐**가 첫 명절을 잡느냐를 가릅니다.

{{table(["업체", "상담 기간 (납품일 기준)", "한 번에 드는 것", "크게 보는 것", "통과 점수"], m.pricing.giftSet.retail.filter(r => r.meeting).map(r => { const M = r.meeting; const b = c.sellerTypes.find(x => x.id === r.buyer).buyer; const top = Object.entries(M.weights).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => ({ quality: "과일 품질", presentation: "포장", price: "가격 근거", brand: "브랜드", track: "납품 실적", materials: "소개 자료" })[k]).join("·"); return [b.name, `${M.opensDays}일 전 ~ ${M.deadlineDays}일 전 (실제 약 ${n(M.opensDays / cal.daysPerMonth)}~${n(M.deadlineDays / cal.daysPerMonth)}달 전)`, `${M.hours}시간, ${won(M.cost)}, 샘플 ${M.sampleSets}세트`, top, M.passScore]; }))}}

- **점수** = 과일 품질 여유(내 품질 − 업체 기준) + 포장 여유(내 포장 − 업체 기대) + 가격 근거(정보 수준 협상) + 브랜드(신뢰 − 0.3) + 납품 실적(다 채운 납품 시즌 수 ÷ 4, 최대 1), 업체마다 가중을 곱해 더합니다. 통과 확률 = 1 ÷ (1 + exp(−(점수 − 통과 점수) ÷ 폭)).
- 상담할 자격(사업 단계, 과일 품질 기준, 포장 기준, 필요한 개발)이 안 되면 상담 자체를 못 합니다. 떨어지면 {{m.pricing.giftSet.retail[0].meeting.retryDays}}일 뒤 다시 상담하고, **가장 아쉬운 항목**(점수가 가장 낮은 항목)이 기록에 남습니다.
- 한 번 계약하면 거래가 끊길 때(바이어 계정 신뢰 바닥)까지 이어집니다. 끊기면 다시 상담해야 합니다.
- 비용(출장·자료 + 샘플 세트 값)은 경영비 광고·판촉비에, 시간은 가족 노동에 잡힙니다.
- **기업 주문은 견적 경쟁**입니다. 선물 시즌 {{m.pricing.giftSet.corporate.leadDays}}일 전에 견적 요청이 오고, 견적마다 상담 점수로 수주합니다. 비교 대상은 다른 업체 선물 세트(과일 품질 {{m.pricing.giftSet.corporate.meeting.rivalQuality}}, 포장 {{m.pricing.giftSet.corporate.meeting.rivalPresentation}})입니다. 견적 한 번에 {{m.pricing.giftSet.corporate.meeting.hours}}시간, {{won(m.pricing.giftSet.corporate.meeting.cost)}}, 샘플 {{m.pricing.giftSet.corporate.meeting.sampleSets}}세트. 작년에 만족한 회사의 재주문은 상담 없이 받습니다.

**상담 준비물** (`developmentProjects[]`의 `tiers`, 상담 `meeting.requires`·`meeting.materials`)

바이어는 상담 전에 **업체 소개서·상품 소개서**를 보고, 기업 담당자는 **랜딩페이지**를 찾아봅니다. 준비물은 개발 사업처럼 한 번 만들어 두고, **제작 방식**(직접·프리랜서·대행)에 따라 비용·가족 노동·완성도가 다릅니다. 업체마다 **자격**(없으면 상담 못 함)과 **점수**(완성도 평균)로 보는 준비물이 다릅니다. 납품할 업체가 자격으로 요구하는 준비물을 시나리오에 안 넣었으면 첫 달에 기본 방식으로 만듭니다.

{{T.prep()}}

- 점수의 "소개 자료" 항 = 가중 × (점수로 보는 준비물 완성도 평균 − 0.5). 없는 준비물은 0으로 셉니다.
- **랜딩페이지**가 있으면 기업 견적 요청이 × (1 + {{m.pricing.giftSet.corporate.inboundBoost}} × 완성도) 늘어납니다 (찾아오는 문의). 월 유지비(호스팅·도메인)는 구독비로 잡습니다.
- 제작비·기간은 해마다 견적 편차가 있습니다 (`variation.json`). 직접 만들면 돈은 안 들지만 가족 노동이 제작 기간에 나눠 들어갑니다.
- 제작비 근거: `docs/plans/buyer-research.md` (회사소개서 대행 장당 3만 5천 원부터, 프리랜서 홈페이지 평균 약 70만 원, 랜딩페이지 대행 50~200만 원). 완성도와 가족 노동은 추정입니다.
- 준비물을 더 좋게 만들면 기업 견적이 늘지만, 지금 기업 선물 단가(선물 세트의 {{pct(1 - m.pricing.giftSet.corporate.discount)}}, 받는 사람별 택배비 농가 부담)로는 **세트를 더 보낼수록 덜 남습니다** (`DESIGN.md` 10-25). 견적에 원가를 넣어 손해 주문을 거절하는 판단이 아직 없습니다.

## 예시 계산

### 2년 뒤 예시 농장의 고객

{{(() => { const cs = exR.customers; const by = {}; for (const cu of cs) by[cu.stage] = (by[cu.stage] ?? 0) + 1; const spend = {}; for (const cu of cs) spend[cu.stage] = (spend[cu.stage] ?? 0) + cu.spend; return table(["퍼널 단계", "고객 수", "누적 구매액", "1인당"], m.funnel.stages.map(s => [s.name, n(by[s.id] ?? 0), man(spend[s.id] ?? 0), by[s.id] ? won((spend[s.id] ?? 0) / by[s.id]) : "—"])); })()}}

{{(() => { const cs = exR.customers.filter(cu => cu.orders > 0); const rep = cs.filter(cu => cu.orders >= 2); const tot = cs.reduce((a, cu) => a + cu.spend, 0); const repSpend = rep.reduce((a, cu) => a + cu.spend, 0); const joins = {}; for (const cu of exR.customers) for (const k of cu.crm) joins[k] = (joins[k] ?? 0) + 1; return [
`- 이탈 고객 대부분은 관심 단계에서 한 번도 사지 않고 ${m.funnel.rules.churnAfterDays}일이 지난 사람입니다.`,
`- 한 번 이상 산 고객 ${n(cs.length)}명 중 두 번 이상 산 고객 ${n(rep.length)}명 (${pct(rep.length / cs.length)}). 이들이 온라인 매출의 **${pct(repSpend / tot)}** 를 냈습니다.`,
`- 고객 관리 채널 가입: ${eco.crm.channels.map(ch => `${ch.name} ${n(joins[ch.id] ?? 0)}명`).join(", ")}`,
`- 브랜드 신뢰: 시작 ${m.pricing.brandEquity.initial} → 1년 차 말 ${f(Y1.equityEnd)} → 2년 차 말 ${f(Y2.equityEnd)}`,
].join("\n"); })()}}

### 설날 시즌, 명절 선물 구매자가 내 반시를 볼 때 (선물 브랜드 vs 시장가)

{{(() => { const ev = c.calendar.events.find(e => e.id === "seollal"); const price = crop("bansi").basePrice * eco.outOfSeasonPriceMultiplier; const eqv = 0.6; const sur = []; const rows = [["market", price], ["gift", price * brand("gift").priceIndex]].map(([bid, pr]) => { const b = brand(bid); const attrs = {}; for (const fa of c.factors) attrs[fa.id] = exS.player.attributes[fa.id] ?? fa.baseline; const productBonus = {}; for (const [k, v] of Object.entries(b.attributeBonus)) productBonus[k] = v * eqv; const st = m.funnel.stages.find(s => s.id === "repeat"); const x = explainBuy("gift_buyer", "bansi", pr, { attrs, productBonus, ref: price, ctx: { trustPenalty: st.trustPenalty, priceSensitivityMultiplier: st.priceSensitivityMultiplier * ev.priceSensitivityMultiplier * (1 - b.loyalty), relation: 0.3, budgetMultiplier: ev.budgetMultiplier, brandBoost: (b.eventBonus.gift ?? 0) * eqv } }); sur.push(x.surplus); return [b.name, won(pr), f(x.score, 3), won(x.wtp), won(x.surplus)]; }); return [
`조건: 재구매 단계, 관계 0.3, 브랜드 신뢰 ${eqv}, 제철 외 기준가 ${won(price)} (반시 ${won(crop("bansi").basePrice)} × ${eco.outOfSeasonPriceMultiplier}). 설날 이벤트: 예산 × ${ev.budgetMultiplier}, 가격 민감도 × ${ev.priceSensitivityMultiplier}.`,
"",
table(["브랜드", "판매가", "점수", "지불의사", "이득"], rows),
"",
`선물 브랜드는 ${pct(brand("gift").priceIndex - 1)} 비싸게 받고, 상품 가산(품질·원산지, 과일 값은 그대로), 이벤트 점수(${brand("gift").eventBonus.gift} × ${eqv}), 단골 가격 민감도 감소(${pct(brand("gift").loyalty)})가 붙습니다. 이 상황에서 고객의 이득은 시장가보다 ${sur[1] > sur[0] ? "큽니다" : "작습니다"}. 대신 평소에는 비싼 값 때문에 신규 고객이 덜 들어옵니다 (06장 표에서 온라인 판매량이 가장 적음). 선물 브랜드가 값을 하려면 **명절에 팔 물건**(저장 반시, 선물 세트)이 있어야 합니다.`,
].join("\n"); })()}}

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `economy.json` `crm.channels[]` | 위 표 | 가입률, 관계, 이탈 유예, 가격 민감도, 항상 노출 |
| `economy.json` `crm.repeatRelation` · `relationDecayPerDay` | {{eco.crm.repeatRelation}} · {{eco.crm.relationDecayPerDay}} | 관계 증가·감소 |
| `funnel.json` `rules` | 재구매 {{m.funnel.rules.repeatAfterOrders}}회, 추천 {{m.funnel.rules.advocateAfterOrders}}회, 이탈 {{m.funnel.rules.churnAfterDays}}일 | 퍼널 이동 |
| `personas.json` `followPropensity` · `reviewPropensity` · `relationWeight` | 페르소나별 | 가입·리뷰 성향, 관계 중요도 |
| `calendar.json` `events[]` | 위 표 | 시즌 이벤트 |
| `pricing.json` `brandStrategies[]` · `brandEquity` | 위 표 | 브랜드 전략, 신뢰, 필요한 개발 (`requires`) |
| `pricing.json` `developmentProjects[]` | 위 표 | 브랜드·포장 개발 비용·기간·선행 사업 |
| `pricing.json` `giftSet` | 값 × {{m.pricing.giftSet.priceMultiplier}}, 상자 {{n(m.pricing.giftSet.lotSize)}}개 × {{won(m.pricing.giftSet.boxCost)}} | 선물 세트 가격·기준가·상자 주문 단위 |
| `pricing.json` `giftSet.preorder` | {{m.pricing.giftSet.preorder.leadDays}}일 전, {{pct(m.pricing.giftSet.preorder.discount)}} 할인, 수요 {{pct(m.pricing.giftSet.preorder.demandShare)}} | 명절 예약 기간·할인·앞당겨지는 수요 |

## 선택과 손익

- **고객 관리 채널을 일찍 열면** (인스타그램은 개인 단계부터) 첫해 고객을 붙잡아 둘 수 있습니다. 비용은 없지만, 게임에서는 게시물 작성 시간(가족 노동)을 붙일 예정입니다.
- **브랜드 전략은 품질과 맞아야** 합니다. 예시 농장(품질 {{exS.player.attributes.quality}})이 프리미엄·선물을 고르면 권장 품질({{brand("premium").minQuality}})에 못 미쳐, 비싸게 받고 실망시키는 쪽으로 기웁니다 (06장 표에서 브랜드 신뢰가 0.6~0.7로 떨어짐).
- **선물 세트**는 첫해에 개발비·상자값 {{man(m.pricing.developmentProjects.filter(x => !x.tiers).reduce((a, x) => a + x.cost, 0) + m.pricing.giftSet.lotSize * m.pricing.giftSet.boxCost)}}이 먼저 나갑니다. 청도 복숭아는 7월, 반시는 10월에 수확이 몰려(aT 2024) 명절에 쓸 물량이 적으므로, **과일 품질에 맞는 포장과 판로**가 결과를 가릅니다. 3년 합계 농업소득, 선물 세트 없을 때 대비:

{{(() => { const none = (s) => { s.player.giftSets = []; s.player.projects = []; s.player.giftRetail = []; s.player.giftCorporate = false; }; const inc = (r) => summary(r.days).income; const d = {}; const rows = []; for (const q of [exS.player.attributes.quality, 0.8]) { const set = (s) => { s.years = 3; s.player.attributes.quality = q; }; const base = inc(run("orchard-gift", s => { set(s); none(s); }, `gift:none:${q}`)); const row = [`과일 품질 ${q}`]; for (const [k, name] of [["premium", "orchard-gift"], ["basic", "orchard-gift-basic"]]) { const r = run(name, set, `${name}:${q}`); d[`${k}:${q}`] = inc(r) - base; row.push(`${man(inc(r) - base)} (납품 ${n(sum(r.days, x => x.gift.retailDelivered))}세트, 반품 ${n(sum(r.days, x => x.gift.retailReturned))})`); } rows.push(row); } const lo = exS.player.attributes.quality; const pick = (q) => d[`premium:${q}`] >= d[`basic:${q}`] ? "고급 포장" : "간이 포장"; return table(["", "고급 포장 + 동네·대형마트·백화점·기업", "간이 포장 + 동네·대형마트 (개발 없음)"], rows) + "\n\n  " + `과일 품질 ${lo}인 예시 농장에는 ${pick(lo)}이, 0.8인 농장에는 ${pick(0.8)}이 더 남았습니다.` + (pick(lo) !== pick(0.8) ? ` 과일 품질이 대형마트·백화점 기준에 못 미치면 고급 포장을 해도 그 판로가 열리지 않기 때문입니다. 품질 기준을 넘는 농장은 고급 포장으로 대형마트·백화점 반품을 줄입니다.` : "") + " 고급 포장 쪽에는 바이어 상담 비용(백화점 출장·샘플, 기업 견적 샘플)이 들어 있습니다. 시드 42 결과이고, 세 시드는 `DESIGN.md` 10-25."; })()}}

  개발비를 지원사업으로 받으면 그만큼 일찍 남습니다.
- **명절 예약**은 선물 세트를 50~70% 더 팔고(특히 설), 고객 이탈이 조금 줄지만, {{pct(m.pricing.giftSet.preorder.discount)}} 할인과 상자 추가 주문 때문에 3년 농업소득은 비슷합니다 (`DESIGN.md` 10-11). 물량·고객을 늘리는 선택이지 마진을 늘리는 선택은 아닙니다.
- **선물 세트 납품**은 매출(조수입)을 크게 늘리지만 농업소득은 거의 그대로입니다 (`DESIGN.md` 10-12). 선물 시즌에 쓸 수 있는 재고가 한정돼 있어서, 납품한 만큼 온라인 선물 세트(더 비싸게 받는 판로)가 줄어듭니다. 생산을 늘려도 남는 물량은 제철(10~11월)에 몰리고 선물 시즌과 시기가 어긋납니다. 납품이 이득이 되려면 **선물 시즌에 남는 재고**, 곧 저장 물량이 있어야 합니다.
- **판로는 명절 물량이 남을 때 여는 것입니다.** 백화점·마트 납품과 기업 주문은 온라인 선물 세트와 같은 재고를 나눠 쓰고, 수수료·할인·배송비만큼 덜 받습니다 (`DESIGN.md` 10-12, 10-14). 다만 온라인 선물 고객은 한정돼 있어 저장 물량이 남는 농장에서는 판로를 넓히는 쪽이 낫습니다 (위 표).
- **산지 스토리**는 원산지를 중시하는 페르소나(특산물 마니아, 건강식)와 축제 이벤트에 강하고 광고 효과가 커서, 품질이 평범한 농가에 맞는 전략입니다.

## 확인 상태

- 관계·채널·이벤트·브랜드 수치는 모두 **게임 밸런스용 추정치**입니다.
- 이벤트 시기(설·추석·청도반시축제 등)는 실제 일정 기준이며, 수요 배수는 추정치입니다.
