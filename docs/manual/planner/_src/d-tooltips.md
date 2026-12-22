# 부록 D. 게임 툴팁 후보: 구조를 알면 이득 보는 곳

게임 화면에서 플레이어가 스스로 발견하거나, 처음 마주칠 때 툴팁으로 알려 줄 "구조의 이득"입니다. 숫자는 지금 데이터로 계산합니다.

- **언제**: 툴팁을 띄울 상황(게임 이벤트)
- **툴팁**: 화면에 보여 줄 문구 초안
- **근거**: 이 노트의 장 또는 `docs/DESIGN.md` 절

## 택배와 신선도

| # | 언제 | 툴팁 | 근거 |
|---|---|---|---|
| 1 | 5kg 상품을 처음 택배로 보낼 때 | 반시 5kg은 포장재까지 {{f(parcelQuoteOf("bansi", 5).kg, 1)}}kg이라 {{parcelQuoteOf("bansi", 5).tier.name}} 운임({{won(parcelQuoteOf("bansi", 5).shipping)}})이에요. 4.5kg으로 담으면 {{parcelQuoteOf("bansi", 4.5).tier.name}}({{won(parcelQuoteOf("bansi", 4.5).shipping)}})으로 갑니다. | 05장, 10-9 |
| 2 | 첫 달 택배 정산 | 택배 계약 단가는 전월 물량으로 정해져요: {{c.economy.parcel.volumeRates.map(r => `${r.minMonthlyBoxes}상자~ ${won(r.base)}`).join(", ")}}. 물량을 모으면 상자당 운임이 내려갑니다. | 05장, 10-8 |
| 3 | 택배 주문을 받은 날 | 택배는 오늘 딴 상자부터 보내세요. 가장 싱싱한 상자가 가야 받는 날에도 싱싱합니다. 오래된 상자는 직매장·공판장으로. | 05장, 10-6 |
| 4 | 여름(기온 {{c.calendar.roomTemperature.referenceC}}℃ 넘는 달) 첫 택배 | 8월 복숭아를 그날 따서 보내도 1일 지역 {{f(arrivalValue(crop("peach"), 8, 1), 2)}}, 2일 지역 {{f(arrivalValue(crop("peach"), 8, 2), 2)}}, 제주(3일)는 {{f(arrivalValue(crop("peach"), 8, 3), 2)}}, 곧 상해서 도착해요. 보냉 포장은 상자당 {{won(parcelQuote(c.economy.parcel, crop("peach"), c.economy.parcel.methods[1], 100, 0).packaging - parcelQuote(c.economy.parcel, crop("peach"), c.economy.parcel.methods[0], 100, 0).packaging)}} 더 들지만 배송 중 노화가 × {{c.economy.parcel.methods[1].transitAging}}로 줄어요. | 05장, 10-6, 10-8 |
| 5 | 명절 2주 전 | 명절에는 택배 물량이 몰려 사고가 × {{c.economy.parcelAccidents.peakMultiplier}}로 늘어요. 파손되면 전액 환불하고 그 고객은 대개 떠납니다. 무른 과일은 완충재·보냉 포장을 고려하세요. | 05장, 10-7 |

## 보관

| # | 언제 | 툴팁 | 근거 |
|---|---|---|---|
| 6 | 같은 작물을 상온에 두고 계절이 바뀔 때 | 상온 보관 기간은 기온에 따라 달라요. 반시는 10월 상온에서 {{f(roomShelfInMonth("bansi", 10), 0)}}일, 11월에는 {{f(roomShelfInMonth("bansi", 11), 0)}}일 갑니다. | 03장, 10-4 |
| 7 | 저온저장고를 처음 설치했을 때 | 저장고는 제철 뒤를 노린 저장에만 쓰는 게 아니에요. 빈자리에 오늘 수확분을 냉장 보관하면 8월 복숭아가 {{f(roomShelfInMonth("peach", 8), 1)}}일 → {{storageDays(eq("cold_storage"), crop("peach"))}}일 갑니다. | 09장, 10-4 후속 |
| 8 | 제철이 끝나 갈 때 저장 물량이 있으면 | 제철이 지나면 기준가가 {{eco.outOfSeasonPriceMultiplier}}배로 올라요. 다만 제철 뒤 받아 주는 공판장이 적으니, 팔 수 있는 만큼만 붙잡아 두세요. | 09장 |

## 판로와 시세

| # | 언제 | 툴팁 | 근거 |
|---|---|---|---|
| 9 | 공판장 하루 배정량을 처음 다 채웠을 때 | 공판장은 농가마다 하루 배정량이 있고, 다 채울수록 그날 내 경락가가 최대 {{pct(market("saecheongdo").bulkDiscount)}} 깎여요. 여러 공판장에 나눠 내세요. | 03장, 10-3 |
| 10 | 시세가 떨어진 날 산지유통인이 찾아올 때 | 산지유통인은 대구 도매시장에 되팔아요. 운송·수수료를 떠안으니 값이 떨어질수록 더 싸게 사 갑니다 (반시 평년 {{won(colPrice("bansi", 1))}}, 지수 0.8이면 {{won(colPrice("bansi", 0.8))}}). 공판장 배정량이 남았다면 직접 내는 게 늘 낫습니다. | 03장, 10-5 |
| 11 | 풍년 해 수확기 | 풍년에는 공판장 배정량이 넘쳐 산지유통인에게 헐값으로 넘어가요. 저장고·마트 납품·직거래로 받아 낼 곳을 미리 만들어 두세요. | 03장, 10-5 |
| 12 | 가격을 처음 정할 때 | 감으로 정하면 시세와 어긋나요. 공판장 경락가·KAMIS 시세만 확인해도 (돈은 안 들고 시간이 들어요) 출하를 미루거나 납품 값을 협상할 수 있습니다. | 06장 |

## 브랜드와 선물 세트

| # | 언제 | 툴팁 | 근거 |
|---|---|---|---|
| 15 | 선물 브랜드·선물 세트를 처음 고를 때 | 선물 세트는 상자만 바꿔서는 못 만들어요. 브랜드 개발({{man(m.pricing.developmentProjects[0].cost)}}, {{m.pricing.developmentProjects[0].months}}개월)이 끝나야 포장 개발({{man(m.pricing.developmentProjects[1].cost)}}, {{m.pricing.developmentProjects[1].months}}개월)을 시작할 수 있어요. 추석에 팔려면 봄에는 시작하세요. | 07장, 10-10 |
| 16 | 선물 상자를 처음 주문할 때 | 상자는 {{n(m.pricing.giftSet.lotSize)}}개 단위로 인쇄해요({{won(m.pricing.giftSet.lotSize * m.pricing.giftSet.boxCost)}}). 포장재 지원사업으로 절반을 돌려받을 수 있어요. | 07장 |
| 17 | 반시 선물 세트가 있고 12월이 될 때 | 설 선물 반시는 저장해 둔 것뿐이에요. 저온저장고({{storageDays(eq("cold_storage"), crop("bansi"))}}일)로는 설까지 못 가고, CA 저장고({{storageDays(eq("ca_storage"), crop("bansi"))}}일)가 있어야 해요. 설에 팔 만큼은 미리 남겨 두세요. | 07장, 09장, 10-10 |
| 18 | 선물 시즌 {{m.pricing.giftSet.preorder.leadDays}}일 전 | 명절 예약을 받을 때예요. 선물 고객의 {{pct(m.pricing.giftSet.preorder.demandShare)}}는 미리 주문해요. 안 받으면 그 손님은 다른 농가에서 삽니다. 예약한 물건은 출하일까지 꼭 남겨 두세요. 못 보내면 그 손님은 돌아오지 않아요. | 07장, 10-11 |
| 19 | 백화점·마트에서 선물 세트 발주가 처음 올 때 | 납품하면 한 번에 많이 팔지만 수수료({{pct(m.pricing.giftSet.retail[0].commission)}}, 백화점)를 떼고, 안 팔린 세트는 반품돼요. 같은 재고를 온라인 선물 세트로 팔면 더 받을 수도 있어요. 남는 저장 물량이 있을 때 받으세요. | 07장, 10-12 |
| 20 | 명절 대목이 시작될 때 | 명절 전에는 값이 올라요. 얼마나 오를지는 해마다 달라요 (추석 +{{varRange("c.calendar.events[chuseok].priceLift", c.calendar.events.find(e => e.id === "chuseok").priceLift)}}, 설 +{{varRange("c.calendar.events[seollal].priceLift", c.calendar.events.find(e => e.id === "seollal").priceLift)}}). 이때 팔 재고를 남겨 두면 같은 물건을 더 받고 팝니다. | 07장, 10-13 |
| 21 | 기업 선물 주문이 처음 들어올 때 | 기업 주문은 한 번에 수십 세트지만, {{pct(m.pricing.giftSet.corporate.discount)}} 깎아 주고 받는 사람마다 택배비를 농가가 내요. 같은 재고로 온라인 선물 세트를 팔면 더 남을 수도 있어요. | 07장, 10-14 |

## 사람과 돈

| # | 언제 | 툴팁 | 근거 |
|---|---|---|---|
| 13 | 혼자 시작하는 설정을 고를 때 | 농사는 혼자 하기 어려워요. 같은 면적이면 부부 2인 농가의 농업소득이 혼자보다 높습니다 (고용 노동비가 줄어듦). | 08장 |
| 14 | 지원사업 공고가 뜬 달 | 창업 자금을 다 자기 돈으로 대는 농가는 드물어요. 지원사업에 선정되면 시설·포장재·택배비 일부를 보조받습니다. | 02장 |

## 툴팁 설계 메모

- 툴팁은 **처음 그 상황을 만났을 때 한 번** 띄우고, 다시 보려면 도감(창업 노트)에서 봅니다.
- 문구의 숫자는 게임 데이터에서 계산해 넣습니다 (이 부록처럼). 밸런스를 바꾸면 툴팁도 따라 바뀝니다.
- 구조를 **이미 활용한** 플레이어에게는 띄우지 않습니다 (예: 이미 4.5kg으로 담고 있으면 1번 생략).
- 새 구조를 추가하면 여기에 줄을 추가합니다 (부록 C 체크리스트).
