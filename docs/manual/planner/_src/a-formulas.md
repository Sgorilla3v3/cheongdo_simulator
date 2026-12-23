# 부록 A. 공식 모음

각 장에 흩어진 공식을 한곳에 모았습니다. 기호 옆 괄호는 설명한 장입니다.

## 시간

```
게임 일수 = max(1, round(실제 일수 × {{cal.daysPerMonth}} ÷ {{cal.realDaysPerMonth}}))          (01)
연 비용의 하루 몫 = 연 비용 ÷ {{12 * cal.daysPerMonth}}                                         (01)
```

## 생산 (02, 03)

```
1칸 연 수량 = 10a 수량(kg) ÷ 10 ÷ 단위 무게
1칸 경영비 = 10a 경영비 ÷ 10;  단위당 생산비 = 1칸 경영비 ÷ 1칸 연 수량
관리분 경영비(달) = 1칸 경영비 × (1 − 수확 작업 비중) × 그 달 작업 비중 × 칸 수
수확분 경영비 = 1칸 경영비 × 수확 작업 비중 ÷ 1칸 연 수량 × 수확 단위
오늘 수확 = 칸 수 × 1칸 연 수량 ÷ (수확 달 수 × {{cal.daysPerMonth}}) × 수확기 곡선(달) × 작황(해) × (1 − 못 한 작업 비율)
수확기 곡선(달) = season.harvest[달] ÷ 평균      (자료 있는 작물)
수확기 곡선(k번째 달, n달) = (1 + {{c.farms.market.seasonPeakiness}} × (1 − |2(k + 0.5)/n − 1|)) ÷ 평균      (자료 없는 작물, n ≥ 3)
작황 = exp(N(−σ²/2, σ)),  σ = {{c.farms.market.yearShockSd}}
```

## 요인 값의 변동

데이터 파일에 적힌 값은 **평균**입니다. `content/variation.json`에 범위가 적힌 값은 시뮬레이터가 **해마다 1월 1일에 범위 안에서 고르게 새로 뽑아** 그해 내내 씁니다. 같은 시드면 같은 값이 나오고, 원본 데이터는 바뀌지 않습니다. 그해 뽑은 값은 하루 기록 `variation`(해 첫날)에 남습니다.

```
range  = [최소, 최대]                 → 그 사이에서 뽑음   (예: 추석 성수기 시세 0.1 ~ 0.3)
scale  = 기준값 × [최소 배수, 최대 배수] → 그 사이에서 뽑음   (예: 개발비 500만 × 0.8 ~ 1.3)
integer: true 이면 반올림              (예: 개발 기간 개월 수)
```

{{T.variation()}}

플레이어가 정하는 값(내 가격 배수, 예약 할인율, 계약 조건)은 바꾸지 않습니다. 해마다 정해지는 작황(풍년·흉년)과 하루 시세 흔들림은 원래부터 따로 뽑습니다 (아래 "시세").

## 시세 (03)

```
도매 시세 지수 = clamp(철 값(달) × 작황^(−{{c.farms.market.yearFlexibility}}) × (전국 출하 ÷ 오늘 예상 출하)^(−{{c.farms.market.flexibility}}) × exp(N(0, {{c.farms.market.dailyNoiseSd}})), {{c.farms.market.minIndex}}, {{c.farms.market.maxIndex}})
철 값(달) = season.price[달] ÷ Σ(season.price × season.harvest)/Σ season.harvest      (자료 없는 작물: 수확기 곡선^(−{{c.farms.market.flexibility}}))
오늘 예상 출하 = 평년 출하 × 수확기 곡선 × 작황
소매 기준가 = 기준가 × 시세 지수의 {{c.farms.market.smoothingDays}}일 지수 이동 평균      (제철 외: 기준가 × {{eco.outOfSeasonPriceMultiplier}})
경락가 = 기준가 × 시세 지수 × 경락 비율(작물별, 기본 {{m.auctions.priceModel.baseRate}}) × 시장 값 배수(산지 공판장 1, 대구 북부 {{market("daegu_bukbu").priceMultiplier}}) × exp(N(0, {{m.auctions.priceModel.sd}}))
공판장 순수취가 = 경락가 × (1 − 수수료) − 하차비 − {{m.auctions.transportPerUnitKm}} × 거리(km)
공판장 하루 한도(단위) = 하루 배정량(kg) ÷ 단위 무게;  내 경락가 × (1 − bulkDiscount × 오늘 채운 비율)
산지유통인 = max(0, {{eco.collector.resellMarket}} 순수취가) × {{eco.collector.priceRate}}      (되파는 시장의 수수료·하차·운송을 뺀 값 기준)
```

## 로컬 판로 (04)

```
납품가 = 기준가 × 시세 지수 × 경락 비율 × 납품가 배수 × (1 + 협상 보정);  순수취가 = 납품가 − 물류비
직매장 가격 = 소매 기준가 × {{eco.localStore.priceRate}} × (내 가격 ÷ 경쟁 중앙값)
직매장 한도 = {{eco.localStore.dailyCapPerCrop}} × clamp(1 − {{m.pricing.priceComparison.localElasticity}} × (내 가격 ÷ 중앙값 − 1), {{m.pricing.priceComparison.min}}, {{m.pricing.priceComparison.max}})
```

## 고객과 광고 (05)

```
잠재 고객(시도, 페르소나) = 인구 × {{m.regions.scale}} × 페르소나 비율
거리 효율 = 1 ÷ (1 + 채널 거리 민감도 × km ÷ {{m.ads.distance.halfEfficiencyKm}}) × 배송일 감점 × 운임 감점
기대 구매자 = 도달 × 몫 × 클릭률 × 전환율 × 단계 신뢰 × (1 + 브랜드 광고 효과 × 신뢰) × 거리 효율 × 남은 잠재 비율 × 가중치(평균 1, sd {{m.ads.randomWeight.sd}})
관심 고객 = 기대 구매자 ÷ {{m.ads.interestToPurchase}}   (확률적 반올림)
필요도(품목군) += 필요 속도 × 이벤트 배수 (최대 3);  1 이상이면 구매 시도
```

## 구매 판단 (05, 06, 07)

```
상품 항 W = 관계 가중치 × 관계 − 퍼널 신뢰 감점 + 브랜드 이벤트 점수 × 신뢰 + Σ_{상품 전체 요인} wᵢ (aᵢ − 기준ᵢ) + Σ wᵢ × 상품 가산ᵢ
원물 항 R = Σ_{원물 요인} wᵢ (aᵢ − 기준ᵢ);  포장 항 K = Σ_{포장 요인} wᵢ (aᵢ − 기준ᵢ)
상품 가산 = 브랜드 전략 가산 × 브랜드 신뢰 (+ 선물 세트 디자인 가산)
포장 몫 = 선물 세트면 소매 기준가 × (선물 기준가 배수 − 1), 아니면 0
지불의사 = 작물 선호 × 이벤트 작물 배수 × (기준가' × (1 + W + R) + 포장 몫 × (1 + W + K))
기준가' = (1 − {{m.pricing.referenceMemory.weight}}) × 소매 기준가 + {{m.pricing.referenceMemory.weight}} × 지난번 낸 값
치르는 값 = 판매가 + 고객 택배비 + 지역 추가 운임 + {{m.pricing.referenceMemory.lossAversion}} × max(0, 판매가 − 지난번 낸 값)
가격 민감도' = 개인 가격 민감도 × 퍼널 배수 × 이벤트 배수 × 고객 관리 채널 배수 × (1 − 브랜드 단골 효과, 재구매·추천만)
이득 = 지불의사 − 가격 민감도' × 치르는 값      (판매가 + 택배비 > 예산 × 이벤트 예산 배수이면 −∞)
기본 만족도 = clamp(0.5 + (과일 품질 − 0.5) + 0.5 (신선도 − 0.5) + 0.5 × 이득 ÷ (기준가 + 포장 몫), 0, 1)
도착 가치 = 보관 가치(노화 + 배송 일수 × 그달 상온 노화 속도 × {{eco.parcelTransitAging}} × 보관 기간 ÷ 상온 보관 기간)
받은 신선도 = 내 신선도 × 도착 가치
택배비 = 계약 기본 단가(전월 상자 수) + 등급 할증(세 변 합·무게) + 지역 추가 운임;  포장비 = boxBase + boxPerKg × kg + 완충재 + 아이스팩 수 × {{c.economy.parcel.icePackCost}}
택배 사고 확률 = {{eco.parcelAccidents.rate}} × 배송 일수 × (명절 폭주 ? {{eco.parcelAccidents.peakMultiplier}} : 1);  그중 파손 = {{eco.parcelAccidents.damageShare}} × 작물 파손 위험 (가치 × {{eco.parcelAccidents.damagedValue}}, 환불), 나머지 지연 1~{{eco.parcelAccidents.maxExtraDays}}일
만족도 = 상해서 도착 ? 0 (환불) : max(0, 기본 만족도 − {{eco.arrivalGapWeight}} × max(0, 상품 정보 신선도 − 받은 신선도))
```

## 가격 (06)

```
추정 시세 = 보는 값 × (1 + 치우침) × N(1, 오차)      (주기마다 갱신)
내 가격 = 추정 시세 × 브랜드 가격 배수 × 시나리오 배수
온라인 노출(신규 고객) = clamp(1 − {{m.pricing.priceComparison.sensitivity}} × 가격 민감도 × (내 가격 ÷ 경쟁 중앙값 − 1), {{m.pricing.priceComparison.min}}, {{m.pricing.priceComparison.max}})
출하 미룸: 오늘 지수 < 최근 7일 평균 × holdBelow 이고 남은 보관 일수 ≥ minDaysLeft
```

## 브랜드 (07)

```
만족 주문: 신뢰 += {{m.pricing.brandEquity.perSatisfiedOrder}} × ({{m.pricing.brandEquity.max}} − 신뢰);  실망 주문: 신뢰 −= {{-m.pricing.brandEquity.perDisappointedOrder}};  매일 −{{m.pricing.brandEquity.decayPerDay}}
관계: 재구매 +{{eco.crm.repeatRelation}}, 채널 가입 +채널 값, 매일 −{{eco.crm.relationDecayPerDay}} (하한 = 가입 채널 관계 합 × 0.5)
```

## 일손 (03, 08)

```
가족 하루 시간 = Σ 월 최대 시간 ÷ {{cal.daysPerMonth}}
E-8 하루 시간 = 인원 × {{eco.labor.seasonalWorker.contractHoursPerMonth}} ÷ {{cal.daysPerMonth}}   (안 써도 임금)
못 한 비율 = 못 한 시간 ÷ 필요 시간 → 그 비율만큼 오늘 수확 손실
```

## 저장 (09)

```
저장 보관 기간 = 게임 일수(장비의 작물 일수 또는 상온 × 기본 배수) × (예냉기 있으면 storedBonus)
넣는 조건: 빈 용량 ∧ 저장 보관 기간 > 남은 제철 ∧ (지수 ≤ fillBelowIndex, 시세를 매일 보는 경우)
잡아 둘 양 = 제철 뒤 공판장 하루 한도 합 × max(0, 남은 최상품 일수 − 남은 제철 일수);  넘는 만큼은 제철 중에 나눠 풂
제철 뒤 하루 방출 = min(저장 물량, max(제철 뒤 하루 한도 합, ceil(저장 물량 ÷ 남은 최상품 일수)))
연 감가상각 = 설치비 × 대수 × (1 − 보조율) ÷ 내용연수
```

## 손익 (10)

```
농업소득 = 조수입 − 경영비 (감가상각 포함, 가족 노동 제외)
순수익 = 농업소득 − 가족 노동 시간 × {{won(eco.labor.familyWagePerHour)}}
```
