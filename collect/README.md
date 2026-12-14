# collect — ① 카테고리 수집 · ③ 브랜드별 재수집 (담당: 여은)

| 파일 | 내용 |
| --- | --- |
| `n8n/WF-A_collect.json` | 승재님 WF-A에서 **① 자리**를 수집 노드로 바꾼 것 |
| `n8n/SUB-3_recollect.json` | 승재님 SUB-3에서 **③ 자리**를 재수집 노드로 바꾼 것 |
| `src/*.js` | 위 두 워크플로의 Code 노드 원본. `_collect.js`는 수집 공통 도구(기본값 `COLLECT`) |
| `build.py` | `n8n/*.json`(승재)을 읽어 `src/*.js`를 끼워 `collect/n8n/`에 씀. `n8n/` 파일은 고치지 않음 |
| `run_local.js`, `lib/engine.js` | n8n 없이 **같은 코드**로 실제 API를 불러 CSV로 저장 (백테스트 데이터용) |
| `test_collect.js` | 가짜 API 테스트. 결과를 은지님 `s4_score.js`·`backtest_local.js`, 승재님 `a_pick_posts.js`·`b_evidence.js`에 그대로 넣어 형식 확인 |
| `env.example` | 로컬 수집기 키 자리 (복사해서 `.env`로) |

## 흐름

**① 카테고리 수집** (WF-A, `설정 정리` 다음)
**12/12부터 n8n WF-A는 ①을 쓰지 않습니다.** 블로그·카페·YouTube 카테고리 수집은 `n8n/` WF-F·WF-G·WF-H가 매일 받아 blog_posts·cafe_posts·youtube_posts 탭에 쌓고, WF-A ②가 지난 4주를 셉니다 (SPEC 3장 6). 아래 ① 코드(`c1_*.js`)는 로컬 실행기(`run_local.js`)용으로 남아 있습니다. settings `category_queries` 검색어마다 YouTube(최신순 4페이지 × 50). 블로그·카페는 받지 않음(n8n WF-F·WF-G가 매일 받아 blog_posts·cafe_posts 탭에 쌓음) → 4주(`posts_from`~`posts_to`) 밖 글 버림, 같은 URL 하나만 → **posts 탭을 비우고 새로 씀** → 승재님 ②로.

- **블로그·카페는 ①에서 받지 않음 (12/12 승재 결정):** 월요일 한 번 최신순으로는 블로그·카페 모두 4주 중 1~5일치뿐이고 카페는 날짜도 없어서, `n8n/` WF-F(블로그)·WF-G(카페)가 매일 06:00·18:00 최신 1,000개씩 받아 브랜드까지 뽑아 탭에 쌓음 (SPEC 3장 6)
- **카페 규칙**은 이제 n8n WF-G(`n8n/dev/src/f_cafe_new.js`)에서 적용 — (`_collect.js` 기본값, settings에 키가 있으면 그 값): `cafe_cap` 5 = 카페 한 곳(주소 `cafe.naver.com/{카페ID}/…`의 첫 칸)의 글은 검색어별 최신 5개까지. `cafe_exclude_ids` = `joonggonara`·`baramkor`·`purple4jqa5`·`trtransaction`, `cafe_exclude_words` = 카페 이름에 '중고'·'거래'. settings `cafe_exclude`는 쉼표로 구분한 카페 ID(넣으면 기본 ID 목록 대신 씀). 실행 요약 stats의 excluded_cafes·over_cap에 뺀 수

**③ 브랜드별 재수집** (SUB-3, WF-A·WF-D가 같은 형식으로 부름)

1. YouTube search.list: 검색어 변형을 **하나씩 따로**, 영상 ID로 중복 제거. 백테스트는 기간을 **16주씩** 나눠 전부(최대 10페이지).
   라이브(SPEC 9장, 12/14 순서): ① `s3_prepare.js`는 브랜드명 검색 첫 페이지만 ② `s3_more_pages.js`가 첫 페이지 날짜로 브랜드명 검색 다음 페이지를 추정만큼 배정 ③ `s3_continue.js`(이어 받기 계획)가 실제로 쓰고 남은 예산으로 덜 받은 검색을 다시 추정해 이어 받고(+ 여유 1), 남으면 다른 표기·제품명 검색 첫 페이지(`first: true`, 빈 pageToken)(예산 `yt_live_budget_units` 8,500은 다음 페이지까지 셈). 다 못 받은 검색은 버림.
   지난주에도 지금 방식으로 센 브랜드(weekly `count_method = v3`가 13주 다 있음)는 **최근 3주만** 세고 그 전 주는 기록을 씀(`yt_recent_weeks`). 검색 기간은 16주 그대로, 3주 전보다 옛 영상이 5개 이상 나오면 멈춤(12/14: 3주 기간 검색은 영상이 19% 더 나와 G가 부풂). 16주 500개를 넘는 속도면 **큰 브랜드**(`over_cap` 행, `yt_big_per_16w`)
2. videos.list: 설명란 전체·조회수·댓글 수 (검색 결과 설명은 잘려 있어서)
3. 제목+설명란에 검색어 변형이 **단어로** 있고 **한글이 있는** 영상만(해외 광고·동명이인 제외, 12/9)('포들'은 '포들러스'에 안 걸림, 조사는 붙어도 됨, '메노킨 버블팩'은 '#메노킨버블팩'에도 걸림), 업로드 날짜(한국)의 주 월요일로 셈. 영상 없는 주도 `0` 행. 샤르드는 `멜라필`·`마스크`가 같이 있어야 셈(SPEC 7장)
4. 데이터랩: 브랜드당 1번, 기간 전체. 응답에 없는 주는 `0`
5. 라이브만: 근거 링크 = YouTube·블로그·카페 최신 10개씩
6. weekly 탭(기준 `key`), links 탭(기준 `url`)에 덮어쓰기 → 브랜드마다 `{ brand, status, weekly_rows, link_rows, failed_sources, errors }` 반환

실패 처리: 소스가 실패하면 그 소스 행은 안 씀 + `status: failed`. 라이브에서 브랜드명 검색을 예산 때문에 다 못 받으면 그 브랜드 YouTube 실패. 백테스트에서 YouTube가 10페이지를 받고도 남았으면(500개 초과, 잘림) 실패로 봄 → `src/_collect.js`의 `yt_window_weeks`를 줄이고 `python3 collect/build.py`. 모든 브랜드 YouTube 실패(할당량 소진 등)는 멈춤 → WF-E 알림.

### 올영 랭킹 (은지님 "올영 모니터링" 제안, 12/6 추가)
뷰틱스랩(beauticslab.com)이 공개하는 **올리브영 페이셜팩 주간 TOP 100**을 받습니다 (`collect/src/oy_requests.js` → `oy_rows.js`).
- 주소: `/marketing/weekly-rankings/{연}/{ISO 주차}/facial-pack`. 아카이브는 **2026-03-09 주부터** (그 전 주는 404. 월간은 2025-12부터)
- 실행일(월요일) 기준 **지난주·그 전 주** 2페이지를 받음. 랭킹은 주가 끝난 뒤 올라와서 월요일 아침엔 지난주가 아직 없을 수 있음 → 없으면 건너뛰고 다음 주에 채워짐
- 칸 (`oy_ranking`, 덮어쓰기 기준 `key` = `week_start|rank`): `week_start` · `rank` · `rank_change`(▲ +, ▼ −, `-` 0) · `brand` · `product` · `product_id`(올리브영 상품번호) · `price` · `rating` · `reviews` · `reviews_added` · `url` · `collected_at`
- `rank_change`는 사이트 표시 그대로라 "새로 진입"을 따로 표시하지 않음. 첫 진입은 지난 주 행들과 비교해서 판단
- **출처·이용:** robots.txt는 `/marketing` 허용. 이용약관은 "개인적 용도, 허가 없는 상업적 복제·배포 금지" → 과제(비상업)에만 쓰고, 한 주에 2페이지만 받고(요청 사이 2.5초), 발표·리포트에 출처(뷰틱스랩, 원자료 올리브영)를 적음
- n8n 연결: WF-A의 '올영 랭킹 요청 → 올영 랭킹 페이지(Text) → 올영 랭킹 행 → oy_ranking 쓰기' (12/9, 노드 코드는 위 두 파일 그대로). WF-B '이미 큰 브랜드'가 이 탭으로 최근 8주 중 6주 이상 + 처음 들어온 지 8주 지난 브랜드를 Top에서 뺌(SPEC 4장). 과거 주는 `run_local.js oy --from`으로 받아 탭에 붙여 넣음

## n8n에 넣기

1. **키(credential) 2개 추가** — 이름을 SPEC 9장 그대로
   - `youtube_api`: 종류 **Query Auth**, Name `key`, Value = YouTube Data API v3 키
   - `naver_openapi`: 종류 **Custom Auth**, JSON (NAVER API HUB 키)
     ```json
     { "headers": { "X-NCP-APIGW-API-KEY-ID": "Client ID", "X-NCP-APIGW-API-KEY": "Client Secret" } }
     ```
2. **시트 머리글** (1행)
   - weekly: `brand, week_start, source, metric, value, query, collected_at, key` ← 맨 뒤 **key** 꼭
   - links: `link_id, brand, source, url, title, description, published_at, views, comments, has_utm`
   - posts: `source, query, url, title, description, published_at`
3. `n8n/` 대신 **`collect/n8n/`의 SUB-3, WF-A**를 Import (나머지 순서·설정은 `n8n/README.md` 그대로). 노드마다 키 선택.
4. 테스트: settings 탭 `run_date`를 고정하고 SUB-3 먼저(WF-D에서 `backtest_brands = 메노킨`), 그다음 WF-A 수동 실행.

승재님이 `n8n/dev/build.py`로 `n8n/*.json`을 다시 만들면 `python3 collect/build.py`도 다시 돌리면 됩니다.

## 로컬에서 돌리기 (n8n 없이)

```bash
cp collect/env.example collect/.env
```

`collect/.env`에 키를 채운 뒤 (레포 맨 위 폴더에서)

```bash
node collect/run_local.js backtest --brands 메노킨 --dry
```

```bash
node collect/run_local.js backtest --brands 메노킨
```

```bash
node score/backtest_local.js --weekly collect/out/weekly_backtest.csv --brands 메노킨
```

- `--dry`: API를 부르지 않고 요청 수·할당량만 추정. 메노킨(69주 × 검색어 2개)은 YouTube 검색 10번 = 적어도 1,000유닛. 2026-12-03에 4개 브랜드 전체를 다시 받을 때 약 4,300유닛(하루 10,000).
- 라이브 형식으로 몇 브랜드만: `node collect/run_local.js brands --brands "메노킨=MENOKIN|메노킨 버블팩" --run-date 2026-12-07` → `collect/out/weekly_live.csv`, `links.csv`
- ①만: `node collect/run_local.js category --run-date 2026-12-07` → `collect/out/posts.csv`
- 같은 key는 덮어써서 여러 번 돌려도 행이 늘지 않음. `collect/out/`은 git에 안 올라감 → 결과 CSV는 시트 weekly 탭에 붙여 넣어 공유.

- 올영 랭킹: `node collect/run_local.js oy --run-date 2026-12-07` (지난주·그 전 주), 지난 주들은 `oy --from 2026-03-09 --to 2026-11-23` → `collect/out/oy_ranking.csv`. 받은 페이지는 `collect/out/oy_cache/`에 저장해 다시 안 받음

## 테스트

```bash
node collect/test_collect.js
```

```bash
python3 collect/build.py && python3 n8n/dev/validate.py collect/n8n
```

## API 키 만드는 곳

- **YouTube Data API v3**: Google Cloud Console → 프로젝트 → API 및 서비스 → 라이브러리에서 "YouTube Data API v3" 사용 → 사용자 인증 정보 → API 키 (키 제한: YouTube Data API v3만)
- **네이버 검색 + 검색어 트렌드**: 개발자센터(developers.naver.com)는 2026-07-31부터 검색·데이터랩 **신규 발급이 끝나서** 목록에 없습니다. 대신 **네이버 클라우드 플랫폼 콘솔 → NAVER API HUB → Subscription에서 이용 신청 → Application 등록**에서 "NAVER 검색"의 **블로그**, **카페**와 "Data Lab"의 **검색어 트렌드**를 고르고 → [인증 정보]의 Client ID·Secret. 주소는 `naverapihub.apigw.ntruss.com` (블로그 `/search/v1/blog`, 카페 `/search/v1/cafearticle`, 트렌드 `POST /search-trend/v1/search`)
- 비용: YouTube Data API는 유료 요금제가 없음(할당량을 넘으면 그날 막힘). NAVER API HUB는 **현재 한시적 무료**이고 월 한도(검색 775,000건, 검색어 트렌드 50,000건)에 닿으면 자동 차단. HUB Application의 [한도 및 알림]에서 월·일 한도를 더 낮게 걸어 둘 수 있음
- 할당량: YouTube 하루 10,000유닛(search 100, videos 1) · 네이버 API HUB 키당 초당 50회
