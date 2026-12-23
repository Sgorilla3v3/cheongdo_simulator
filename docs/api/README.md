# 외부 자료 API 정리

공공데이터포털에서 받는 자료와 그 명세서를 모아 둡니다. 원본 명세서(xlsx)는 API별 폴더에 두고, 여기에는 **실제로 쓰는 것만** 요약합니다.
인증키는 저장소 폴더의 `.env`에만 적습니다 (`.env.example` 참고, GitHub에 올라가지 않음). 공공데이터포털은 해외 IP를 막아서 **내 컴퓨터에서만** 받을 수 있습니다.

| API | 받는 명령 | 저장 폴더 | 원본 명세서 |
|---|---|---|---|
| 전국 공영도매시장 정산정보 (15141809) | `npm run fetch-auction -- auto --push` | `data/auction/` | `katSale/` |
| 전국 산지공판장 거래정보 (15156054) | `npm run fetch-origin -- auto --push` | `data/origin/` | `originTrialHall/` |

**받을 기간**: 실행하면 연도를 물어봅니다. `2025` · `2024-2025` · `2025-03~2025-06`처럼 입력하고, Enter만 누르면 2024년입니다. 묻지 않게 하려면 `--years 2024-2025`를 붙입니다. 이미 받은 날짜는 건너뛰고, 어제까지만 받습니다.
`fetch-auction`은 지난번에 고른 시장·품목(`data/auction/auto-choice.txt`)을 다시 씁니다. 새로 고르려면 `--rediscover`.

하루 호출 한도는 **API마다 따로** 셉니다 (키가 같아도). 개발계정 기준 공영도매시장 10,000건.

## 1. 전국 공영도매시장 정산정보 (`katSale`)

- 주소: `https://apis.data.go.kr/B552845/katSale/trades` (GET)
- 필수: `cond[whsl_mrkt_cd::EQ]` 도매시장코드, `cond[trd_clcln_ymd::EQ]` 정산일자 **하루** (`YYYY-MM-DD`, 기간 검색 없음)
- 선택: `cond[gds_lclsf_cd::EQ]`·`cond[gds_mclsf_cd::EQ]`·`cond[gds_sclsf_cd::EQ]` 품목, `cond[corp_cd::EQ]` 법인
- 응답에서 쓰는 것: `trd_clcln_ymd`, `whsl_mrkt_cd/nm`, `gds_*_cd/nm`, `grd_nm` 등급, `unit_nm`·`unit_tot_qty` 물량(kg), `totprc` 금액, `avgprc`·`lwprc`·`hgprc`
- 결과코드 `0`/`00` 정상, `03` 자료 없음
- 받은 것: 2024년 서울가락 110001 · 서울강서 110008 · 대구북부 220001 (`data/auction/auto-choice.txt`)

## 2. 전국 산지공판장 거래정보 (`originTrialHall`)

- 주소: `https://apis.data.go.kr/B552845/originTrialHall/dealings` (GET)
- 필수: `cond[clcln_ymd::EQ]` 정산일자 **하루** (`YYYYMMDD`), `cond[trhl_cd::EQ]` 공판장코드
- 선택: `cond[gds_lclsf_cd::EQ]`·`cond[gds_mclsf_cd::EQ]`·`cond[gds_sclsf_cd::EQ]` 품목
- 응답은 **경매 한 건 단위**: `scsbd_prc` 낙찰가, `qty` 물량, `unit_nm`·`unit_qty` 단위·단위중량, `unit_tot_qty` 단위총물량, `tot_prc` 총가격, `grd_nm` 등급, `sz_nm` 크기, `pkg_nm` 포장, `plor_nm` 원산지, `spmt_se` 출하구분, `scsbd_dt` 낙찰일시
- 공판장 코드표 158곳: `data/origin/halls.csv` (첨부 코드 xlsx에서 옮김). 청도 3곳이 기본값
  - 1108230054 청도농협 · 6158201146 청도농협경매식집하장 · 5158200978 대구경북능금농협청도지소
  - 근처: 5158200100 경산농협공판장 · 5048201400 대구경북원예농협 · 6158204838 밀양농협공판장지점
- 시뮬의 새청도농협·서청도농협·칠성농산 공판장은 코드표에 없음

## 품목 코드 (상품 대분류 + 중분류, 두 API 공통)

| 코드 | 품목 | 시뮬 작물 |
|---|---|---|
| 0604 | 복숭아 | peach |
| 0605 | 단감 | (참고) |
| 0606 | 떫은감 (반시·대봉·약시) | bansi (소분류 품종 "반시") |
| 0712 | 떫은감 (특용) | bansi |
| 0702 | 대추 | jujube |
| 1009 | 미나리 | minari |

이름에 같은 말이 들어 있어도 다른 작물: 0806 방울토마토(대추방울), 1304 셀러리(양미나리), 1308 파세리(향미나리), 0614 감귤.

## 폴더

```
docs/api/
  README.md                 ← 이 파일
  katSale/                  ← 공영도매시장 정산정보 명세서 xlsx
  originTrialHall/          ← 산지공판장 거래정보 명세서 xlsx, 코드 xlsx
```
