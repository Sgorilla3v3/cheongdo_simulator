# 부록 B. 현실 기준값과 출처

밸런스를 맞출 때 비교하는 현실 값과 데이터의 확인 상태입니다. "확인"은 원문 자료와 맞춘 값, "추정"은 게임 밸런스용으로 정한 값입니다. 데이터 파일의 `verified` 필드와 `npm run validate`의 경고가 같은 정보를 담고 있습니다.

## 작물

{{table(["작물", "10a 수량", "10a 경영비", "10a 노동", "상태", "근거"], c.crops.filter(x => x.farming).map(x => [x.name, `${n(x.farming.yieldKgPer10a)}kg`, man(x.farming.operatingCostPer10a), `${n(x.farming.laborHoursPer10a)}시간`, x.farming.verified ? "확인" : "추정", (x.farming.source ?? "").split(/[:(]/)[0].trim()]))}}

전체 근거 문장은 `content/crops.json`의 `farming.source`와 `docs/crop-calendar.md`에 있습니다.

## 시스템별

| 시스템 | 값 | 상태 | 근거 · 메모 |
|---|---|---|---|
| 고객 풀 | 시도 인구 × {{m.regions.scale}} | 확인 (인구) | 2025년 주민등록 인구, 축소 비율은 설계 결정 |
| 소득 구조 | 조수입 − 경영비 = 농업소득 | 확인 | 농촌진흥청 농산물소득조사 정의 |
| 자가노동 평가 | {{won(eco.labor.familyWagePerHour)}}/시간 | 확인 | 2025년 최저임금 |
| E-8 계절근로 | 최대 {{eco.labor.seasonalWorker.maxMonths}}개월 | 확인 (제도), 추정 (비용) | 법무부 계절근로 제도 |
| 청도 공판장 | 3곳 | 확인 (존재) | 보도 자료. 운영 달·수수료는 추정 |
| 도매시장 수수료 | {{pct(market("daegu_bukbu").feeRate)}} | 확인 (상한) | 청과 법정 위탁수수료 상한 |
| 경락 비율 (기본) | {{m.auctions.priceModel.baseRate}} | 추정 | 자료로 맞추지 않은 작물 |
| 시장 값 배수 | 대구 북부 {{market("daegu_bukbu").priceMultiplier}} (산지 공판장 1) | aT 공판장 경락 2024 | 같은 달 대구 북부 ÷ 청도농협 낙찰가: 반시 1.07~1.20, 복숭아 0.99~1.23 |
| 경락 비율 (작물별) | 반시 {{arate("bansi")}} · 복숭아 {{arate("peach")}} · 대추 {{arate("jujube")}} · 미나리 {{arate("minari")}} | aT 공판장 경락 2024 | 청도농협 산지공판장, 가락·강서·대구 북부 도매시장 (`docs/api/analysis-2024.md`) |
| 크기 등급 값 배수 | 복숭아 특대 {{f(m.grades.crops.peach.grades[0].priceFactor)}} ~ 소 {{f(m.grades.crops.peach.grades[3].priceFactor)}} | aT 산지공판장 청도농협 2024 | 같은 날 평균 대비 kg당 값. 반시는 크기 표시가 11%뿐 (미검증) |
| 하루 등급 구성 흔들림 | 크기 점수 표준편차 {{m.grades.dailyScoreSd}} | 같은 자료 | 같은 출하자의 날마다 등급 구성 값 배수 (로그 표준편차 0.17) |
| 선별 노동 · 등급 상품 값 · 등급 감점 | 단위당 {{m.grades.sorting.hoursPerUnit}}시간 · 등급 배수^{{m.grades.sorting.onlinePriceElasticity}} · {{m.grades.sorting.gapPerLogGrade}} × ln(보여 준 ÷ 받은) | 추정 | 온라인 크기별 상품 값으로 확인 필요 |
| 시세 신축성 (며칠 사이) | {{c.farms.market.flexibility}} | 자료 | aT 공판장 2024, 실제 4일 묶음에서 물량 탄력 −0.19~+0.17, 달 단위 −0.07~−0.35 |
| 시세 신축성 (그해 작황) | {{c.farms.market.yearFlexibility}} | 추정 | 한 해 자료로는 해마다의 반응을 볼 수 없음. 여러 해 자료로 맞출 예정 |
| 철 곡선 (복숭아·반시·대추·미나리) | `crops.json` `season` | 자료 | aT 공판장 2024 달별 반입량·경락가 (복숭아·반시 청도농협, 대추·미나리 대구 북부) |
| 하루 시세 흔들림 | {{c.farms.market.dailyNoiseSd}} | 자료 | 추세 대비 0.09~0.13 |
| 공판장 하루 배정량 | 청도 {{n(market("saecheongdo").dailyCapKg)}}kg, 대구 {{n(market("daegu_bukbu").dailyCapKg)}}kg | 자료 | 청도농협 출하자 실제 하루 중간 300~415kg, 상위 10% 740~1,020kg × 게임 하루 4.3일 |
| 간이 포장 선물 세트 | 값 × {{m.pricing.giftSet.packages.basic.priceMultiplier}}, 상자 {{won(m.pricing.giftSet.packages.basic.boxCost)}} | 추정 | 기성 과일 상자. 고급 인쇄 상자의 약 1/3 |
| 포장 품격 (일반 · 간이 · 고급) | {{c.factors.find(x => x.id === "presentation").baseline}} · {{m.pricing.giftSet.packages.basic.presentation}} · {{m.pricing.giftSet.presentation}} | 추정 | 선물 고객 가중 0.2~0.6, 매장 판매율 기울기 {{c.channels.account.giftSellThrough.presentationSlope}}, 기업 주문 {{m.pricing.giftSet.corporate.presentationWeight}}. 백화점 포장 기준 {{m.pricing.giftSet.retail.find(r => r.buyer === "department_store").minPresentation}} |
| 바이어 상담 (기간·비용·샘플·점수) | `giftSet.retail[].meeting` | 추정 | 백화점 명절 세트 품평·카탈로그 시기, 상담회 계약 비율, 기업 견적 비교 업체 수는 조사 필요 (`plans/buyer-meeting.md`) |
| 경쟁 농가 풀 | 실제 농가 × 1/1000 | 추정 (구성) | 통계청 농림어업조사 작목별 농가 수 기반 |
| 광고 단가 | 채널별 | 추정 | 네이버 쇼핑검색·인스타그램 공개 사례 범위 |
| 지원사업 | 금액·조건 | 일부 확인 | 공고 기준 금액, 선정률은 추정 |
| 가격 정보·브랜드 | 전부 | 추정 | 게임 밸런스 |
| 저장 장비 | 전부 | 추정 | 기간은 저장 기술 자료의 일반 범위, 비용은 가정 |
| 페르소나·퍼널·이벤트 수요 | 전부 | 추정 | 게임 밸런스 |
| 판매장려금 | 주력 공급처 {{pct(c.channels.account.volumeTiers.at(-1).rebate)}} | 추정 (근거 있음) | 대형마트 거래금액 대비 1.5%, 낸 업체 25.7% (공정위 2025 대규모유통업 실태조사, 2024 거래) |
| 바이어 선정 기준 | 물량 > 품질 > 값 | 확인 (순위), 추정 (가중치) | 대형유통업체 구매담당자의 농산물 구매 행태 (한국유통학회 2011): 안정적 물량 공급 1순위, 계약가는 시세 50.9%·원가 31.2%·동업계 판매가 18.0% |
| 바이어 신뢰·발주·물량 구간 | 전부 | 추정 | 게임 밸런스 (`content/channels.json`) |

## 비교 기준

| 지표 | 현실 참고 | 예시 농장 2년 차 |
|---|---|---|
| 과수 소득률 | 소득자료집 과수 대략 40~60% | {{pct(Y2.incomeRate, 1)}} |
| 10a당 농업소득 | 복숭아 약 300만 원 (자료집, 공판장 기준) | {{man(Y2.income / (Object.values(exS.player.plots).reduce((a, b) => a + (b ?? 0), 0) / 10))}} (온라인·저장 포함) |
| 부부 과수 농가 노동 | 연 2,500~3,500시간 | {{n(Y2.labor.family)}}시간 |

예시 농장의 10a당 소득이 자료집보다 높은 것은 온라인·직매장·저장으로 공판장보다 비싸게 팔기 때문입니다. 이 차이가 **게임에서 직거래와 투자를 배우는 보상**입니다. 차이가 두 배를 넘으면 너무 쉬운 게임이 됩니다.
