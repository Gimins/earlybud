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
settings `category_queries` 검색어마다 YouTube(최신순 4페이지 × 50) · 네이버 블로그·카페(최신순 100 × 3) → 4주(`posts_from`~`posts_to`) 밖 글 버림, 같은 URL 하나만 → **posts 탭을 비우고 새로 씀** → 승재님 ②로.

**③ 브랜드별 재수집** (SUB-3, WF-A·WF-D가 같은 형식으로 부름)

1. YouTube search.list: 검색어 변형을 **하나씩 따로**, 기간을 **16주씩** 나눠 검색 (최대 10페이지), 영상 ID로 중복 제거. 라이브는 하루 무료 한도 안에서 ③ 예산 7,000유닛(`_collect.js`의 `yt_live_budget_units`)까지 모든 브랜드의 첫 검색어 → 둘째 → … 순서로, 백테스트는 전부
2. videos.list: 설명란 전체·조회수·댓글 수 (검색 결과 설명은 잘려 있어서)
3. 제목+설명란에 검색어 변형이 **단어로** 있는 영상만('포들'은 '포들러스'에 안 걸림, 조사는 붙어도 됨, '메노킨 버블팩'은 '#메노킨버블팩'에도 걸림), 업로드 날짜(한국)의 주 월요일로 셈. 영상 없는 주도 `0` 행. 샤르드는 `멜라필`·`마스크`가 같이 있어야 셈(SPEC 7장)
4. 데이터랩: 브랜드당 1번, 기간 전체. 응답에 없는 주는 `0`
5. 라이브만: 근거 링크 = YouTube·블로그·카페 최신 10개씩
6. weekly 탭(기준 `key`), links 탭(기준 `url`)에 덮어쓰기 → 브랜드마다 `{ brand, status, weekly_rows, link_rows, failed_sources, errors }` 반환

실패 처리: 소스가 실패하면 그 소스 행은 안 씀 + `status: failed`. YouTube가 10페이지를 받고도 남았으면(500개 초과, 잘림) 실패로 봄 → `src/_collect.js`의 `yt_window_weeks`를 줄이고 `python3 collect/build.py`. 모든 브랜드 YouTube 실패(할당량 소진 등)는 멈춤 → WF-E 알림.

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
