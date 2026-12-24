# 05. 온라인 판매 시작

## 현실에서는

스마트스토어 같은 오픈마켓에서 팔려면 사업자등록 → 구매안전서비스 이용 확인 → **통신판매업 신고**를 거칩니다. 팔기 시작해도 처음에는 아무도 내 가게를 모릅니다. 광고와 홍보로 사람들을 데려와야 하고, 데려온 사람 중 일부만 사며, 산 사람 중 일부만 다시 삽니다. 농산물 직거래에서 흔한 실수는 **수확이 없는 달에 광고를 해서** 데려온 손님을 품절로 놓치는 것입니다.

## 게임 규칙

### 고객 풀: 인구의 1/1000

- 18개 시도의 2025년 인구 × {{m.regions.scale}} = **잠재 고객 약 {{n(exR.pool.potential.flat().reduce((a, b) => a + b, 0))}}명**. 시도마다 페르소나 비율대로 나눕니다.
- 잠재 고객은 나를 모릅니다. 이들의 수요는 경쟁 상품(마트, 도매 셀러, 다른 농가)이 가져갑니다.
- 광고·홍보·추천으로 나를 알게 된 사람만 **개인 고객**으로 생겨 나와 경쟁 상품 중에서 고릅니다.

{{T.personas()}}

### 광고 한 번의 계산

```
도달 인원      = 예산 ÷ 단가 × (과금 방식에 따라)          고정: 횟수 × 회당 도달, CPM: 노출 수, CPC: 클릭 수 ÷ 클릭률
지역·페르소나 몫 = 잠재 고객 수 × 그 페르소나의 채널 반응도로 나눔
기대 구매자    = 몫 × 클릭률 × 전환율 × 사업 단계 신뢰 배수 × 브랜드 광고 효과 × 거리 효율 × 남은 잠재 고객 비율
관심 고객      = 기대 구매자 ÷ {{m.ads.interestToPurchase}}   (구매자는 관심 고객 중 일부)
```
- **거리 효율** = 1 ÷ (1 + 채널 거리 민감도 × 거리 ÷ {{m.ads.distance.halfEfficiencyKm}}km) × 배송일 감점 × 추가 운임 감점. 멀수록 광고가 덜 먹힙니다.
- **남은 잠재 고객 비율**: 같은 지역·페르소나에 광고를 계속하면 이미 나를 아는 사람이 늘어 효율이 떨어집니다.
- 기대값에 평균 1의 무작위 가중치(표준편차 {{m.ads.randomWeight.sd}})를 곱하고 정수로 자릅니다 (확률적 반올림).
- 관심 고객은 캠페인 기간(채널마다 1~14일)에 나눠 도착합니다. 그중 "바로 구매" 몫은 도착한 날 내 재고에서 가장 끌리는 상품을 하나 삽니다. **재고가 없으면 놓친 주문**으로 셉니다.

{{T.ads()}}

### 구매 판단

나를 아는 고객은 매일 품목군(과일·채소 등)마다 **필요도**가 쌓입니다. 1 이상이 되면 온라인이나 로컬 중 하나를 골라(온라인 선호 확률) 그날 보이는 상품 중 하나를 **확률로** 고릅니다 (로짓, DESIGN 10-32). 값 대비 이득이 클수록, 노출이 클수록 고를 확률이 큽니다. "사지 않음"도 선택지이고, 이득이 0인 상품과 같은 무게입니다. 사지 않으면 필요도가 남아 다음 날 다시 고릅니다.

```
고를 무게 = 노출 × exp(이득 ÷ (온도 {{c.economy.choice.temperature}} × 기준가)),  사지 않음 무게 {{c.economy.choice.noBuyWeight}}
```

나를 모르는 수요(경쟁 상품 시장)도 같은 식으로 나눕니다. 그날 경쟁 상품 재고 중 나를 아는 고객 몫(고객 수 비율)은 먼저 떼어 두어, 나를 아는 고객도 경쟁 상품과 비교합니다.

```
상품 항   = 관계 − 퍼널 신뢰 감점 + 브랜드 이벤트 점수 + Σ 가중치 × (상품 전체 요인 − 기준값) + Σ 가중치 × 상품 가산(브랜드·선물 디자인)
원물 항   = Σ 가중치 × (과일 요인 − 기준값)          (품질·신선도·원산지)
포장 항   = Σ 가중치 × (포장 요인 − 기준값)          (포장·선물 품격)
지불의사 = 작물 선호 × (과일 기준가 × (1 + 상품 항 + 원물 항) + 포장 몫 × (1 + 상품 항 + 포장 항))
이득     = 지불의사 − 가격 민감도 × 퍼널 배수 × (판매가 + 택배비 + 지역 추가 운임 + 손실 회피 × 지난번보다 오른 금액)
```
- 결정 요인과 붙는 곳: {{c.factors.map(x => `${x.name} (기준 ${x.baseline}, ${({ raw: "원물", package: "포장", listing: "상품 전체" })[x.scope]})`).join(", ")}}. 멀리 사는 고객일수록 배송일만큼 신선도가 깎입니다.
- **원물과 상품을 나눕니다.** 일반 상품은 포장 몫이 0이라 포장 품격이 값에 안 들어갑니다. 선물 세트는 과일 기준가 위에 포장 몫(과일 기준가 × (선물 배수 − 1))이 얹히고, 과일 요인의 가산은 과일 값에만, 포장 품격은 포장 몫에만 붙습니다. 브랜드 전략·선물 디자인의 가산은 과일 요인 값을 바꾸지 않고 **상품 가산**으로 들어가므로, 받은 과일의 만족도와 유통업체 입점 심사는 과일 그대로 봅니다 (`DESIGN.md` 10-26).
- 판매가 + 택배비가 고객 예산을 넘으면 사지 않습니다.
- 기준가는 시세를 따라가는 소매 기준가에 고객이 기억하는 지난번 가격을 섞은 값입니다 (06장).
- 같은 이득이면 작은 무작위 값으로 갈립니다.

### 퍼널

| 단계 | 언제 | 신뢰 감점 | 가격 민감도 배수 |
|---|---|---|---|
{{m.funnel.stages.map(x => `| ${x.name} | ${({ interested: "광고·추천으로 처음 알게 됨", customer: "처음 산 뒤", repeat: `${m.funnel.rules.repeatAfterOrders}번 이상 산 뒤`, advocate: `${m.funnel.rules.advocateAfterOrders}번 이상, 만족도 ${m.funnel.rules.advocateMinSatisfaction} 이상`, churned: `${m.funnel.rules.churnAfterDays}일 넘게 안 사거나, 만족도 ${m.funnel.rules.churnOnSatisfactionBelow} 미만` })[x.id]} | ${x.trustPenalty} | × ${x.priceSensitivityMultiplier} |`).join("\n")}}

### 택배비와 포장비

상자 하나를 보낼 때 드는 돈은 **택배비 + 포장비**입니다. 고객이 내는 배송비({{won(exS.player.customerShippingFee)}})와 별개로 농가가 택배사·자재상에 냅니다.

```
택배비 = 계약 기본 단가(전월 물량) + 크기·무게 등급 할증 + 지역 추가 운임(제주 {{won(m.regions.regions.find(r => r.id === "jeju").extraShipping)}})
포장비 = 상자({{c.economy.parcel.methods[0].boxBase}} + {{c.economy.parcel.methods[0].boxPerKg}}원 × kg, 5kg 넘는 부분은 kg당 {{c.economy.parcel.methods[0].boxPerKgAbove5}}원) + 완충재(무른 작물 난좌 {{c.economy.parcel.methods[0].cushionFragile}}원) [+ 보냉: 스티로폼 상자, 아이스팩 {{c.economy.parcel.methods[1].icePacks}}개 × {{c.economy.parcel.icePackCost}}원]
```
- **계약 단가**는 전월에 보낸 상자 수로 정해집니다: {{c.economy.parcel.volumeRates.map(r => `${r.minMonthlyBoxes}상자 이상 ${won(r.base)}`).join(", ")}}. 갓 시작한 농가는 비싸고, 물량이 늘면 내려갑니다. 비수기에 물량이 줄면 다음 달 단가가 다시 오릅니다.
- **등급**: {{c.economy.parcel.sizeTiers.map(x => `${x.name}(${x.maxCm}cm·${x.maxKg}kg 이하, +${won(x.surcharge)})`).join(", ")}}. 세 변 합과 무게 중 하나라도 넘으면 위 등급입니다.
- **포장 방식** (`sales.parcelPacking`): 일반(basic), 보냉(cold: 배송 중 노화 × {{c.economy.parcel.methods[1].transitAging}}, 파손 × {{c.economy.parcel.methods[1].damageMultiplier}}), auto(그달 기온 {{c.economy.parcel.autoColdAboveC}}℃ 이상이고 상온 보관 {{c.economy.parcel.autoColdMaxShelfDays}}일 이하인 작물만 보냉). 보냉 포장은 무거워져 등급이 올라가기도 합니다. 5kg 과일 상자는 포장재 무게를 더하면 5kg을 넘어 **중형**이 됩니다. 4.5kg으로 담으면 소형에 들어갑니다 (복숭아).

- **상품 무게 선택** (`sales.onlinePackKg`, 작물별): 온라인 상자를 수확 단위보다 작게 담을 수 있습니다 (예: 반시 5kg → 4.5kg). 값과 고객의 기준가는 무게 비율만큼 줄고, 고객이 내는 배송비는 그대로라 kg당 부담은 늘어납니다. 수확 단위를 열어 나눠 담고, 남은 양은 다음 주문에 씁니다 (이틀이 지나면 버림).
  - 반시 5kg 상자는 포장재까지 {{f(parcelQuoteOf("bansi", 5).kg, 1)}}kg이라 {{parcelQuoteOf("bansi", 5).tier.name}}({{won(parcelQuoteOf("bansi", 5).shipping)}})이고, 4.5kg으로 담으면 {{f(parcelQuoteOf("bansi", 4.5).kg, 1)}}kg이라 {{parcelQuoteOf("bansi", 4.5).tier.name}}({{won(parcelQuoteOf("bansi", 4.5).shipping)}})입니다 (전월 100상자 기준).

전월 100상자 기준 한 상자 비용:

{{T.parcel(100)}}

- **만족도**는 상자를 **받은 뒤** 매깁니다.
  - 기본 = 0.5 + (품질 − 0.5) + 0.5 × (상품 정보의 신선도 − 0.5) + 0.5 × 이득 ÷ 기준가 (0~1로 자름). 싸게 잘 산 고객이 만족합니다.
  - **배송 중 신선도**: 상자는 상온 택배로 지역 배송 일수(실제 일, 대부분 1일, 호남·강원 2일, 제주 3일)만큼 그달 기온 속도로 상합니다 (택배 노화 배수 {{eco.parcelTransitAging}}).
  - 받은 신선도가 상품 정보보다 낮으면 그 차이 × {{eco.arrivalGapWeight}}만큼 만족도에서 뺍니다. 기대보다 못한 만큼 실망합니다.
  - **상해서 도착하면 만족도 0**, 전액 환불(경영비 "배송 사고 환불")입니다. 만족도 {{m.funnel.rules.churnOnSatisfactionBelow}} 미만이라 그 고객은 이탈하고, 평점과 브랜드 신뢰가 깎여 다른 고객의 재구매에도 영향을 줍니다.
  - **택배 사고 (무작위)**: 주문마다 사고 확률 = {{pct(eco.parcelAccidents.rate, 1)}} × 배송 일수 (명절 물량 폭주 {{eco.parcelAccidents.peakEvents.map(id => c.calendar.events.find(e => e.id === id).name).join("·")}} 기간에는 × {{eco.parcelAccidents.peakMultiplier}}).
    - 사고 중 **파손**(눌림·터짐) 비율 = {{pct(eco.parcelAccidents.damageShare)}} × 작물 파손 위험 (복숭아 {{crop("peach").parcelFragility}}, 딸기 {{crop("strawberry").parcelFragility}}, 반시 {{crop("bansi").parcelFragility}}, 쌀 {{crop("rice").parcelFragility}}). 가치 × {{eco.parcelAccidents.damagedValue}}로 도착하고 전액 환불합니다. 만족도가 크게 떨어져 대개 이탈합니다.
    - 나머지는 **지연**: 1~{{eco.parcelAccidents.maxExtraDays}}일 더 걸려 그만큼 더 상합니다. 여름 무른 과일은 지연만으로 상해서 도착할 수 있습니다.
    - 예시 농장 2년 차: 온라인 주문 {{n(Y2.arrival.orders)}}건 중 지연 {{n(Y2.arrival.delayed)}}건, 파손 {{n(Y2.arrival.damaged)}}건, 상해서 도착 {{n(Y2.arrival.spoiled)}}건, 환불 {{man(Y2.cost("refunds"))}}.
  - 택배 주문은 **가장 싱싱한 상자부터** 보내고, 그날 딴 물량은 당일 포장·발송한다고 봅니다. 오래된 상자는 직매장·공판장으로 갑니다.
- 8월 복숭아(상온 20℃ 기준 {{crop("peach").shelfLifeDays}}일)를 그날 따서 보내면: 1일 지역 도착 가치 {{f(arrivalValue(crop("peach"), 8, 1), 2)}}, 2일 {{f(arrivalValue(crop("peach"), 8, 2), 2)}}, 제주 3일 {{f(arrivalValue(crop("peach"), 8, 3), 2)}}. 여름 과일을 먼 곳에 보내려면 예냉·아이스팩(배수를 낮춤)이 필요합니다.
- 리뷰를 남길 확률은 페르소나마다 다르고, 남긴 만족도가 평점 요인에 평균으로 반영됩니다.
- 추천 단계 고객은 하루 {{pct(m.funnel.rules.referralPerAdvocateDay)}} 확률로 같은 지역·페르소나의 잠재 고객 한 명을 데려옵니다.

### 온라인 판매 비용 (단위당)

| 항목 | 값 | 누가 |
|---|---|---|
| 오픈마켓 수수료 + 결제 수수료 | {{pct(eco.platformFeeRate, 1)}} + {{pct(eco.paymentFeeRate, 1)}} (결제액 기준) | 판매자 |
| 포장재 | {{won(eco.packagingCostPerUnit)}} (+ 브랜드 추가 포장비) | 판매자 |
| 택배비 | {{won(eco.shippingCostPerUnit)}} (+ 제주 등 추가 운임) | 판매자가 내고 |
| 고객 부담 택배비 | {{won(exS.player.customerShippingFee)}} | 고객이 결제액에 포함해 냄 |
| 정산 | {{eco.settlementDays.online}}일 뒤 | |

## 예시 계산

### 한 고객의 구매 판단: 특산물 마니아가 내 복숭아를 볼 때

{{(() => { const price = day(44).pricing.prices["peach"]?.price ?? crop("peach").basePrice; const ref = crop("peach").basePrice * (day(44).marketIndex["peach"] ?? 1); const st = m.funnel.stages.find(s => s.id === "interested"); const x = explainBuy("local_fan", "peach", price, { ref, ctx: { trustPenalty: st.trustPenalty, priceSensitivityMultiplier: st.priceSensitivityMultiplier } }); return [
`- 상황: 1년 차 7월 3일, 내 복숭아 ${won(price)}, 소매 기준가 ${won(ref)}, 고객은 광고로 막 알게 된 **관심** 단계`,
`- 예산 확인: 판매가 ${won(price)} + 택배비 ${won(exS.player.customerShippingFee)} = ${won(x.cost)} ≤ 1회 예산 ${won(x.budget)} → 검토함`,
`- 요인 점수:`,
...x.terms.map(t => `  - ${t.name}: 가중치 ${f(t.w)} × (내 값 ${f(t.a)} − 기준 ${f(t.base)}) = ${t.v >= 0 ? "+" : "−"}${f(Math.abs(t.v), 3)}`),
`  - 관심 단계 신뢰 감점 −${st.trustPenalty}`,
`  - 합계 점수 = 1 + 위 합 = **${f(x.score, 3)}**`,
`- 지불의사 = ${won(ref)} × 작물 선호 ${f(x.affinity)} × ${f(x.score, 3)} = **${won(x.wtp)}**`,
`- 이득 = ${won(x.wtp)} − 가격 민감도 ${f(x.b.priceSensitivity)} × 관심 배수 ${st.priceSensitivityMultiplier} × ${won(x.cost)} = **${x.surplus === -Infinity ? "예산 초과" : won(x.surplus)}**`,
`- ${x.surplus > 0 ? "0보다 크므로 살 의향이 있습니다. 같은 날 보이는 경쟁 상품 중 이득이 더 큰 것이 없으면 내 복숭아를 삽니다." : "0 이하라 사지 않습니다."}`,
].join("\n"); })()}}

**같은 복숭아를 다른 페르소나가 보면** (예산은 페르소나 평균값 기준. 실제 고객은 예산이 흩어져 있어 일부는 삽니다)

{{(() => { const price = day(44).pricing.prices["peach"]?.price ?? crop("peach").basePrice; const ref = crop("peach").basePrice * (day(44).marketIndex["peach"] ?? 1); const st = m.funnel.stages.find(s => s.id === "interested"); return table(["페르소나", "1회 예산", "가격 민감도", "이득"], c.personas.map(p => { const x = explainBuy(p.id, "peach", price, { ref, ctx: { trustPenalty: st.trustPenalty, priceSensitivityMultiplier: st.priceSensitivityMultiplier } }); return [p.name, won(x.budget), f(x.b.priceSensitivity), x.surplus === -Infinity ? "**예산 초과**" : won(x.surplus)]; })); })()}}

> **기획 메모 — 상품 단위**: 복숭아 4.5kg 박스(기준가 {{won(crop("peach").basePrice)}})는 택배비를 더하면 {{c.personas.filter(p => p.budgetPerOrder.mean < crop("peach").basePrice + exS.player.customerShippingFee).length}}개 페르소나의 평균 예산을 넘습니다. 1인 가구·대학생·알뜰 주부는 거의 사지 못합니다. 현실의 직거래 농가가 2kg·3kg 소포장을 따로 두는 이유입니다. 지금은 작물마다 판매 단위가 하나뿐이라, 선물 세트 작업 때 **작물별 상품 규격(소포장·선물 세트)** 을 함께 넣는 것을 권합니다.

### 광고 실적 (2년 합계)

{{(() => { const spend = exR.spendByChannel; const sumBy = (g) => { const o = {}; for (const d of exR.days) for (const [k, v] of Object.entries(g(d))) o[k] = (o[k] ?? 0) + v; return o; }; const nc = sumBy(d => d.newCustomers); const fo = sumBy(d => d.firstOrders); const rv = exR.revenueByChannel; const ids = [...new Set([...Object.keys(spend), ...Object.keys(nc)])]; return table(["경로", "비용", "관심 고객", "바로 첫 구매", "첫 구매당 비용", "이 경로 고객의 온라인 매출"], ids.map(id => [id === "referral" ? "추천" : ad(id).name, man(spend[id] ?? 0), n(nc[id] ?? 0), n(fo[id] ?? 0), fo[id] ? won((spend[id] ?? 0) / fo[id]) : "—", man(rv[id] ?? 0)])); })()}}

- 무료 홍보(지인, SNS 게시물)도 꾸준히 하면 적지 않은 고객을 데려옵니다. 다만 지인 홍보는 {{ad("word_of_mouth").maxDistanceKm}}km 안에서만 됩니다.
- "이 경로 고객의 온라인 매출"은 첫 구매 이후 재구매까지 합친 값입니다. 광고비 대비 이 값을 봐야 채널의 값어치를 알 수 있습니다.

### 품절로 놓친 주문

2년 동안 광고를 보고 바로 사러 왔다가 재고가 없어 놓친 주문이 **{{n(Y1.lostAdOrders + Y2.lostAdOrders)}}건** 입니다. 대부분 수확이 없는 12~5월에 생겼습니다 (01장 연표의 생산이 0이거나 적은 달). 이 달에는 광고를 줄이거나, 미나리·표고처럼 겨울·봄에 나는 작물이나 저장 상품을 준비해야 합니다.

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `regions.json` | 18개 시도, × {{m.regions.scale}} | 인구, 거리, 배송일, 추가 운임 |
| `personas.json` | 위 표 | 비율, 가중치, 가격 민감도, 예산, 필요도, 채널 반응도, 리뷰·팔로우 성향 |
| `adChannels.json` `channels[]` | 위 표 | 단가, 클릭률, 전환율, 거리, 기간, 타깃 비율 |
| `adChannels.json` `distance` · `randomWeight` · `interestToPurchase` | {{m.ads.distance.halfEfficiencyKm}}km · {{m.ads.randomWeight.sd}} · {{m.ads.interestToPurchase}} | 거리 효율, 무작위 가중치, 관심→구매 비율 |
| `funnel.json` | 위 표 | 단계 특성, 이동 규칙 |
| `economy.json` 수수료·포장·택배 | 위 표 | 온라인 판매 비용 |
| 시나리오 `campaigns[]` | | 채널, 예산, 주기, 시작·끝 달 |

## 선택과 손익

- **광고를 수확기에 몰면** 첫 구매가 성사되고 재구매로 이어집니다. 수확이 없는 달 광고는 놓친 주문만 늘립니다.
- **검색 광고**는 구매 의도가 있는 사람에게 닿아(타깃 비율 1) 비싸도 효율이 좋습니다. SNS 광고는 넓지만 타깃 비율이 낮습니다.
- **온라인 비중**은 고객 수에 막힙니다. 1년 차 온라인은 수량의 {{pct(Y1.units.online / Y1.units.produced)}}입니다. 고객이 쌓이는 2년 차에 {{pct(Y2.units.online / Y2.units.produced)}}로 늘어납니다.

## 확인 상태

- 인구는 2025년 시도별 주민등록 인구 기준(추정 반올림). 1/1000 축소는 설계 결정입니다.
- 광고 단가·클릭률·전환율: 공개 자료의 대략 범위(네이버 쇼핑검색 식품 CPC 475~2,207원, 인스타그램 CPM 약 9.68달러·CTR 0.8~1.5%)를 참고한 **추정치**입니다. 농산물 업종 공식 벤치마크는 찾지 못했습니다.
- 페르소나 가중치·비율, 퍼널 규칙: 게임 밸런스용 추정치.
- 수수료·택배비: 일반적인 범위의 임시값.
