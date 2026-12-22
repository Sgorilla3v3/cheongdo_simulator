# 04. 사업자 등록과 로컬 판로

## 현실에서는

사업자등록을 하면 세금계산서를 끊을 수 있어 동네 마트·하나로마트에 납품할 수 있고, 로컬푸드 직매장에 출하자로 등록할 수 있습니다. 직매장은 **농가가 직접 값을 매기고** 매장이 수수료를 뗍니다. 대형마트·백화점은 같은 지역 소비자를 두고 다투는 **경쟁자이면서**, 품질과 인증을 갖춘 농가에게는 **납품처**입니다. 납품은 값이 괜찮지만 정산이 늦고(한 달 이상), 납품가는 협상력에 따라 달라집니다.

## 게임 규칙

### 사업 단계

사업 단계는 시나리오의 `stages`(몇 개월 차에 어느 단계)로 올라갑니다. 단계는 판로와 광고 채널, 지원사업을 엽니다. 광고 전환율에는 단계의 신뢰 배수가 곱해집니다 (05장).

{{T.stages()}}

### 판매처마다 사는 과정이 다르다

판매처마다 누가 사고, 무엇을 보고 고르며, 내 브랜드가 통하는지가 다릅니다 (`content/channels.json`). **B2C**는 소비자가 직접 고르고, **B2B**는 바이어가 물량·납기·품질을 보고 발주하며, **시장**(공판장·유통인)은 등급과 시세만 봅니다.

{{T.channels()}}

- 공판장·산지유통인·일상 납품에서는 **브랜드에 돈을 써도 값이 오르지 않습니다.** 이 판로 위주라면 선별·품질과 물량 안정성에 투자하는 것이 맞습니다.
- 대형유통 구매담당자는 공급업체를 고를 때 **안정적 물량 공급**을 가장 중요하게 보고, 계약가는 주로 시장 시세에서 정합니다 (한국유통학회 2011, 부록 B).

### 유통업체 납품 (바이어 계정)

```
발주량 = 하루 작물당 한도 × ({{c.channels.account.orderScale[0]}} + {{c.channels.account.orderScale[1] - c.channels.account.orderScale[0]}} × 신뢰)
납품가 = 기준가 × 시세 지수 × {{m.auctions.priceModel.baseRate}} × 납품가 배수 × (1 + 협상 보정 + 물량 구간 가감 + {{c.channels.account.trustPrice}} × (신뢰 − 0.5) × 2)
순수취가 = 납품가 × (1 − 판매장려금률) − 물류비
```
- 내 사업 단계와 품질(`attributes.quality`)이 납품처 조건 이상이어야 합니다.
- 업체마다 **바이어 계정**이 생깁니다. 신뢰는 {{c.channels.account.initialTrust}}에서 시작합니다.
  - 거래 중인 작물(최근 {{c.channels.account.activeDays}}일 안에 보냄)은 **발주를 먼저 채웁니다** (값이 더 좋은 판로가 있어도).
  - 내놓은 물량 기준으로 발주의 {{pct(c.channels.account.fillOk)}} 이상 채우면 신뢰가 오르고, 모자라면 모자란 비율만큼 내려갑니다. 제철 중에 {{c.channels.account.activeDays}}일 넘게 못 보내면 공급이 끊긴 것으로 보고 한 번 깎입니다.
  - 신뢰가 {{c.channels.account.suspendBelow}} 아래로 떨어지면 {{c.channels.account.suspendMonths}}개월 거래가 끊기고, 그 뒤 신뢰 {{c.channels.account.reentryTrust}}로 다시 시작합니다.
- **물량이 협상의 핵심입니다.** 지난 1년 납품량(내가 키우는 작물 기준 1년 발주 한도 대비)으로 구간이 정해집니다. 많이 대는 주력 공급처는 단가를 더 받지만 판매장려금(리베이트)도 냅니다.

{{T.volumeTiers()}}

- 판매장려금은 대형마트 거래금액의 평균 1.5%이고, 장려금을 낸 납품업체는 25.7%입니다 (공정위 2025 실태조사). 내는 업체 기준으로 보면 약 6%라서 주력 공급처 구간을 {{pct(c.channels.account.volumeTiers.at(-1).rebate)}}로 두었습니다 (추정).
- **협상 보정**은 가격 정보 수준에서 옵니다: 시세를 모르면 깎이고(감 {{pct(intel("gut").negotiation)}}), 잘 알면 더 받습니다(데이터 연동 +{{pct(intel("data_api").negotiation)}}). 06장 참고.
- 제철이 아니면 시세 지수 대신 제철 외 배수 {{eco.outOfSeasonPriceMultiplier}}를 씁니다.

{{T.buyers()}}

같은 대형마트·백화점은 온라인에서 **경쟁 판매자**로도 나옵니다 (05장의 경쟁 상품 목록). 납품한 물량이 그 판매자의 재고로 이어지지는 않습니다 (다음 단계 과제).

### 로컬푸드 직매장

```
내 직매장 가격 = 소매 기준가 × {{eco.localStore.priceRate}} × (내 가격 ÷ 경쟁 상품 중앙값)
하루 판매 한도 = 작물당 {{eco.localStore.dailyCapPerCrop}}단위 × 수요 배수 (전체 하루 {{eco.localStore.dailyCapTotal}}단위까지)
수요 배수     = 1 − {{m.pricing.priceComparison.localElasticity}} × (내 가격 ÷ 중앙값 − 1)   ({{m.pricing.priceComparison.min}}~{{m.pricing.priceComparison.max}}배)
순수취가      = 직매장 가격 × (1 − 수수료 {{pct(eco.localStore.feeRate)}})
```
- "내 가격"은 06장의 가격 전략(정보 수준으로 추정한 시세 × 브랜드 배수)으로 정한 값입니다. 시세보다 비싸게 붙이면 단가는 오르지만 덜 팔리고, 싸게 붙이면 반대입니다.
- 한도는 매장 진열 공간과 방문객을 나타냅니다 (게임 하루 ≈ 실제 4일).
- 정산 {{eco.settlementDays.localStore}}일.

### 출하 순서에서의 위치

출하 봇은 매일 **순수취가가 높은 판매처부터** 채웁니다. 보통 직매장 > 납품 > 공판장 > 산지유통인 순이지만, 시세가 높은 날에는 공판장이 납품보다 앞서기도 합니다. 납품과 직매장은 한도가 작아 큰 물량은 결국 공판장으로 갑니다.

## 예시 계산

### 예시 농장이 쓸 수 있는 납품처

예시 농장의 품질은 **{{exS.player.attributes.quality}}** 입니다.

{{table(["납품처", "조건", "예시 농장"], c.sellerTypes.filter(x => x.buyer).map(x => { const b = x.buyer; const okStage = stage(b.minStage).order <= stage("marketplace").order; const okQ = exS.player.attributes.quality >= b.minQuality; return [b.name, `${stage(b.minStage).name} 이상, 품질 ${b.minQuality} 이상`, okQ ? "납품 가능" : `**불가** (품질 ${exS.player.attributes.quality} < ${b.minQuality})`]; }))}}

그래서 예시 농장은 오픈마켓까지 올라가도 대형마트·백화점에 납품하지 못합니다. 선별·등급 관리로 품질을 올리는 것(게임에서는 농장 생육 모듈)이 납품 판로를 여는 열쇠입니다.

### 복숭아 1박스, 평년 시세 (지수 1.0) 기준

{{(() => { const p = crop("peach"); const base = p.basePrice * m.auctions.priceModel.baseRate; const lm = buyer("local_mart"); const lk = buyer("local_market"); const neg = intel(exS.player.pricing.intel).negotiation; const loc = p.basePrice * eco.localStore.priceRate; const mk = market("saecheongdo"); const auc = base * (1 - mk.feeRate) - mk.handlingPerUnit - m.auctions.transportPerUnitKm * mk.distanceKm; return table(["판매처", "받는 값", "빼는 것", "순수취가", "정산"], [
  ["직매장 (시세대로 붙였을 때)", won(loc), `수수료 ${pct(eco.localStore.feeRate)}`, won(loc * (1 - eco.localStore.feeRate)), `${eco.settlementDays.localStore}일`],
  [lm.name, won(base * lm.priceRate * (1 + neg)), `물류 ${won(lm.logisticsPerUnit)}`, won(base * lm.priceRate * (1 + neg) - lm.logisticsPerUnit), `${lm.settlementDays}일`],
  [mk.name, won(base), `수수료 ${pct(mk.feeRate)} + 하차·운송 ${won(mk.handlingPerUnit + m.auctions.transportPerUnitKm * mk.distanceKm)}`, won(auc), `${mk.settlementDays}일`],
  [lk.name, won(base * lk.priceRate * (1 + neg)), `물류 ${won(lk.logisticsPerUnit)}`, won(base * lk.priceRate * (1 + neg) - lk.logisticsPerUnit), "즉시"],
  ["산지유통인", won(colPrice("peach")), "없음 (운송·수수료는 산지유통인 부담)", won(colPrice("peach")), "즉시"],
]); })()}}

여기서 직매장의 "받는 값"은 소매 기준가 기준이라 공판장 경락가보다 훨씬 높습니다. 대신 하루 {{eco.localStore.dailyCapPerCrop}}단위밖에 못 팝니다.

### 1년 차 로컬 판로 실적

- 납품 {{n(Y1.units.retail)}}단위, {{man(Y1.rev.retail)}} (물류비 {{man(Y1.cost("retailLogistics"))}})
- 직매장 {{n(Y1.units.local)}}단위, {{man(Y1.rev.local)}} (수수료 {{man(Y1.cost("localFee"))}})

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `businessStages.json` | 위 표 | 단계별 절차와 광고 신뢰 배수 |
| `sellerTypes.json` `buyer` | 위 표 | 납품 조건·가격·한도·물류·정산 |
| `economy.json` `localStore` | 가격 {{eco.localStore.priceRate}}, 수수료 {{pct(eco.localStore.feeRate)}}, 한도 {{eco.localStore.dailyCapPerCrop}}/{{eco.localStore.dailyCapTotal}} | 직매장 |
| `pricing.json` `priceComparison.localElasticity` | {{m.pricing.priceComparison.localElasticity}} | 직매장 판매량의 가격 탄력성 |
| 시나리오 `stages`, `sales.useRetail` | | 단계 일정, 납품 사용 여부 |

## 선택과 손익

- **사업자 등록을 일찍** 하면 동네 마트 납품과 시식 행사·지역 광고가 열립니다. 대신 세금 신고 의무가 생깁니다 (게임에서는 세금 일정 카드 예정).
- **납품 비중을 늘리면** 값은 안정되지만 정산이 늦어 현금이 묶입니다. 백화점은 정산이 {{buyer("department_store").settlementDays}}일입니다.
- **직매장 가격을 비싸게** 붙이면 단가가 오르는 대신 판매량이 줄고 남는 물량은 공판장으로 갑니다.

## 확인 상태

- 납품가 배수·한도·물류비·정산일, 직매장 가격 비율·수수료·한도는 모두 **추정치**입니다. 로컬푸드 직매장 수수료는 보통 10~15% 범위로 알려져 있습니다.
- 납품 조건(세금계산서, GAP 인증 등)은 일반적인 요건을 적은 것으로, 유통업체마다 다릅니다.
