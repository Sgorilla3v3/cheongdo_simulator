# 03. 첫 수확

## 현실에서는

수확기에는 같은 작물이 전국에서 한꺼번에 나오므로 값이 내려갑니다. 풍년이면 내 수확도 많지만 값이 떨어지고, 흉년이면 반대입니다. 갓 시작한 농가는 판로가 없어 대부분 **산지 공판장**(농협 경매)에 내고, 일부는 밭째로 **산지유통인**(수집상)에게 넘깁니다. 수확 일손은 가족으로 버티다 모자라면 인력사무소나 공공형 계절근로로 채웁니다.

## 게임 규칙

### 수확량

```
오늘 수확량 = 밭 칸 수 × 1칸 하루 평균 수량 × 수확기 곡선(달) × 그해 작황
```
- **1칸 하루 평균 수량** = 1칸 연 수량 ÷ (수확 달 수 × {{cal.daysPerMonth}}일).
- **수확기 곡선**: 공판장 자료가 있는 작물은 달별 반입량 비율을 그대로 씁니다 (`crops.json` `season.harvest`, 평균 1). {{c.crops.filter(x => x.season).map(x => `${x.name} ${Object.entries(x.season.harvest).map(([mo, v]) => `${mo}월 ${f(v)}`).join(" · ")}`).join(", ")}}. 자료가 없는 작물은 수확 달이 3개 이상이면 가운데 달이 많고 처음·끝 달이 적습니다 (뾰족함 `seasonPeakiness` = {{c.farms.market.seasonPeakiness}}).
- **그해 작황**: 작물·해마다 평균 1의 무작위 배수 (표준편차 {{c.farms.market.yearShockSd}}). **모든 농가에 같은 값**이 적용되므로, 내가 풍년이면 경쟁 농가도 풍년이고 시세가 내려갑니다.
- 소수점 아래는 다음 날로 넘깁니다 (매일 정수 단위로 수확).

### 도매 시세 (시세 지수)

```
오늘 시세 지수 = 철 값(달) × 그해 작황 ^ (−{{c.farms.market.yearFlexibility}}) × (오늘 전국 출하량 ÷ 오늘 예상 출하량) ^ (−{{c.farms.market.flexibility}}) × 하루 변동
```
- **철 값**: 자료가 있는 작물은 달별 경락가 비율 (`season.price`, 수확량으로 가중한 평균이 1). {{c.crops.filter(x => x.season).map(x => `${x.name} ${Object.entries(x.season.price).map(([mo, v]) => `${mo}월 ${f(v)}`).join(" · ")}`).join(", ")}}. 철 흐름은 물량보다 품종·시기가 만듭니다 (복숭아는 반입이 몰리는 7월이 가장 싸고, 늦은 품종이 나오는 9월이 가장 비쌈). 자료가 없는 작물은 수확기 곡선 ^ (−{{c.farms.market.flexibility}}).
- **그해 작황**: 풍년이면 한 해 내내 값이 내려갑니다 (탄력 {{c.farms.market.yearFlexibility}}, 추정).
- **며칠 사이 물량**: 공판장 자료(2024, 실제 4일 묶음)에서 며칠 사이 물량이 늘어도 값은 거의 안 움직였습니다. 그래서 탄력 {{c.farms.market.flexibility}}로 작게 둡니다.
- 전국 출하량 = 경쟁 농가 풀(약 {{n(exR.farms.length)}}곳, 실제 농가의 1/1000)의 공판장 출하분 × 수확기 곡선 × 작황 + **전날 내가 공판장에 낸 물량**. 내가 많이 내면 다음 날 값이 내려갑니다.
- 하루 변동: 표준편차 {{c.farms.market.dailyNoiseSd}} (자료의 추세 대비 흔들림 0.09~0.13). 지수는 {{c.farms.market.minIndex}}~{{c.farms.market.maxIndex}} 사이로 자릅니다.
- 소매 기준가(고객이 생각하는 값)는 지수의 {{c.farms.market.smoothingDays}}일 이동 평균을 씁니다. 도매는 매일 출렁이고 소매는 천천히 따라갑니다.
- 제철이 아니면 지수는 1이고, 대신 제철 외 배수 {{eco.outOfSeasonPriceMultiplier}}를 씁니다 (09장).

### 공판장 경락가

```
경락 기대가 = 기준가 × 시세 지수 × 경락 비율 (작물별, 복숭아 {{arate("peach")}} · 반시 {{arate("bansi")}} · 그 밖 {{m.auctions.priceModel.baseRate}}) × 시장 값 배수 (산지 공판장 1, 대구 북부 {{market("daegu_bukbu").priceMultiplier}})
오늘 경락가 = 경락 기대가 × 하루 변동 (표준편차 {{m.auctions.priceModel.sd}}, 품위·경매 분위기)
내 손에 남는 값 = 경락가 × (1 − 수수료) − 하차비 − 운송비(단위당 {{m.auctions.transportPerUnitKm}}원 × 거리)
내 상자의 값 = 오늘 경락가 × 신선도 가치 × 크기 등급 배수
```
경락 비율은 소비자 기준가 대비 산지 공판장 낙찰가 비율입니다. 반시·복숭아·대추·미나리는 aT 공판장 경락 자료(2024)로 맞췄고 (`auctions.json` `priceModel.cropRates`, `docs/api/analysis-2024.md`), 나머지 작물은 추정치 {{m.auctions.priceModel.baseRate}}입니다.

### 크기 등급

같은 날 같은 공판장에서도 큰 과일이 훨씬 비쌉니다. 청도농협 2024년 복숭아 4kg 상자 (`content/grades.json`, 같은 날 평균 대비 값):

{{table(["등급", "물량 비중", "값 배수"], m.grades.crops.peach.grades.map((g) => [g.name, pct(g.share), f(g.priceFactor)]))}}

하루 수확한 상자의 등급 구성은 날마다 달라집니다 (크기 점수 표준편차 {{m.grades.dailyScoreSd}}). 그래서 같은 농가라도 공판장에 낸 묶음 값이 평균보다 20% 안팎 오르내립니다. 평균은 1이라 오래 보면 소득은 같습니다. 풍년·흉년은 모든 농가의 과일 크기를 함께 바꾸므로 등급 배수가 아니라 시세 지수에 들어갑니다. 반시도 등급표가 있지만 크기 표시가 물량의 11%뿐이라 미검증입니다. 등급표가 없는 작물은 배수 1입니다.

### 선별: 등급별로 판로 나누기

시나리오의 `sales.sortGrades`를 켜면 수확을 등급별 묶음으로 나눕니다 (등급표가 있는 복숭아·반시만, 수확 단위당 {{m.grades.sorting.hoursPerUnit}}시간 더 듦).

| 판로 | 선별 안 함 | 선별함 |
|---|---|---|
| 온라인 | 평균 상품, 섞인 상자 | 오늘 팔릴 만큼(최근 7일 하루 평균)을 큰 등급부터 채운 등급의 **등급 상품**. 값과 고객 기준가 × 등급 배수^{{m.grades.sorting.onlinePriceElasticity}} (복숭아 특대 {{f(Math.pow(m.grades.crops.peach.grades[0].priceFactor, m.grades.sorting.onlinePriceElasticity))}}배). 그 등급 이상 중 가장 작은 것부터 보냄 |
| 선물 세트·기업 주문 | 섞인 상자 | 큰 등급부터 |
| 공판장 | 섞인 상자 (등급 배수 그대로) | 온라인 몫은 남기고 큰 등급부터 (큰 과일 웃돈) |
| 마트 납품·직매장·산지유통인 | 섞인 상자 | 작은 등급부터 (값이 등급과 무관) |

받은 상자가 상품 정보의 등급보다 작으면 만족도가 {{m.grades.sorting.gapPerLogGrade}} × ln(보여 준 등급 ÷ 받은 등급)만큼 깎입니다. 선별 안 한 섞인 상자는 평균(1)으로 팔기 때문에 평균보다 작은 날 깎입니다.

{{(() => { const rows = []; const res = {}; for (const sort of [false, true]) { const y = year(run(EX, s => { s.player.sales.sortGrades = sort; }, `sort:${sort}`), 2); const q = y.days.reduce((a, d) => ({ n: a.n + d.quality.onlineOrders, g: a.g + d.quality.shortfallSum, sh: a.sh + d.quality.shownSum }), { n: 0, g: 0, sh: 0 }); res[sort] = y.income; rows.push([sort ? "선별함" : "선별 안 함", n(y.units.online), y.units.online ? won(y.rev.online / y.units.online) : "—", man(y.rev.auction), q.n ? f(q.sh / q.n) : "—", q.n ? f(q.g / q.n, 3) : "—", `**${man(y.income)}**`]); } return table(["", "온라인 판매", "단위당 온라인 매출", "공판장 매출", "보여 준 등급 (복숭아·반시)", "주문당 만족도 감점", "농업소득"], rows) + "\n\n" + (res[true] > res[false] ? `예시 농장 2년 차에는 선별이 ${man(res[true] - res[false])} 더 남았습니다. 큰 과일은 웃돈을 주는 공판장과 등급 상품으로, 작은 과일은 값이 같은 마트·직매장으로 보낸 몫입니다.` : `예시 농장 2년 차에는 선별이 ${man(res[false] - res[true])} 덜 남았습니다. 이 해에는 등급 상품 웃돈보다 공판장에서 잃은 큰 과일 웃돈이 컸습니다.`) + " 세 시드 결과는 설계 기록 10-20절."; })()}}

등급별로 값이 다른 온라인 상품을 여러 개 함께 파는 것과, 관리 수준으로 크기를 바꾸는 것은 다음 단계입니다 (`docs/plans/quality.md` Q2, 작업 순서 3-2).

### 공판장 하루 배정량

공판장은 아무리 많이 내도 다 받아 주지 않습니다. 산지 공판장은 출하 예약으로 농가별 물량을 나누고, 경매는 하루 한 번이라 처리할 수 있는 양에 한계가 있습니다. 한꺼번에 많이 내면 그날 내 물건 값도 깎입니다.

```
한 공판장에 하루 낼 수 있는 단위 = 하루 배정량(kg) ÷ 단위 무게         (작물마다 따로)
내 경락가 = 오늘 경락가 × (1 − 다 채울 때 하락 비율 × 오늘 채운 비율)
```
- 배정량을 다 쓰면 출하 봇은 **다음으로 좋은 공판장**, 납품처, 직매장, 마지막으로 산지유통인 순으로 넘깁니다.
- 그래서 풍년에 수확이 몰리면 물량 일부가 산지유통인에게 헐값으로 갑니다. 저장고나 직거래 판로가 이 물량을 받아 줄 수 있습니다 (09장).
- 공판장이 문을 닫는 달(청도 공판장은 12~4월)에는 연중 여는 대구 북부 도매시장만 남습니다.

{{T.auctions()}}

### 수확 뒤 신선도: 계절에 따라 다름

수확물은 묶음마다 **쌓인 노화**(실제 일수 환산)를 가집니다. 판매 회차마다 실제 {{f(perGameDay / cal.sessionsPerDay, 2)}}일만큼, 하루에 {{f(perGameDay, 2)}}일 늘어납니다.

```
상온 하루 노화 = {{f(perGameDay, 2)}}일 × {{c.calendar.roomTemperature.q10}}^((그 달 기온 − {{c.calendar.roomTemperature.referenceC}}℃) ÷ 10)      ({{c.calendar.roomTemperature.minRate}}~{{c.calendar.roomTemperature.maxRate}}배로 제한)
저장고 하루 노화 = {{f(perGameDay, 2)}}일 (온도 일정)
상품 가치 = 1 (노화 ≤ 최상품 일수) → 보관 일수까지 직선으로 {{"최소 가치"}}까지 떨어짐 → 보관 일수를 넘으면 폐기
```
- 작물의 상온 보관 일수는 **{{c.calendar.roomTemperature.referenceC}}℃ 기준**입니다 (저장 연구에서 흔히 쓰는 "상온 20±2℃" 조건). 기온이 10℃ 오르면 {{c.calendar.roomTemperature.q10}}배 빨리 상합니다.
- 달별 상온 창고 온도는 평년 월평균기온으로 봅니다: {{c.calendar.roomTemperature.monthlyC.map((x, i) => `${i + 1}월 ${x}℃`).join(", ")}}.
- 반올림하지 않습니다. 예전에는 보관 일수를 게임 일수로 반올림해 두릅(3일)은 +43%, 대추(10일)는 −14%처럼 오차가 컸습니다.

{{T.freshness()}}

**하루는 오전·오후 {{cal.sessionsPerDay}}회차로 나눕니다.** 한 달이 게임 {{cal.daysPerMonth}}일이라 게임 하루가 실제 {{f(perGameDay, 1)}}일이고, 회차 하나는 실제 {{f(perGameDay / cal.sessionsPerDay, 1)}}일입니다.
- 오전: 노화 → 수확 → 고객 절반의 주문 → 공판장·납품·직매장 출하
- 오후: 노화 → 나머지 고객 주문 → 다음 회차 전에 상할 물량 처분. 공판장·납품의 하루 한도는 오전과 나눠 씁니다.
- 게임 일 0.5 미만이면 **오전에 팔지 않으면 오후에 상합니다**. 0.5~1이면 오후까지 팔 수 있고, 다음 날 아침에는 상합니다. 여름 복숭아·자두·살구가 상온에서 여기에 해당합니다.
- 출하 봇은 내일 아침 전에 상할 물량 가운데 오후 온라인 주문에 쓸 만큼만 남기고 오전에 처분합니다. 오후까지 기다리면 신선도만 떨어지기 때문입니다.


### 일손 배분

오늘 필요한 작업 시간(관리분 + 수확분 + 가격 조사)을 아래 순서로 채웁니다.

1. **가족**: 가족 월 시간 합 ÷ {{cal.daysPerMonth}}일까지
2. **계약한 계절근로자(E-8)**: 계약 시간까지. 일이 없어도 임금을 줍니다 (08장)
3. **하루 단위 인력**: 싼 곳부터, 그 달에 구할 수 있는 시간까지
4. 그래도 남으면 **못 한 작업**. 못 한 비율만큼 **오늘 수확을 놓칩니다** (밭에서 물러지거나 떨어짐)

{{T.dayLabor()}}

농번기({{eco.labor.peakMonths.join("·")}}월)에는 일용 시급이 오르고 구할 수 있는 시간이 줄어듭니다.

### 출하 봇: 어디로 팔까

매일 수확 뒤 창고를 봅니다.
1. 온라인 판매를 하면 **최근 7일 하루 평균 온라인 판매량 × `onlineReserveDays`({{exS.player.sales.onlineReserveDays}}일)** 만큼 남겨 둡니다.
2. 나머지를 **오늘 순수취가(단위당 내 손에 남는 값)가 높은 판매처부터** 한도까지 냅니다: 공판장 · 유통업체 납품 · 직매장 · 산지유통인.
3. 남은 보관 기간이 `localStoreWhenDaysLeft`({{exS.player.sales.localStoreWhenDaysLeft}}일) 이하인 재고는 같은 순서로 처분합니다.
4. 보관 기간이 지나면 폐기합니다.

산지유통인은 어떤 작물이든, 언제든, 얼마든 사 가지만 값이 가장 낮습니다 (정산 즉시). 산지유통인은 사 간 물량을 {{market(eco.collector.resellMarket).name}}에 되팔기 때문에, **그 시장 순수취가 × {{eco.collector.priceRate}}** 만 줍니다. 운송비·하차비·수수료를 산지유통인이 떠안으므로 풍년에 값이 떨어지면 매입가는 더 크게 떨어지고, 늘 그 시장에 직접 내는 것보다 쌉니다. 다른 판로가 다 찼을 때의 마지막 출구입니다.

## 예시 계산

### 복숭아 수확량 (1년 차)

- 밭 {{exS.player.plots.peach}}칸 × 1칸 하루 평균 {{f(dailyYieldPerPlot("peach"), 3)}}박스 = 하루 평균 {{f(exS.player.plots.peach * dailyYieldPerPlot("peach"), 1)}}박스
- 수확기 곡선: {{crop("peach").harvestMonths.map(mo => `${mo}월 × ${f(seasonCurve("peach", mo))}`).join(", ")}}
- 1년 차 작황 × {{f(yearShock("peach", 1))}}, 2년 차 × {{f(yearShock("peach", 2))}} (반시는 1년 차 × {{f(yearShock("bansi", 1))}}, 2년 차 × {{f(yearShock("bansi", 2))}})
- 그래서 1년 차 8월 하루 수확량 ≈ {{f(exS.player.plots.peach * dailyYieldPerPlot("peach") * seasonCurve("peach", 8) * yearShock("peach", 1), 1)}}박스

### 어느 하루: 1년 차 7월 3일

{{(() => { const d = day(44); const idx = d.marketIndex["peach"]; const p = crop("peach"); const exp = p.basePrice * idx * arate("peach"); const mk = market(d.auctionSales.find(a => a.crop === "peach")?.market ?? "saecheongdo"); const net = exp * (1 - mk.feeRate) - mk.handlingPerUnit - m.auctions.transportPerUnitKm * mk.distanceKm; const lines = [
`- 복숭아 시세 지수 **${f(idx)}** → 경락 기대가 ${won(p.basePrice)} × ${f(idx)} × ${arate("peach")} = **${won(exp)}**`,
`- 그날 순수취가가 가장 높은 공판장 ${mk.name}: 수수료 ${pct(mk.feeRate)}, 하차 ${won(mk.handlingPerUnit)}, 운송 ${won(m.auctions.transportPerUnitKm * mk.distanceKm)} → 순수취가 **${won(net)}**`,
`- 산지유통인: ${market(eco.collector.resellMarket).name} 순수취가 × ${eco.collector.priceRate} = ${won(colPrice("peach", idx))}`,
`- 이날 실제 공판장 출하: ${d.auctionSales.map(a => `${crop(a.crop).name} ${a.qty}단위 @ ${won(a.price)} (${market(a.market).name})`).join(", ") || "없음"}`,
`- 이날 납품: ${d.retailSales.map(a => `${crop(a.crop).name} ${a.qty}단위 @ ${won(a.price)} (${c.sellerTypes.find(x => x.id === a.buyer).name})`).join(", ") || "없음"}`,
`- 일손: 필요 ${f(d.labor.required, 1)}시간 = 가족 ${f(d.labor.family, 1)} + 일용 ${f(d.labor.day, 1)} + 못 함 ${f(d.labor.shortage, 1)}`,
]; return lines.join("\n"); })()}}

경락가는 하루 변동 때문에 기대가와 다릅니다. 납품가는 시세 지수를 따라가지만 하루 변동이 없습니다 (04장).

### 1년 차 판매처별 결과

{{table(["판매처", "수량", "매출", "단위당"], [["온라인", Y1.units.online, Y1.rev.online], ["공판장·도매시장", Y1.units.auction, Y1.rev.auction], ["유통업체 납품", Y1.units.retail, Y1.rev.retail], ["직매장", Y1.units.local, Y1.rev.local], ["산지유통인", Y1.units.collector, Y1.rev.collector]].map(([k, u, r]) => [k, n(u), man(r), u ? won(r / u) : "—"]))}}

공판장이 수량의 {{pct(Y1.units.auction / Y1.units.produced)}}를 받습니다. 온라인 단위당 값이 높은 것은 고객이 낸 택배비가 매출에 들어가고, 판매가 자체도 소매가이기 때문입니다 (대신 수수료·포장·택배비가 나감).

### 일손

1년 차 필요 노동 {{n(Y1.labor.required)}}시간 중 가족이 {{n(Y1.labor.family)}}시간을 했습니다. 부부 월 {{exS.player.profile.family.reduce((a, x) => a + x.maxHoursPerMonth, 0)}}시간이면 1.85ha 과수원은 고용 없이 됩니다. 가장 바쁜 5월(적과)과 10월(반시 수확)에도 가족 시간 안입니다. 혼자라면 이야기가 다릅니다 (08장).

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `crops.json` `season` | 위 | 공판장 자료의 달별 반입량·경락가 비율 (수확기 곡선과 철 값) |
| `farms.json` `market.flexibility` · `yearFlexibility` | {{c.farms.market.flexibility}} · {{c.farms.market.yearFlexibility}} | 가격 신축성 (며칠 사이 물량, 그해 작황). 클수록 물량에 값이 크게 흔들림 |
| `farms.json` `market.seasonPeakiness` | {{c.farms.market.seasonPeakiness}} | 자료 없는 작물의 수확기 곡선 뾰족함 |
| `farms.json` `market.yearShockSd` | {{c.farms.market.yearShockSd}} | 해마다 작황 변동 |
| `farms.json` `market.dailyNoiseSd` · `smoothingDays` | {{c.farms.market.dailyNoiseSd}} · {{c.farms.market.smoothingDays}}일 | 하루 변동, 소매 기준가 이동 평균 |
| `auctions.json` `priceModel` | 비율 기본 {{m.auctions.priceModel.baseRate}} (작물별 cropRates), 변동 {{m.auctions.priceModel.sd}} | 경락가 |
| `auctions.json` `markets[]` | 위 표 | 운영 달, 수수료, 하차비, 거리, 정산, 하루 배정량 `dailyCapKg`, 다 채울 때 값 하락 `bulkDiscount` |
| `economy.json` `collector.priceRate`, `resellMarket` | {{eco.collector.priceRate}}, {{eco.collector.resellMarket}} | 산지유통인 값 (되파는 시장 순수취가 대비) |
| `economy.json` `labor.dayLabor[]` · `peakMonths` | 위 표 | 하루 단위 인력 |
| 시나리오 `sales` | 예비 {{exS.player.sales.onlineReserveDays}}일, 공판장 {{exS.player.sales.useAuction ? "씀" : "안 씀"}}, 납품 {{exS.player.sales.useRetail ? "씀" : "안 씀"}} | 출하 봇 설정 |

## 선택과 손익

- **온라인 예비 일수**를 늘리면 품절로 놓치는 주문이 줄지만, 오래 둔 재고의 신선도가 떨어지고 일부는 직매장·산지유통인으로 헐값에 나갑니다.
- **풍년에는 공판장 배정량이 막힙니다.** 배정량을 넘은 물량은 산지유통인으로 갑니다. 반시 매입가는 평년(지수 1) {{won(colPrice("bansi", 1))}}, 지수 0.8이면 {{won(colPrice("bansi", 0.8))}}으로, 시세보다 더 크게 떨어집니다. 공판장을 여러 곳 쓰고, 납품처·직거래를 늘리는 것이 대책입니다.
- **공판장을 끄면** 물량이 납품·직매장 한도에 막혀 산지유통인으로 몰립니다. 소규모 직거래 농가가 아니면 손해입니다.
- **풍년**에는 수량이 늘어도 값이 떨어져 매출이 생각만큼 늘지 않습니다. 이때 저장고가 값을 합니다 (09장).

## 확인 상태

- 가격 신축성 {{c.farms.market.flexibility}}, 경락 비율: 반시·복숭아·대추·미나리는 aT 경락 자료(2024)로 맞춤, 나머지 {{m.auctions.priceModel.baseRate}}은 추정치.
- 청도 공판장 3곳은 보도로 확인, 취급 품목·운영 달·수수료·하루 배정량은 추정치. 대구 북부 도매시장 수수료는 청과 법정 상한 7%.
- 노임: 공공형 계절근로 시급, 일용 시급은 추정치 (`labor.verified: false`).
- 상온 보관 일수: 딸기(상온 1~2일)와 청도반시(15~20℃에서 6일 안팎에 연화)는 연구 자료, 나머지는 추정치. 월 기온은 대구 평년값 근사(6월 23.2℃만 확인), q10 {{c.calendar.roomTemperature.q10}}은 일반 범위.
