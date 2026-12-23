# 06. 가격 정하기

## 현실에서는

직거래를 시작한 농가는 처음엔 "이 정도면 팔리겠지" 하고 감으로 값을 매깁니다. 팔릴까 걱정해 싸게 붙이는 경우가 많습니다. 조금 지나면 오픈마켓에서 경쟁 상품을 하나하나 눌러 보고, 공판장 경락가나 KAMIS(농산물유통정보) 도매 시세를 매일 확인하게 됩니다. 규모가 커지면 가격 수집 프로그램을 쓰거나 도매시장 데이터를 연동합니다. 시세를 잘 아는 농가는 마트 납품 협상에서도 덜 깎이고, 값이 바닥인 날에는 출하를 하루 미룹니다.

## 게임 규칙

### 내 가격

```
추정 시세 = (정보 수준이 보는 값) × (1 + 치우침) × 오차(평균 1, 표준편차 = 정보 수준의 오차)
내 가격   = 추정 시세 × 브랜드 가격 배수 × 시나리오 가격 배수
```
- 추정 시세는 정보 수준의 **주기**마다 다시 정하고, 그 사이에는 그대로 둡니다. 감으로 매기면 한 달에 한 번만 바꿉니다.
- 정보 수준이 보는 값: 기준가만(감) · 오늘 온라인 경쟁 상품 표본의 중앙값(직접 조사) · 도매 시세 × 기준가(공판장 시세) · 둘의 평균(자동 수집 이상).
- 제철이 아니면 기준가 × {{eco.outOfSeasonPriceMultiplier}}가 출발점입니다.
- 가격 고정 모드(`mode: fixed`)는 시세를 보지 않고 기준가 × 배수만 씁니다 (조사 시간·구독료 없음).

### 내 가격이 쓰이는 곳

| 어디 | 효과 |
|---|---|
| 온라인 게시 가격 | 고객의 이득 계산에 들어감 (05장) |
| 온라인 노출 | 나를 잘 모르는 고객(관심·첫 구매)은 가격 비교로 찾음: 노출 × (1 − {{m.pricing.priceComparison.sensitivity}} × 고객 가격 민감도 × (내 가격 ÷ 경쟁 중앙값 − 1)), {{m.pricing.priceComparison.min}}~{{m.pricing.priceComparison.max}}배. 재구매·추천 고객과 고객 관리 채널 가입자는 해당 없음 |
| 직매장 | 가격과 하루 판매 한도 (04장) |
| 납품 협상 | 정보 수준의 협상 보정 (04장) |
| 공판장 출하 시기 | 도매 시세를 매일 보는 수준만: 오늘 시세가 최근 7일 평균 × 기준보다 낮으면 보관 여유가 있는 물량의 출하를 미룸 |

### 가격 정보 수준

{{T.intel()}}

- 사업 단계가 안 되면 고른 수준 아래에서 쓸 수 있는 가장 높은 수준으로 자동으로 내려갑니다.
- 조사 시간은 가격을 다시 정하는 날마다 **재고가 있는 작물 수 × 작물당 시간**만큼 가족 노동에 더해집니다.

### 고객의 기준가 기억

```
기준가 = (1 − {{m.pricing.referenceMemory.weight}}) × 시세 소매 기준가 + {{m.pricing.referenceMemory.weight}} × 이 고객이 지난번 이 작물에 낸 가격
지난번보다 비싸면, 오른 금액 × {{m.pricing.referenceMemory.lossAversion}}을 치르는 값에 더 얹어 계산 (손실 회피)
```
할인으로 들어온 고객은 정가를 비싸게 느끼고, 값을 올리면 오른 금액의 {{1 + m.pricing.referenceMemory.lossAversion}}배만큼 아깝게 느낍니다. 처음 사는 고객에게는 기억이 없습니다.

## 예시 계산

### 가격을 한 번 정하는 과정 (공판장 시세 확인, 1년 차 7월 3일, 복숭아)

{{(() => { const d = day(44); const p = d.pricing.prices["peach"]; const lv = intel(exS.player.pricing.intel); const idx = d.marketIndex["peach"]; return [
`1. 정보 수준: ${lv.name} → 보는 값 = 기준가 ${won(crop("peach").basePrice)} × 오늘 도매 지수 (가격을 다시 정한 날의 값)`,
`2. 오차 ±${pct(lv.noiseSd, 1)}, 치우침 ${pct(lv.bias)} → 추정 시세 **${won(p.estimate)}** (오늘 도매 지수는 ${f(idx)})`,
`3. 브랜드 ${brand(exS.player.pricing.brand).name} × ${brand(exS.player.pricing.brand).priceIndex}, 시나리오 배수 × ${exS.player.priceMultiplier} → 내 가격 **${won(p.price)}**`,
`4. 그날 온라인 경쟁 상품 중앙값 ${won(p.market)} → 중앙값 대비 ${pct(p.price / p.market - 1, 1)}`,
`5. 관심 단계의 알뜰 주부(가격 민감도 ${f(persona("thrifty_parent").priceSensitivity.mean)})에게 보이는 정도: × ${f(Math.min(m.pricing.priceComparison.max, Math.max(m.pricing.priceComparison.min, 1 - m.pricing.priceComparison.sensitivity * persona("thrifty_parent").priceSensitivity.mean * (p.price / p.market - 1))))}, 특산물 마니아(${f(persona("local_fan").priceSensitivity.mean)}): × ${f(Math.min(m.pricing.priceComparison.max, Math.max(m.pricing.priceComparison.min, 1 - m.pricing.priceComparison.sensitivity * persona("local_fan").priceSensitivity.mean * (p.price / p.market - 1))))}`,
].join("\n"); })()}}

### 정보 수준과 브랜드를 바꿔 보면 (예시 농장, 시드 {{exS.seed}}, 2년 차)

{{(() => { const rows = []; const combos = [["fixed", "auction_watch", "market", "가격 고정"], ...m.pricing.intelLevels.map(l => ["followMarket", l.id, "market", l.name]), ...m.pricing.brandStrategies.filter(b => b.id !== "market").map(b => ["followMarket", "auction_watch", b.id, `${intel("auction_watch").name} · ${b.name}`])]; for (const [mode, iv, br, label] of combos) { const r = run(EX, s => { s.player.pricing = { mode, intel: iv, brand: br }; }, `pricing:${mode}:${iv}:${br}`); const y = year(r, 2); let e = 0, k = 0; for (const d of y.days) for (const p of Object.values(d.pricing.prices)) { e += Math.abs(p.price / p.market - 1); k++; } rows.push([label, n(y.units.online), y.units.online ? won(y.rev.online / y.units.online) : "—", k ? pct(e / k, 1) : "—", man(y.rev.retail), f(y.equityEnd), `**${man(y.income)}**`]); } return table(["전략", "온라인 판매", "단위당 온라인 매출", "중앙값과 차이", "납품 매출", "브랜드 신뢰", "농업소득"], rows); })()}}

읽는 법:
{{(() => { const inc = (iv) => year(run(EX, s => { s.player.pricing = { mode: "followMarket", intel: iv, brand: "market" }; }, `pricing:followMarket:${iv}:market`), 2).income; const g = inc("gut"), w = inc("auction_watch"); return g < w ? `- **감**으로 매기면 시세보다 싸게 붙여 온라인은 많이 팔지만, 납품가가 깎이고 남는 게 적습니다 (공판장 시세 확인보다 ${man(w - g)} 적음).` : `- 이 시드에서는 **감**이 공판장 시세 확인보다 ${man(g - w)} 더 남았습니다. 싸게 붙여 온라인으로 많이 판 만큼 값이 낮은 공판장(복숭아 경락 비율 ${arate("peach")})에 덜 냈기 때문입니다. 공판장 값이 낮을수록 "싸게 많이 파는" 쪽이 덜 손해입니다. 정보 수준이 가격을 정할 때 공판장에 냈을 때의 순수취가를 고려하지 않는 한계이기도 합니다 (설계 기록 10-17·10-18절, 작업 노트 A8).`; })()}}
- 정보 도구는 **규모가 커야** 본전입니다. 구독료는 매달 나가지만, 협상 보정과 출하 시기 판단의 이득은 물량에 비례합니다.
- 가격 차이가 소득 차이보다 작게 보이는 것은 물량의 절반 이상이 공판장으로 가기 때문입니다. 공판장 값은 내가 정할 수 없습니다.
- 한 시드의 결과라 몇십만 원 차이는 운입니다. 여러 시드 평균은 설계 기록 7-2절에 있습니다.

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `pricing.json` `intelLevels[]` | 위 표 | 보는 것, 표본, 오차, 치우침, 주기, 조사 시간, 구독료, 협상, 출하 시기, 사업 단계 |
| `pricing.json` `priceComparison` | 민감도 {{m.pricing.priceComparison.sensitivity}}, {{m.pricing.priceComparison.min}}~{{m.pricing.priceComparison.max}}배, 직매장 {{m.pricing.priceComparison.localElasticity}} | 가격 비교 노출 |
| `pricing.json` `referenceMemory` | 비중 {{m.pricing.referenceMemory.weight}}, 손실 회피 {{m.pricing.referenceMemory.lossAversion}} | 기준가 기억 |
| `economy.json` `outOfSeasonPriceMultiplier` | {{eco.outOfSeasonPriceMultiplier}} | 제철 외 가격 |
| 시나리오 `pricing` · `priceMultiplier` | {{exS.player.pricing.mode}} · {{exS.player.pricing.intel}} · {{exS.player.pricing.brand}} · × {{exS.player.priceMultiplier}} | 가격 모드, 정보 수준, 브랜드, 추가 배수 |

## 선택과 손익

| 선택 | 좋아지는 것 | 나빠지는 것 |
|---|---|---|
| 정보 수준을 올림 | 시세에 맞는 가격, 납품가, 출하 시기 | 조사 시간 또는 구독료 |
| 시세보다 싸게 (가격 배수 < 1) | 신규 고객 노출, 판매량, 직매장 판매량 | 단가, 나중에 값을 올릴 때 손실 회피 |
| 시세보다 비싸게 | 단가 | 신규 고객 노출, 직매장 판매량 (단골은 덜 영향) |
| 가격을 자주 바꿈 | 시세 추종 | (지금은 비용 없음. 고객 신뢰 하락은 다음 과제) |

## 확인 상태

- 정보 수준별 오차·치우침·협상 보정·구독료, 노출 민감도, 기억 비중·손실 회피 계수는 모두 **게임 밸런스용 추정치**입니다.
- 손실 회피는 행동경제학의 일반적 결과(손실을 이득보다 크게 느낌)를 단순화한 것입니다.
