# 02. 귀농 준비

## 현실에서는

귀농 첫해의 결정은 대부분 되돌리기 어렵습니다. 어느 땅을 빌릴지, 무엇을 심을지, 가족 중 누가 얼마나 일할지, 어떤 지원사업을 받을지가 몇 년의 손익을 정합니다. 과수는 심고 3~4년이 지나야 수확하므로, 귀농인은 보통 **다 자란 과수원을 임차**해서 시작합니다.

## 게임 규칙

### 땅: 밭 1칸 = 1a

- 밭 1칸은 **1a (100㎡, 약 30평)** 입니다. 10칸 = 10a(300평) = 소득조사 자료의 기준 면적.
- 임차료: 10a당 연 **{{man(eco.fixedCosts.landRentPer10aYear)}}** × (1 − 자가 비율 `ownedLandShare`). 매일 1/{{12 * cal.daysPerMonth}}씩.
- 과수원 나이 `orchardAgeYears`가 작물의 `yearsToFirstHarvest`보다 적으면 그 해는 수확이 없고 관리 비용만 듭니다. 해가 바뀌면 한 살씩 먹습니다.

### 작목: 10a 자료에서 1칸 값을 계산

작물마다 `farming`에 **10a 기준** 실측값을 넣으면 1칸 값이 자동으로 계산됩니다.

```
1칸 연 수량(단위) = 10a 수량(kg) ÷ 10 ÷ 단위 무게(kg)
1칸 경영비       = 10a 경영비 ÷ 10
단위당 생산비    = 1칸 경영비 ÷ 1칸 연 수량
1칸 노동 시간    = 10a 노동 시간 ÷ 10
```

경영비와 노동 시간은 두 몫으로 나뉩니다.
- **관리분** (1 − 수확 작업 비중): 1년 내내 `careWeights`의 달별 비중대로 나갑니다. 수확이 없는 달에도 나갑니다.
- **수확분** (수확 작업 비중): 수확한 단위 수에 비례해 나갑니다. 흉년이면 줄고, 일손이 모자라 못 딴 만큼은 안 나갑니다.

{{T.crops10a()}}

### 가족 노동

- 가족은 `profile.family`에 사람마다 **월 최대 시간**으로 적습니다. 기본은 부부 2인(나 250시간 + 배우자 200시간).
- 그 달에 필요한 일이 가족 시간 안이면 남는 시간은 쉽니다 (비용 없음).
- 가족이 한 일은 **자가노동비** = 시간 × {{won(eco.labor.familyWagePerHour)}}(최저임금)로 평가해 순수익에서 뺍니다. 농업소득에는 들어가지 않습니다 (소득조사와 같은 방식).
- 혼자(1인)도 할 수 있지만 수확기에 고용 노동이 생깁니다 (08장).

### 지원사업과 대출

- 시나리오의 `programs`에 신청 달을 적습니다. 신청 달이 사업의 `applyMonths`에 있어야 하고, 나이·영농 경력·농업경영체 등록·교육 시간·사업 단계 조건을 모두 갖춰야 심사에 올라갑니다.
- 심사는 **선정률만큼 확률**로 뽑습니다. 같은 시드면 같은 결과입니다. 지원사업 난수는 다른 시스템과 분리돼 있어, 광고나 가격을 바꿔도 선정 결과가 바뀌지 않습니다.
- 효과 종류: 정착지원금(월 지급) · 대출(거치 후 원리금 균등) · 비용 절감(자재·기계·기타 비중에만) · 실비 환급(연 한도) · 단위 지원(택배 1건당 등).

{{T.support()}}

## 예시 계산

### 밭 구성

{{T.plots()}}

**복숭아 1칸을 따라가 보면**
1. 10a 수량 {{n(crop("peach").farming.yieldKgPer10a)}}kg ÷ 10 ÷ {{crop("peach").farming.unitKg}}kg = 1칸 연 **{{f(crop("peach").yieldPerPlot * harvestsPerSeason(cal, crop("peach")), 1)}}박스**
2. 1칸 경영비 {{won(crop("peach").farming.operatingCostPer10a)}} ÷ 10 = **{{won(crop("peach").operatingCostPerPlot)}}** → 박스당 생산비 **{{won(crop("peach").productionCost)}}**
3. 그중 수확분 {{pct(crop("peach").harvestShare)}}({{won(crop("peach").operatingCostPerPlot * crop("peach").harvestShare)}})는 딴 박스 수에 비례하고, 나머지 {{won(crop("peach").operatingCostPerPlot * (1 - crop("peach").harvestShare))}}은 달별 작업 비중대로 나갑니다. 복숭아는 5월(적과)이 가장 무겁습니다.
4. 감가상각(과수원 조성·시설) 1칸 연 {{won(crop("peach").depreciationPerPlot)}}, 임차료 1칸 연 {{won(eco.fixedCosts.landRentPer10aYear / 10)}}이 따로 붙습니다.
5. 기준가 {{won(crop("peach").basePrice)}}에서 공판장 경락 기대가 = 기준가 × 시세 지수 × {{m.auctions.priceModel.baseRate}} = 평년 **{{won(crop("peach").basePrice * m.auctions.priceModel.baseRate)}}** (kg당 {{won(crop("peach").basePrice * m.auctions.priceModel.baseRate / crop("peach").farming.unitKg)}}, 소득자료집 농가 단가와 맞춤).
6. 그래서 박스당 남는 몫(평년, 새청도농협 공판장)은 약 {{won(crop("peach").basePrice * m.auctions.priceModel.baseRate * (1 - market("saecheongdo").feeRate) - market("saecheongdo").handlingPerUnit - m.auctions.transportPerUnitKm * market("saecheongdo").distanceKm - crop("peach").productionCost)}} (수수료·하차·운송·생산비 뺀 값, 감가상각·임차료 전).

### 지원사업 결과

{{table(["사업", "신청", "결과", "사유"], exR.applications.map(a => [program(a.programId).name, `${a.month}개월 차`, a.result === "selected" ? "선정" : a.result === "rejected" ? "탈락" : "자격 없음", a.reason ?? ""]))}}

예시 농장은 청년 정착지원금과 창업 자금 대출에서 모두 떨어졌습니다 (선정률 {{pct(program("youth_settlement").selectionRate)}}, {{pct(program("youth_startup_loan").selectionRate)}}). 그래서 시작 현금만으로 버티다 첫 여름 전에 현금이 마이너스로 내려갑니다 (01장). 게임에서는 **탈락했을 때의 대안**(귀농 창업자금, 저장고 설치 미루기)을 고르게 하는 장면이 됩니다.

선정된 비용 지원은 2년간 **{{man(Y1.transfers + Y2.transfers)}}**을 돌려받았습니다 (자재비 절감은 경영비가 줄어든 것으로 잡혀 이 금액에 없음).

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `economy.json` `fixedCosts.landRentPer10aYear` | {{won(eco.fixedCosts.landRentPer10aYear)}} | 10a 연 임차료 |
| `economy.json` `fixedCosts.depreciationPer10aYear` | {{won(eco.fixedCosts.depreciationPer10aYear)}} | 작물에 `depreciationPer10a`가 없을 때 쓰는 기본 감가상각 |
| `economy.json` `fixedCosts.overheadPerMonth` | {{won(eco.fixedCosts.overheadPerMonth)}} | 차량·통신·보험 등 월 고정비 |
| `economy.json` `labor.familyWagePerHour` | {{won(eco.labor.familyWagePerHour)}} | 자가노동 평가 시급 |
| `crops.json` `farming.*` | 위 표 | 10a 수량·경영비·노동·수확 작업 비중·달별 작업 비중·감가상각 |
| `economy.json` `costShares` | 자재 {{pct(eco.costShares.materials)}} · 기계 {{pct(eco.costShares.machinery)}} · 기타 {{pct(eco.costShares.other)}} | 비용 절감 지원이 적용되는 비중 |
| `supportPrograms.json` | 위 표 | 자격·선정률·효과 |
| 시나리오 `profile` | | 나이, 영농 경력, 교육 시간, 농업경영체 등록 달, 시작 현금, 자가 땅 비율, 가족 |

## 선택과 손익

| 선택 | 늘어나는 것 | 줄어드는 것 |
|---|---|---|
| 과수 비중을 늘림 | 10a당 소득, 가을 집중 매출 | 봄 현금, 수확기 일손 여유 |
| 채소·미나리·표고를 섞음 | 겨울·봄 매출, 온라인 판매할 거리 | 10a당 소득 (작물에 따라) |
| 땅을 삼 (`ownedLandShare`) | 임차료 절감 | 시작 현금 (게임에서는 투자 모듈 예정) |
| 1인으로 시작 | 자가노동비 감소 | 수확기 고용비, 놓치는 수확 |
| 지원사업 신청 | 현금 여유 | 의무 사항 (교육, 영농 유지) |

## 확인 상태

- 복숭아·자두·포도·딸기·봄감자·가을배추: **2025 농산물소득자료집 원장** 값.
- 청도반시: 수량은 청도 통계, 비용·노동은 단감 값으로 대신. 쌀·고추·마늘·양파·대추: 통계청 등 2차 자료.
- 살구·매실·모과·한재미나리·두릅·표고: 자료집에 없어 **추정치**. 미나리와 표고는 과대 가능성이 있습니다.
- 임차료·고정비·지원사업 선정률: 추정치. 정착지원금 금액과 귀농 창업자금 조건은 공고 기준으로 확인.
- 작목별 근거 문장은 `docs/crop-calendar.md`의 "수치 근거"에 있습니다.
