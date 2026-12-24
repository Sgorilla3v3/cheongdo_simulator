# 청도 농장 경제 시뮬레이터 (프로토타입)

설계 진행 보고: [docs/DESIGN.md](docs/DESIGN.md)
규칙 설명서 (기획자 노트, 창업 단계 순, 숫자 자동 생성): [docs/manual/](docs/manual/README.md) — `npm run manual`로 다시 만듭니다.

화면 없이 경제 규칙만 돌려 보는 도구입니다. 나중에 게임의 `shared/economy`로 옮겨 씁니다.

```bash
npm run validate          # 콘텐츠 데이터 검사 (--all: 미검증 경고까지)
npm run sim               # 시뮬레이션 결과를 터미널 표로 (시나리오 이름: npm run sim -- orchard-gift · --seed 7 --years 2 --day 60)
npm run report -- orchard-gift   # 시드 42·7·99 보고서를 docs/reports/에 마크다운으로 (--years 3 --seeds 42,7)
npm run balance                  # 밸런스 기준표 (정보 수준은 시드 10개, 약 1분. --quick은 시드 3개)
npm run manual            # 기획자 노트 숫자 다시 채우기 (-- --check: 낡았으면 실패)
npm run crops             # docs/crop-calendar.md 재배력 표 생성
npm run campaign          # 지역별 잠재 고객, 사업 단계 × 광고 채널별 획득 고객·CAC (--budget 500000 --channel naver_shopping_ads)
npm test                  # 확장성·재현성·성능 테스트
```

## 데이터만으로 확장하기

`content/<종류>/` 폴더에 JSON 파일을 하나 넣으면 코드 수정 없이 반영됩니다.

| 추가할 것 | 위치 | 연결 방식 |
|---|---|---|
| 작물 | `content/crops/*.json` | `category`로 기존 페르소나 수요와 판매자 취급 품목에 자동 연결. `farming`(10a 기준 수량·경영비·노동 시간)을 주면 밭 1칸(1a) 값이 자동 계산됨 |
| 페르소나 | `content/personas/*.json` | `share` 비율로 고객 수 배분 (합계는 자동 정규화) |
| 판매자 유형 | `content/sellerTypes/*.json` | `categories`나 `crops`로 취급 품목 지정. `buyer`를 주면 로컬 납품처도 됨 (온라인에서는 경쟁자) |
| 결정 요인 | `content/factors/*.json` | 페르소나 `weights`, 판매자 `attributes`에 같은 id로 값 추가 (없으면 0/기준값) |
| 품목군 | `content/categories/*.json` | 작물·페르소나·판매자가 id로 참조 |
| 시즌 이벤트 | `content/calendar.json`의 `events` | 월·일, 대상 태그·품목군·작물·판매처, 필요도·예산·가격 민감도 배수 |
| 농가 판매 성향 | `content/farmerPersonas/*.json` | 판매처 비중, 작물·품목군별 선택 배수와 재배 규모, 온라인 가격 행동 |
| 작물의 경쟁 농가 | `crops.json`의 `supply` | 재배 농가 비율, 평균 규모, 지역 집중도. 없으면 경쟁 농가와 시세 변동 없음 |
| 광고 채널 · 공판장 | `content/adChannels/*.json` · `content/auctions/*.json` | 같은 형식의 항목을 넣으면 합쳐짐 |
| 고객 관리 채널 | `economy.json`의 `crm.channels` | 운영 시작 단계, 가입률, 관계·이탈 유예·회원가 효과 |
| 보관 장비 | `content/storage/*.json` (`storage.json`과 합쳐짐) | 종류(예냉·저온·CA), 작물별 보관 기간, 용량, 설치비, 보조율, 전기료. 시나리오 `player.storage`로 설치 |
| 가격 정보 수준 · 브랜드 전략 | `content/intelLevels/*.json` · `content/brandStrategies/*.json` (`pricing.json`과 합쳐짐) | 정보 수준: 보는 것(경쟁 상품·도매 시세), 오차, 주기, 조사 시간, 구독료. 브랜드: 가격 배수, 구매 요인 보너스, 이벤트 점수, 포장비. 시나리오 `player.pricing`의 `intel`·`brand`로 선택 |
| 지원사업 | `content/supportPrograms.json`, `content/supportPrograms/*.json` | 자격(나이·영농 경력·교육·사업 단계), 선정률, 효과(정착 지원금·대출·비용 절감·실비·단위 지원) |

잘못된 참조(없는 작물, 요인 등)는 `npm run validate`와 시뮬레이션 시작 시 오류로 막힙니다.

## 구매 결정 공식

```
기준가   = 0.7 × 시세 기준가 + 0.3 × 지난번 이 작물에 낸 가격 (처음이면 시세 기준가)
지불의사 = 작물선호 × (기준가 × (1 + 상품 항 + 원물 항) + 포장 몫 × (1 + 상품 항 + 포장 항))
           원물 항 = 품질·신선도·원산지, 포장 항 = 포장 품격(선물 세트만), 상품 항 = 평점·관계·브랜드
이득     = 지불의사 − 가격민감도 × (판매가 + 고객 부담 택배비 + 0.5 × 지난번보다 오른 금액)
고를 무게 = 노출 × exp(이득 ÷ (온도 × 기준가)),  사지 않음 무게 1   (확률 선택, 로짓)
```
- 자기 소비: 필요도가 1 이상인 고객만 검토하고, 일반 상품 중 하나를 무게에 비례한 확률로 고르거나 사지 않습니다 (예산 안에서 1단위).
- 나를 아는 고객과 나를 모르는 수요가 같은 식을 씁니다 (DESIGN 10-32).
- 선물: 명절에 선물 태그 고객이 확률로 선물을 삽니다. 온라인이면 선물 세트끼리(내 것 + 경쟁 농가) 비교합니다.
- 자세한 것은 `docs/DESIGN.md` 5-2, 10-26 ~ 10-28, 10-32, 기획자 노트 부록 A.
플레이어 판매가는 가격 정보 수준으로 추정한 시세 × 브랜드 배수입니다 (`content/pricing.json`, 설계 문서 7-2).

## 고객 획득 (지역 · 사업 단계 · 광고)

- `content/regions.json`: 2025년 시도별 인구 × 1/1000 = 잠재 고객, 청도 기준 거리·배송일·추가 운임
- `content/businessStages.json`: 사업 단계별 사용 가능한 채널과 신뢰 배수
- `content/adChannels.json`: 지인 홍보, 시식 행사, 지역 커뮤니티, SNS 게시물·광고(인스타그램), 쇼핑 검색 광고(네이버), 체험단, 기업 영업
- 페르소나의 `channelAffinity`: 채널별 반응도. **새 페르소나는 반응도가 0보다 큰 채널이 하나 이상 있어야** 검사를 통과합니다.

```
도달(실제 사람) = 예산 ÷ 단가 (CPM·CPC·고정비)
지역·페르소나 배분 ∝ 남은 잠재 고객 × 채널 반응도 (거리 제한 채널은 범위 안 지역만)
첫 구매 기대값 = 도달 × 클릭률 × 전환율 × 사업 단계 신뢰 × 거리 효율 × 남은 잠재 고객 비율
실제 인원     = 기대값 × 랜덤 가중치(평균 1) → 확률적 반올림으로 정수
```

## 지원사업 비교

```bash
npm run sim -- --scenario content/scenarios/no-support.json
```
default 시나리오에서 지원사업만 뺀 것입니다. 설계와 결과는 [docs/DESIGN.md](docs/DESIGN.md) 7-1절을 보세요.

## 주의
- 작물 재배 시기·기간은 일반 재배력 기준 대략값이며 `verified: false`입니다. 청도군 농업기술센터 자료로 확인 후 `true`로 바꾸세요.
- 가격, 수수료, 택배비는 게임 밸런스용 임시값입니다.

## 가족 노동 비교 (부부 2인 기본 · 1인)

```bash
npm run sim -- --scenario content/scenarios/orchard-solo.json
```
orchard 시나리오를 혼자 하는 경우입니다. 시나리오의 `profile.family`에 가족과 각자 월 최대 노동 시간을 넣습니다. 설계와 결과는 [docs/DESIGN.md](docs/DESIGN.md) 8-2-1절을 보세요.

- 개발 환경 구성: [docs/SETUP.md](docs/SETUP.md)
- 추가 개발 목록: [docs/ROADMAP.md](docs/ROADMAP.md)
- 작업 기록 (시각 순): [docs/WORKLOG.md](docs/WORKLOG.md)
- 시나리오 보고서: [docs/reports/](docs/reports/README.md)
- 동작 로직 그림: [docs/OVERVIEW.md](docs/OVERVIEW.md)
- 작업 시작 방법 (내 컴퓨터·클라우드): [CLAUDE.md](CLAUDE.md)
