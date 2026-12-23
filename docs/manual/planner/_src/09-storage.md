# 09. 투자: 저장고

## 현실에서는

수확기에는 값이 싸고, 제철이 끝나면 비싸집니다. 저장고는 그 차이를 사는 장비입니다. **예냉기**는 수확 직후 과일 온도를 빨리 내려 상온에서도 오래 가게 하고, **저온저장고**는 몇 주~몇 달을 버티게 하며, **CA 저장고**(산소·이산화탄소 조절)는 감·사과 같은 작물을 반년 가까이 둡니다. 시설은 비싸지만 농산물 산지유통시설 지원사업으로 절반가량을 보조받는 경우가 많습니다. 저장고가 항상 이득은 아닙니다. 흉년에는 수확기 값이 이미 높아서 넣을 이유가 없고, 전기료는 매달 나갑니다.

## 게임 규칙

### 장비

{{T.storage()}}

- **보관 기간**은 실제 일수로 적고, 묶음마다 쌓인 노화도 실제 일수로 셉니다 (게임 하루 = 실제 {{f(perGameDay, 2)}}일). 저장고는 온도가 일정해 하루에 {{f(perGameDay, 2)}}일씩, 상온은 그 달 기온에 따라 빠르거나 느리게 쌓입니다 (03장). 작물별로 따로 적은 값이 없으면 상온 보관 기간 × 기본 배수.
- **최상품 유지 비율**: 보관 기간 중 이 비율까지는 상품 가치가 최상, 그 뒤로 떨어집니다. 상온은 작물의 최상품 일수를 씁니다.
- 예냉기는 용량이 없습니다. 있으면 저장고에 못 들어간 수확물도 상온 보관 기간이 × {{eq("precooler").defaultMultiplier}}, 저장고에 넣은 물량은 보관 기간 × {{eq("precooler").storedBonus}}.
- CA 저장고는 작물별 기간을 적은 작물만 받습니다.

### 수확물 넣기

수확한 날 아래가 모두 맞으면 저장고에 넣고, 아니면 상온 창고에 둡니다.
1. 저장고에 빈 kg이 있다 (보관 기간이 가장 긴 장비부터 채움)
2. 그 작물의 저장 보관 기간이 **남은 제철 기간보다 길다** (제철 뒤까지 버틸 수 있어야 의미가 있음)
3. 공판장 시세를 매일 보는 정보 수준이면: 오늘 시세 지수 ≤ `fillBelowIndex`({{exS.player.storage.fillBelowIndex}}). 값이 이미 높은 날은 넣지 않고 바로 판다

### 저장 물량 내보내기

- **제철 뒤에 팔 수 있는 만큼만 잡아 둡니다.** 제철 뒤에 여는 공판장의 하루 배정량 합(반시는 {{market("daegu_bukbu").name}} {{Math.floor(market("daegu_bukbu").dailyCapKg / crop("bansi").farming.unitKg)}}상자) × (최상품 남은 일수 − 남은 제철 일수)가 잡아 둘 수 있는 양입니다. 이를 넘는 물량은 제철 중에 나눠 풉니다. 붙잡아 뒀다가 제철 뒤에 한꺼번에 내놓으면 공판장이 받지 못해 산지유통인에게 헐값으로 넘어가기 때문입니다.
- 시세 지수가 `releaseAboveIndex`({{exS.player.storage.releaseAboveIndex}}) 이상으로 뛰면 그날 풀어 팝니다.
- **제철이 끝나면** 받아 주는 만큼(배정량) 빨리, 최상품 기간이 끝나기 전에 내보냅니다.
- 팔 때는 상하기 가장 가까운 묶음부터 (선입선출이 아니라 **유통기한 우선**).
- 제철 외 가격: 온라인·직매장·납품 기준가 × {{eco.outOfSeasonPriceMultiplier}}. 공판장 중 1년 내내 여는 **{{market("daegu_bukbu").name}}** ({{market("daegu_bukbu").distanceKm}}km, 수수료 {{pct(market("daegu_bukbu").feeRate)}})이 제철 외 도매 출구입니다. 청도 공판장은 제철에만 엽니다.

### 돈

| | 손익 | 현금 |
|---|---|---|
| 설치 | 감가상각: 자부담 ÷ 내용연수, 매일 나눠서 | 설치 달 1일에 자부담 전액 |
| 보조 | 자부담 = 설치비 × (1 − 보조율) | |
| 전기·유지 | 저장 물량이 있는 날, 장비 월 전기료 ÷ {{cal.daysPerMonth}}. 예냉기는 수확한 날 | 같음 |

## 예시 계산

### 설치

{{table(["장비", "설치비", "보조", "자부담 (설치 날 현금)", "연 감가상각", "월 전기·유지"], exS.player.storage.equipment.map(x => { const e = eq(x.id); const own = e.capex * x.count * (x.subsidized ? 1 - e.subsidyRate : 1); return [`${e.name} × ${x.count}`, man(e.capex * x.count), x.subsidized ? pct(e.subsidyRate) : "없음", man(own), man(own / e.usefulLifeYears), man(e.powerPerMonth * x.count)]; }))}}

### 냉장 단기 보관

저장고는 제철 뒤를 노린 저장에만 쓰지 않습니다. 저장하지 않는 수확분도 **빈자리에 냉장 보관**하고 평소처럼 팝니다 (`storage.coldHold`). 저장용 자리를 먼저 채우고, CA 저장고는 저장용으로 아낍니다. 8월 복숭아는 상온에서 {{f(roomShelfInMonth("peach", 8), 1)}}일({{f(roomShelfInMonth("peach", 8) / perGameDay, 1)}}게임일)이면 상하지만, 저온저장고에 넣으면 {{storageDays(eq("cold_storage"), crop("peach"))}}일({{f(storageDays(eq("cold_storage"), crop("peach")) / perGameDay, 1)}}게임일)을 버팁니다.

예냉기의 용량은 **하루 처리량** {{n(eq("precooler").capacityKg)}}kg입니다. 이를 넘는 수확분은 예냉 없이 들어갑니다.

### 반시 한 상자의 길

{{(() => { const b = crop("bansi"); const cold = eq("cold_storage"); const pre = eq("precooler"); const coldDays = storageDays(cold, b); const g = (d) => f(d / perGameDay, 1); return [
`- 상온 (20℃ 기준 ${b.shelfLifeDays}일): 10월 기온이면 실제 ${f(roomShelfInMonth("bansi", 10), 1)}일 = ${g(roomShelfInMonth("bansi", 10))}게임일, 11월이면 ${f(roomShelfInMonth("bansi", 11), 1)}일 = ${g(roomShelfInMonth("bansi", 11))}게임일. 예냉기가 있으면 × ${pre.defaultMultiplier}`,
`- 저온저장고: 실제 ${coldDays}일 = **${g(coldDays)}게임일** (온도가 일정해 달과 무관), 예냉 후 넣으면 × ${pre.storedBonus}. 최상품은 그중 ${pct(cold.peakShare)}`,
`- CA 저장고: 실제 ${storageDays(eq("ca_storage"), b)}일 = ${g(storageDays(eq("ca_storage"), b))}게임일`,
`- 반시 제철은 ${b.harvestMonths.join("·")}월(${b.harvestMonths.length * cal.daysPerMonth}게임일). 저장고에는 **제철이 끝난 뒤까지 버틸 때만** 넣으므로, 저온저장고(${g(coldDays * pre.storedBonus)}게임일, 예냉 포함)에는 제철이 ${Math.floor(coldDays * pre.storedBonus / perGameDay)}게임일 이하로 남은 날, 곧 ${(() => { const left = b.harvestMonths.length * cal.daysPerMonth - Math.floor(coldDays * pre.storedBonus / perGameDay); const mo = b.harvestMonths[Math.floor(left / cal.daysPerMonth)]; return `${mo}월 ${left % cal.daysPerMonth + 1}일`; })()}부터 수확한 상자만 들어갑니다. 그 전 수확분은 상온(또는 예냉)으로 제철 안에 팝니다.`,
`- 12월에 풀면 기준가 ${won(b.basePrice)} × ${eco.outOfSeasonPriceMultiplier} = ${won(b.basePrice * eco.outOfSeasonPriceMultiplier)} 기준으로 팝니다. 대구 도매시장 경락 기대가는 × 경락 비율 ${arate("bansi")} × 대구 북부 값 배수 ${market("daegu_bukbu").priceMultiplier} = ${won(b.basePrice * eco.outOfSeasonPriceMultiplier * arate("bansi") * market("daegu_bukbu").priceMultiplier)}`,
`- 2년 차 수확기 반시 시세 지수는 풍년(작황 × ${f(yearShock("bansi", 2))})이라 평균 ${f((() => { const xs = exR.days.slice(84).filter(d => b.harvestMonths.includes(d.month)).map(d => d.marketIndex.bansi); return xs.reduce((a, x) => a + x, 0) / xs.length; })())}. 같은 상자를 수확기에 팔았을 때보다 상자당 경락 기대가가 약 ${won(b.basePrice * arate("bansi") * (eco.outOfSeasonPriceMultiplier - (() => { const xs = exR.days.slice(84).filter(d => b.harvestMonths.includes(d.month)).map(d => d.marketIndex.bansi); return xs.reduce((a, x) => a + x, 0) / xs.length; })()))} 높습니다.`,
].join("\n"); })()}}

### 예시 농장 결과

| | 1년 차 | 2년 차 |
|---|---|---|
| 반시 작황 | × {{f(yearShock("bansi", 1))}} (흉년) | × {{f(yearShock("bansi", 2))}} (풍년) |
| 저장고에 넣은 단위 | {{n(Y1.storage.placed)}} | {{n(Y2.storage.placed)}} |
| 저장고에서 판 단위 | {{n(Y1.storage.soldFromStorage)}} | {{n(Y2.storage.soldFromStorage)}} |
| 제철 외에 판 단위 | {{n(Y1.storage.offSeason)}} | {{n(Y2.storage.offSeason)}} |
| 전기·유지 | {{man(Y1.cost("storagePower"))}} | {{man(Y2.cost("storagePower"))}} |
| 감가상각 (전체, 과수원 포함) | {{man(Y1.cost("depreciation"))}} | {{man(Y2.cost("depreciation"))}} |

1년 차는 흉년이라 수확기 시세가 높아(지수 ≥ {{exS.player.storage.fillBelowIndex}}인 날이 많아) 저장고를 덜 채웠습니다. 2년 차 풍년에는 값이 떨어져 저장고가 찼습니다. 저장고의 값어치는 풍년에, 그리고 **제철 뒤에 팔 곳이 얼마나 있느냐**에 달려 있습니다. 반시는 제철 뒤 공판장이 대구 한 곳({{Math.floor(market("daegu_bukbu").dailyCapKg / crop("bansi").farming.unitKg)}}상자/일)뿐이라 많이 잡아 둘 수 없습니다.

### 장비 조합 비교 (예시 농장, 2년)

{{(() => { const combos = [["없음", []], ["저온저장고 (보조)", [{ id: "cold_storage", count: 1, installMonth: 1, subsidized: true }]], ["예냉기 + 저온저장고 (보조)", exS.player.storage.equipment], ["CA 저장고 (보조)", [{ id: "ca_storage", count: 1, installMonth: 1, subsidized: true }]], ["저온 + CA (보조)", [{ id: "cold_storage", count: 1, installMonth: 1, subsidized: true }, { id: "ca_storage", count: 1, installMonth: 1, subsidized: true }]], ["예냉기 + 저온저장고 (보조 없음)", exS.player.storage.equipment.map(e => ({ ...e, subsidized: false }))]]; return table(["장비", "자부담", "저장 판매 단위", "제철 외 판매", "1년 차 소득", "2년 차 소득", "2년 합계"], combos.map(([label, eqs]) => { const r = run(EX, s => { s.player.storage.equipment = eqs; }, `storage:${label}`); const y1 = year(r, 1), y2 = year(r, 2); return [label, man(y1.storage.investment), n(y1.storage.soldFromStorage + y2.storage.soldFromStorage), n(y1.storage.offSeason + y2.storage.offSeason), man(y1.income), man(y2.income), `**${man(y1.income + y2.income)}**`]; })); })()}}

- 농업소득에는 설치비가 감가상각으로만 들어갑니다. 현금으로는 설치한 해에 자부담 전액이 나갑니다 (01장의 현금 바닥).
{{(() => { const none = run(EX, s => { s.player.storage.equipment = []; }, "storage:없음"); const g = (eqs, key) => { const r = run(EX, s => { s.player.storage.equipment = eqs; }, key); const inc = year(r, 1).income + year(r, 2).income - year(none, 1).income - year(none, 2).income; const own = year(r, 1).storage.investment; const dep = exS.player.storage.equipment.length ? eqs.reduce((a, x) => { const e = eq(x.id); return a + e.capex * x.count * (x.subsidized ? 1 - e.subsidyRate : 1) / e.usefulLifeYears; }, 0) * 2 : 0; return { inc, own, cashGain: inc + dep }; }; const sub = g(exS.player.storage.equipment, "storage:예냉기 + 저온저장고 (보조)"); const nos = g(exS.player.storage.equipment.map(e => ({ ...e, subsidized: false })), "storage:예냉기 + 저온저장고 (보조 없음)"); return [
`- **현금으로 본전 찾기**: 소득 증가분에 감가상각(현금이 안 나가는 비용)을 더한 것이 저장고가 2년간 벌어 준 현금입니다. 예냉기 + 저온저장고는 보조를 받으면 ${man(sub.cashGain)}을 벌어 자부담 ${man(sub.own)}의 ${pct(sub.cashGain / sub.own)}를 회수했고, 보조가 없으면 자부담 ${man(nos.own)}의 ${pct(nos.cashGain / nos.own)}입니다.`,
`- 이 2년은 흉년 한 해와 풍년 한 해였습니다. 저장고 이익은 대부분 풍년에서 나오므로, 회수 속도는 풍년이 얼마나 자주 오느냐에 달려 있습니다. 게임에서는 설치 화면에 "몇 해 풍년이면 본전" 같은 회수 기간을 보여 주는 것을 권합니다.`,
`- CA 저장고는 받는 작물(${Object.keys(eq("ca_storage").days).map(id => crop(id).name).join("·")})이 적고 비쌉니다.`,
(() => { const list = [["없음", []], ["저온저장고 (보조)", [{ id: "cold_storage", count: 1, installMonth: 1, subsidized: true }]], ["예냉기 + 저온저장고 (보조)", exS.player.storage.equipment], ["CA 저장고 (보조)", [{ id: "ca_storage", count: 1, installMonth: 1, subsidized: true }]], ["저온 + CA (보조)", [{ id: "cold_storage", count: 1, installMonth: 1, subsidized: true }, { id: "ca_storage", count: 1, installMonth: 1, subsidized: true }]]].map(([label, eqs]) => { const r = run(EX, s => { s.player.storage.equipment = eqs; }, `storage:${label}`); return [label, year(r, 1).income + year(r, 2).income]; }).sort((a, b) => b[1] - a[1]); const none = list.find(x => x[0] === "없음")[1]; return `- ${list[0][0] === "없음" ? "이 표에서는 **저장고가 없을 때** 2년 소득이 가장 높습니다." : `이 표에서 2년 소득이 가장 높은 조합은 **${list[0][0]}** 입니다 (저장고 없음보다 ${man(list[0][1] - none)}).`} 예시 농장의 예냉기 + 저온저장고는 ${(() => { const v = list.find(x => x[0] === "예냉기 + 저온저장고 (보조)")[1] - none; return v > 0 ? `${man(v)} 낫습니다` : `오히려 ${man(-v)} 못합니다`; })()}.`; })(),
].join("\n"); })()}}
- 한 시드 결과입니다. 여러 시드 평균은 설계 기록 7-3절에 있습니다.

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `storage.json` `equipment[]` | 위 표 | 종류, 용량, 기본 배수, 예냉 보너스, 최상품 비율, 작물별 기간, 설치비, 내용연수, 보조율, 전기료 |
| `economy.json` `outOfSeasonPriceMultiplier` | {{eco.outOfSeasonPriceMultiplier}} | 제철 외 가격 |
| `auctions.json` `daegu_bukbu` | 12개월, 수수료 {{pct(market("daegu_bukbu").feeRate)}}, 값 배수 {{market("daegu_bukbu").priceMultiplier}} | 제철 외 도매 출구 |
| 시나리오 `storage.equipment[]` | | 장비, 대수, 설치 달, 보조 여부 |
| 시나리오 `storage.fillBelowIndex` · `releaseAboveIndex` | {{exS.player.storage.fillBelowIndex}} · {{exS.player.storage.releaseAboveIndex}} | 넣는 기준, 제철 중 푸는 기준 |

## 선택과 손익

| 선택 | 좋아지는 것 | 나빠지는 것 |
|---|---|---|
| 저온저장고 | 풍년 값 방어, 제철 외 판매, 온라인 품절 감소 | 설치 현금, 전기료, 흉년에는 놂 |
| 예냉기 추가 | 상온 물량도 오래 감 (출하 여유) | 설치비, 수확일 전기료 |
| CA 저장고 | 반시·모과·양파 반년 저장, 설 선물 시즌 | 비쌈, 받는 작물이 적음 |
| 보조 사업 기다림 | 자부담 절반 | 설치가 늦어짐 |
| 넣는 기준을 낮춤 (`fillBelowIndex` ↓) | 아주 쌀 때만 넣음 | 저장고가 덜 참 |

## 확인 상태

- 저장 기간·설치비·보조율·전기료: 모두 **추정치** (`verified: false`). 저온 저장 기간은 농촌진흥청 저장 기술 자료의 일반 범위, 설치비는 업체 견적 수준을 가정.
- CA 저장 반시 110일은 청도 감 CA 저장 사례(설 출하) 기준의 추정치.
- 제철 외 가격 배수 {{eco.outOfSeasonPriceMultiplier}}는 단순화한 값입니다. 실제로는 작물·시기마다 다릅니다.
