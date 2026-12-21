# 청도 농장 경제 시뮬레이터 (프로토타입)

화면 없이 경제 규칙만 돌려 보는 도구입니다. 나중에 게임의 `shared/economy`로 옮겨 씁니다.

```bash
npm run validate          # 콘텐츠 데이터 검사 (--all: 미검증 경고까지)
npm run sim               # 1년 시뮬레이션 (--customers 10000 --seed 7 --scenario 경로)
npm run crops             # docs/crop-calendar.md 재배력 표 생성
npm test                  # 확장성·재현성·성능 테스트
```

## 데이터만으로 확장하기

`content/<종류>/` 폴더에 JSON 파일을 하나 넣으면 코드 수정 없이 반영됩니다.

| 추가할 것 | 위치 | 연결 방식 |
|---|---|---|
| 작물 | `content/crops/*.json` | `category`로 기존 페르소나 수요와 판매자 취급 품목에 자동 연결 |
| 페르소나 | `content/personas/*.json` | `share` 비율로 고객 수 배분 (합계는 자동 정규화) |
| 판매자 유형 | `content/sellerTypes/*.json` | `categories`나 `crops`로 취급 품목 지정 |
| 결정 요인 | `content/factors/*.json` | 페르소나 `weights`, 판매자 `attributes`에 같은 id로 값 추가 (없으면 0/기준값) |
| 품목군 | `content/categories/*.json` | 작물·페르소나·판매자가 id로 참조 |

잘못된 참조(없는 작물, 요인 등)는 `npm run validate`와 시뮬레이션 시작 시 오류로 막힙니다.

## 구매 결정 공식

```
지불의사 = 기준가 × 작물선호 × (1 + Σ 요인가중치 × (판매자 요인값 − 기준값) + 관계가중치 × 관계점수)
이득     = 지불의사 − 가격민감도 × (판매가 + 고객 부담 택배비) + 작은 무작위 값
```
필요도가 1 이상인 고객만 검토하고, 노출된 상품 중 이득이 가장 큰 상품을 예산 안에서 1단위 삽니다.

## 주의
- 작물 재배 시기·기간은 일반 재배력 기준 대략값이며 `verified: false`입니다. 청도군 농업기술센터 자료로 확인 후 `true`로 바꾸세요.
- 가격, 수수료, 택배비는 게임 밸런스용 임시값입니다.
