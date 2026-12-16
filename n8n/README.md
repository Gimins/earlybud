# n8n 워크플로 (담당: 승재)

SPEC 9장 구성 그대로 만든 n8n 워크플로입니다. 각자 만든 코드는 아래 **입력·출력 형식**만 지키면 바로 끼워 넣을 수 있습니다.

## 파일

| 파일 | 하는 일 | 실행 | 안에 들어갈 코드 |
| --- | --- | --- | --- |
| `WF-A_collect.json` | 블로그·카페·YouTube 마저 받기(WF-F·G·H) → ② 정제(세 탭의 지난 4주) → ③ 재수집 호출, 올영 랭킹 → oy_ranking 탭 | 월 07:00 | ① 여은(완성, **`collect/n8n/` 버전을 씀**) · ② 승재(완성) |
| `WF-B_select_deliver.json` | 이미 큰 브랜드 판정(올영·YouTube) → ④ 점수 호출 → ⑤ 판정 → 메일 | 월 09:00 | ⑤ 승재(완성) |
| `WF-C_card.json` | 웹훅 `GET /webhook/earlybud/report`, `GET /webhook/earlybud/card`, `POST /webhook/earlybud/approve`. 리포트·카드는 시트 탭을 HTTP 한 번(Sheets `values:batchGet`, google_sheets 연결)으로 읽음 (12/16) | 호출될 때 | 화면 지민 |
| `WF-D_backtest.json` | ③ + ④를 날짜만 바꿔 호출 → N주 먼저 | 수동 | – |
| `SUB-3_recollect.json` | ③ 브랜드별 재수집 (하위 워크플로) | WF-A, WF-D가 부름 | **여은**(완성, **`collect/n8n/` 버전을 씀**) |
| `SUB-4_score.json` | ④ 점수 (하위 워크플로) | WF-B, WF-D가 부름 | **은지**(완성: 최소 언급·반짝 의심 반영) |
| `WF-E_error_alert.json` | 실패하면 메일로 `[얼리버드 오류] 워크플로` (본문: 노드 · 메시지) | 오류 날 때 | – |
| `WF-F_blog_daily.json` | 블로그 최신 1,000개(검색어마다) → blog_posts 탭에 없는 글만 LLM 브랜드 추출 → blog_posts 탭에 쌓음 → 빈틈 확인. WF-A ②가 최근 4주를 셈 | 매일 06:00·18:00, 월요일 WF-A가 부름 | 승재 |
| `WF-G_cafe_daily.json` | 카페 최신 1,000개(검색어마다) → 거래 카페 빼고 카페당 5개 → cafe_posts 탭에 없는 글만 LLM 브랜드 추출 → cafe_posts 탭 → 빈틈 확인. 날짜는 처음 본 날 | 매일 06:00·18:00, 월요일 WF-A가 부름 | 승재 |
| `WF-H_youtube_daily.json` | 검색어마다 그제~오늘 0시 영상(처음엔 4주를 1주씩) → 한글 영상만 → 새 영상만 AI 브랜드 추출 → youtube_posts 탭 → 잘림 확인 | 매일 06:00, 월요일 WF-A가 부름 | 승재 |
| `samples/` | settings 탭 예시, posts 탭 테스트용 게시물 | | |
| `dev/` | Code 노드 원본, 로컬 테스트, JSON 생성 스크립트 | | |

## 가져와서 켜는 순서

1. 키 5개가 n8n credential에 SPEC 9장 이름 그대로 있는지 확인합니다: `google_sheets`, `llm`, `mail_relay`, `youtube_api`, `naver_openapi`. 키 만들기는 여은님, `mail_relay`(메일 중계 비밀값)는 승재 담당입니다(SPEC 10장). 이 폴더의 JSON에는 키 값이 들어 있지 않습니다. `google_sheets`를 뺀 4개는 Import 뒤 `python3 n8n/dev/setup_keys.py`로 한 번에 만들고 노드에 연결할 수 있습니다 ([`dev/README.md`](dev/README.md) "키 연결").
2. **SUB-3 → SUB-4 → WF-E → WF-A → WF-B → WF-C → WF-D → WF-F → WF-G → WF-H** 순서로 Import from File. 시트에 `blog_posts`·`cafe_posts`·`youtube_posts`·`collect_log` 탭을 먼저 만들어 둡니다(빈 탭이면 첫 실행이 칼럼을 씀).
   - **SUB-3과 WF-A는 `collect/n8n/`에서** 가져옵니다. 이 폴더(`n8n/`)의 두 파일은 수집 자리가 비어 있는 뼈대입니다. 나머지 5개는 이 폴더에서 가져옵니다.
   - 다시 Import할 때는 기존 워크플로를 지우거나 이름을 바꾼 뒤 가져오고, 하위 워크플로 선택(3번)을 다시 확인합니다.
   - 수집 노드에는 키 `youtube_api`(Query Auth), `naver_openapi`(Custom Auth, NAVER API HUB 헤더)를 고릅니다. 형식은 [`collect/README.md`](../collect/README.md) "n8n에 넣기".
3. 각 워크플로에서
   - **상수** 노드에 시트 ID (시트 주소 `/d/` 와 `/edit` 사이 문자열). WF-B·WF-E는 `mail_relay_url`(메일 중계 웹 앱 주소), WF-E는 `mail_to`(받는 사람, 쉼표로)도. 시트가 고장 나도 오류 메일이 가야 해서 WF-E는 받는 사람도 상수 노드에 둡니다.
   - 키가 빨갛게 보이는 노드는 키를 다시 선택.
   - **③ 재수집**, **④ 점수** 노드에서 부를 하위 워크플로를 목록에서 선택.
   - 워크플로 Settings → Error workflow를 `WF-E 오류 알림`으로.
4. WF-C를 Publish(n8n 2.x, 1.x는 Active)하고, settings 탭 `webhook_base_url`에 `https://<n8n 주소>/webhook/earlybud`를 넣습니다.
5. settings 탭에 `mail_to`를 넣습니다. 이 저장소는 공개라 주소는 시트와 n8n에만 적습니다. 메일은 Apps Script 메일 중계(`dev/mail_relay.gs`)로 나갑니다. Railway Hobby는 SMTP 포트가 막혀 있어서입니다. 배포 방법은 [`dev/README.md`](dev/README.md) "메일 중계".

## 각자 만든 코드를 붙이는 방법

n8n 화면은 승재가 관리합니다. 각자 자기 폴더에 올려 주시면 승재가 해당 노드에 붙이고 한 번 돌려 본 뒤 알려 드립니다.

| 담당 | 올릴 곳 | 붙는 노드 | 상태 |
| --- | --- | --- | --- |
| 여은 ① | `collect/` | WF-A **① 카테고리 수집 (여은)** 자리 | 완성. `collect/build.py`가 이 자리를 수집 노드들로 바꿔 `collect/n8n/`에 씀 |
| 여은 ③ | `collect/` | SUB-3 **③ 브랜드별 재수집 (여은 코드 자리)** | 완성. 위와 같음 |
| 은지 ④ | `n8n/dev/src/s4_score.js`, `score/` | SUB-4 **점수 계산** — 아래 "④ 점수" 형식 그대로 | 완성 |
| 지민 카드 | `card/` | WF-C **카드 만들기** — `window.CARD`를 읽어 그리는 HTML | 임시 화면 |

**JSON 다시 만들기:** Code 노드 원본(`dev/src/*.js`)이나 `dev/build.py`를 고치면 아래 두 줄을 차례로 돌립니다. 두 번째 줄을 빼먹으면 `collect/n8n/`의 WF-A·SUB-3이 예전 뼈대로 남습니다.

```bash
python3 n8n/dev/build.py n8n && python3 collect/build.py
node n8n/dev/test.js && node collect/test_collect.js
```

- Code 노드에서는 `$input.all()`로 들어온 행을 읽고 `[{ json: {...} }]` 배열을 돌려줍니다. 시트 읽기·쓰기는 앞뒤 노드가 하니 코드에서는 계산만 하면 됩니다.
- API 키는 코드에 적지 않습니다. 키는 n8n credential(SPEC 9장 이름)에 들어가고, HTTP Request 노드가 그 이름으로 씁니다.
- 로컬에서 먼저 돌려 보려면 `samples/`의 CSV를 입력으로 쓰면 됩니다.

## 시트 탭과 칼럼

탭 이름과 칼럼 이름은 SPEC 3장·8장 그대로입니다. 첫 줄에 칼럼 이름만 넣어 두면 됩니다 (없는 칼럼은 n8n이 뒤에 추가).
덮어쓰기 기준 칼럼이 하나여야 해서 candidates·scores·verdicts에는 `key`(= `run_date|brand`), weekly에는 `key`(= `brand|week_start|source|metric`) 칼럼을 둡니다.

| 탭 | 칼럼 | 쓰는 곳 |
| --- | --- | --- |
| settings | `key`, `value` (아래 표) | 사람 |
| ~~posts~~ | (12/12 삭제 — blog_posts·cafe_posts·youtube_posts) | – |
| blog_posts | url, published_at, query, title, brands, brands_json, status, tries, collected_at | WF-F (매일) |
| cafe_posts | url, first_seen, date_known, query, cafe_id, cafename, title, brands, brands_json, status, tries, collected_at | WF-G (매일) |
| youtube_posts | url, published_at, query, channel, title, brands, brands_json, status, tries, collected_at | WF-H (매일) |
| collect_log | key, run_at, run_date, source, query, trigger, window_from, window_to, requests, searches, errors, received, new_posts, status | WF-F·G·H (검색 직후 키워드별) |
| candidates | key, run_date, brand, aliases, product, search_terms, post_count, cafe_count, slot_count, sources, sample_urls, first_seen, is_new, short_name, selected, rank, note | ② 승재 |
| weekly | brand, week_start, source, metric, value, query, collected_at, **key** (맨 뒤), count_method | ③ 여은 |
| links | link_id, brand, source, url, title, **description**, published_at, views, comments, has_utm | ③ 여은 |
| scores | key, run_date, mode, brand, G, S, growth, score_method, mentions_4w, yt_4w_avg, yt_12w_avg, dl_4w_avg, dl_12w_avg, pass_min, pass_g, pass_s, excluded, search_spike, search_vs_peak, flash_spike, flash_past_peak, flash_suspect, capture, capture_week, rank, is_top, big_reason | ④ 은지 |
| verdicts | key, run_date, rank, brand, verdict, one_line, reasons_json, risks, G, S, mentions_4w, evidence_count, status, dropped_reasons, verdict_forced, checked_at | ⑤ 승재 |
| approvals | run_date, brand, decision, memo, who, decided_at | 카드 |
| oy_ranking | key(= week_start\|rank), week_start, rank, rank_change, brand, product, product_id, price, rating, reviews, reviews_added, url, collected_at | WF-A 올영 랭킹 (여은 수집 코드) |

- **weekly의 count_method·over_cap**: `count_method = v3`는 지금 방식(검색어별, 한국어 영상만, 최근 3주만 셀 때도 16주 기간 검색, 12/14)으로 센 행이에요. v2는 다시 쓰지 않아요. 다음 주 ③은 이 행이 13주 다 있는 브랜드만 최근 3주만 다시 받아요. `metric = over_cap`은 '언급 매우 많음 = 큰 브랜드' 표시(지난주 행 하나)라 mentions 행이 없고 점수에서 빠져요.
- **scores의 big_reason**: WF-B '이미 큰 브랜드'가 정한 이유(올영 Top100 최근 8주 중 n주 · 최고 n위 / YouTube 언급 매우 많음). 있으면 excluded = true.
- **candidates**: SPEC에 칼럼이 정해져 있지 않아 새로 정했습니다. ③은 `selected = true`인 행의 `search_terms`(쉼표로 구분)를 검색어로 씁니다. `short_name = true`는 이름이 2글자 이하라 일반 단어와 겹칠 수 있다는 표시입니다.
- **links의 description**: SPEC [4]에는 없지만 ⑤ 판정 입력에 "설명 앞부분"이 들어가서 추가를 제안합니다. 비어 있어도 동작합니다.
- **verdicts의 reasons_json**: `[{"text": "...", "link_ids": ["L012"], "links": [{"link_id", "url", "title", "source", "date"}]}]`. URL은 LLM이 아니라 코드가 links 탭에서 붙입니다.
- **verdicts의 status**: `ok` 정상 · `incomplete` 근거가 확인된 이유가 3개 미만 · `llm_failed` 판정 없이 숫자만 · `brand_mismatch` LLM이 다른 브랜드를 씀.
- **verdicts의 risks**: 광고 비중 높음 · 근거 부족 · 검색 약함 · 검색 막 생김(④의 `search_new`) · 반짝 의심(④의 `flash_suspect`). 메일 줄 끝과 카드에 ⚠️로 표시됩니다. 반짝 의심은 판정을 바꾸지 않습니다.

### settings 탭 (`key` | `value`)

비워 두면 괄호 안 기본값을 씁니다. 목록은 쉼표로 구분합니다. 예시: `samples/settings.csv`

| key | 뜻 |
| --- | --- |
| run_date | 기준 날짜 (비우면 오늘). 이 날짜 직전의 월~일이 "지난주" |
| category_name | 카드·메일에 쓰는 카테고리 이름 (마스크팩) |
| category_queries | ① 카테고리 검색어 (마스크팩, 시트마스크, 겔마스크, 워시오프팩) |
| exclude_brands | 이미 뜬 브랜드 제외 목록. ②와 ④에서 빠짐 |
| brand_aliases | 표기 통일 사전. `MENOKIN=메노킨; BIODANCE=바이오던스` |
| min_mentions_4w | 최근 4주 언급 최소 건수 (5) |
| candidate_cap | ③으로 넘길 후보 상한 (30) |
| candidate_rank | ② 순위: share(기본, 채널별 비율 합) 또는 sum(예전처럼 그냥 더함) |
| skip_oy_big | ② 올영 이미 큰 브랜드를 ③으로 안 보냄 (기본 true) |
| rank_weight_blog · rank_weight_youtube · rank_weight_cafe | ② 비율 순위의 채널 비중 (기본 1 · 1 · 1). 카페는 '지난 4주 중 카페를 모은 날 ÷ 28일'을 더 곱함 |
| cafe_cap · cafe_exclude | ① 카페 거르기(여은 수집 코드): 같은 카페 글 검색어당 상한(기본 5), 뺄 카페 아이디 목록(쉼표). 비우면 수집 코드 기본값 |
| top_n | 추천 개수 (5) |
| ad_flag_ratio · min_evidence · weak_search_s | 리스크 플래그 기준 (0.5 · 3 · 1.2) |
| score_method | 순위·포착에 쓰는 값: `growth` = 동반 성장률 √(G×S) (기본), `g` = 예전처럼 G만 |
| backtest_growth | 백테스트 포착 기준 √(G×S) (2) |
| backtest_g | `score_method = g`일 때 백테스트 포착 기준 G (2) |
| flash_spike_s | 반짝 의심 ① 급등: 최근 8주 안 4주 평균 검색 ≥ 앞 8주 평균 × 이 값 (5) |
| flash_peak_ratio | 반짝 의심 ② 정점 지남: 16주 최고치가 최근 8주 안이고 지난주 검색 < 최고치 × 이 값 (0.5, `0`이면 끔) |
| s_cap · new_search_zero_weeks | 검색 배수 S 상한 (5). 직전 12주 중 이 주 수(8) 이상 검색 0이고 최근이 더 높으면 "검색 막 생김" → S = 상한, 반짝 검사 안 함 |
| force_watch_on_thin_evidence | "근거 부족"이면 판정을 "지켜볼 것"으로 고정 (true) |
| mail_to | 월요일 메일 받는 사람, 쉼표로 구분 (필수) |
| webhook_base_url | `https://<n8n 주소>/webhook/earlybud` (필수, 끝에 / 없이). 카드는 `/card`, 승인은 `/approve`가 뒤에 붙음 |
| past_pattern_line | 카드의 과거 패턴 한 줄 (백테스트 결과로 채움) |
| backtest_brands | WF-D에서 돌릴 브랜드 (비우면 4개 전부) |
| backtest_skip_collect | true면 수집 없이 점수만 다시 계산 (false) |
| extract_batch_size · max_evidence_in_prompt | LLM에 한 번에 넣는 게시물 수 (50) · 브랜드당 근거 수 (20, 12/14부터) |

## 하위 워크플로 입력·출력

### ③ 재수집 (여은) — `SUB-3_recollect.json`

**받는 것** (item 1개, WF-A와 WF-D가 같은 형식으로 보냄)

```json
{
  "sheet_id": "...",
  "mode": "live",
  "run_date": "2026-12-07",
  "start_date": "2026-08-17",
  "end_date": "2026-12-06",
  "weeks": ["2026-08-17", "...", "2026-11-30"],
  "brands": [{ "brand": "메노킨", "search_terms": ["메노킨", "MENOKIN", "메노킨 버블팩"] }]
}
```

- live: 16주 (`start_date` ~ `end_date`). backtest: SPEC 7장의 앞 28주 + 뒤 4주.
- **할 일**: weekly 탭 [3], links 탭 [4]에 쓰기. 기준 키는 SPEC 9장 "시트 쓰기".
- **돌려줄 것**: 브랜드마다 `{ brand, status: "ok" | "failed", weekly_rows, link_rows, failed_sources, errors }`. 실제 구현과 실패 처리는 [`collect/README.md`](../collect/README.md).

### ④ 점수 (은지) — `SUB-4_score.json`

**받는 것**

```json
{ "sheet_id": "...", "mode": "live", "run_date": "2026-12-07", "settings": { "...": "설정 정리 결과" } }
```

backtest일 때는 `"mode": "backtest"`, `"eval_dates": ["2025-02-10", "..."]`, `"brands": [{ "brand": "메노킨" }]`가 더 옵니다.

- **live 돌려줄 것**: Top N을 순위대로. 행마다 `brand, G, S, mentions_4w, rank` 필수. scores 탭에 쓰기.
- **backtest 돌려줄 것**: eval_dates × 브랜드마다 `brand, G, S, capture, capture_week`. `capture_week` = 그 run_date의 지난주 월요일.
- **점수 계산** 코드는 은지님이 검토·보완한 버전입니다 (live는 이번 주에 수집된 브랜드만, 분모 0이면 1, MD가 "제외"한 브랜드 빠짐, 반짝 의심 표시). 로컬 백테스트는 `score/backtest_local.js`가 같은 코드로 돌립니다.

## 리포트 데이터 (지민)

> 화면 설계와 MD 결정 흐름(리포트에서 브랜드마다 승인 / 보류 / 탈락)은 [`card/DESIGN.md`](../card/DESIGN.md)에 있습니다.

`GET {webhook_base_url}/report?run_date=2026-12-07`(`run_date`를 빼면 최신 주)은 지금 임시 화면을 돌려줍니다. 화면에 필요한 데이터는 페이지 안 `window.REPORT` 하나에 모두 들어 있습니다. "최근 5주"는 시트 요약 탭 없이 **리포트 만들기** 노드가 verdicts·scores·approvals로 계산합니다.

```js
window.REPORT = {
  category: "마스크팩", run_date: "2026-12-07", period: { from: "2026-11-30", to: "2026-12-06" },
  window: { from: "2026-11-03", to: "2026-12-07", weeks: 5, runs: ["2026-11-16", "...", "2026-12-07"] },
  top: [{ rank: 1, brand: "메노킨", product: "버블팩", verdict: "주목", one_line: "...", G: 4.5, S: 3.5, mentions_4w: 18,
          risks: ["광고 비중 높음"], decision: "승인",                   // 이번 주 결정 ('' = 미정)
          previous_decision: { decision: "보류", run_date: "2026-11-30", memo: "", who: "" },  // 없으면 null
          card_url: "https://.../card?brand=...&run_date=2026-12-07",
          growth: 3.97,                                                  // 순위 기준 √(G×S) (scores growth)
          weeks: ["2026-08-17", "..."], series: { youtube: [16개], datalab: [16개] },  // 비교표 미니 차트
          card: { ...카드 데이터 }                                         // 아래 "카드 데이터"와 같음. 화면이 카드를 따로 안 부름 (12/16)
        }],
  tally: { 승인: 1, 보류: 1, 탈락: 0, 미정: 3 },
  big: [{ brand: "이니스프리", reason: "올영 페이셜팩 Top100 최근 8주 중 8주 (최고 20위)", G: 1.15, S: 1.23, naver_url: "..." }],  // 이미 큰 브랜드(참고)
  oy_new: [{ brand: "바로뜬팩", first_week: "2026-11-23", first_rank: 12, best_rank: 8, latest_rank: 8, weeks_in: 2, top30: true, sale_entry: false, full_price_stay: null, naver_url: "..." }],  // 올영 신규 진입(최근 8주), top30 = '바로 상위권', sale_entry = 첫 진입 주 가격이 정가(그 상품의 가장 자주 나온 판매가)의 90% 미만 → '세일 주 진입', null이면 가격 기록이 1주뿐이라 '확인 중'; full_price_stay = 세일 주 진입일 때만, 그 뒤 정가 주에도 Top100 (그 밖엔 null)
  oy_ref_week: "2026-11-30",  // 올영 랭킹 기준 주 (비면 oy_ranking 탭이 빔)
  recent: [{ brand: "메노킨", first_in: "2026-11-16", last_in: "2026-12-07", last_rank: 1, times_in_top: 4, in_this_week: true,  // 정렬: last_in 최근 순 → 그 주 last_rank 순
             last_verdict: "주목", last_risks: [], trend: "up",          // up | down | flat | new
             series: [{ run_date: "2026-11-16", mentions_4w: 8, in_top: true }],
             last_decision: { decision: "승인", run_date: "2026-12-07", memo: "", who: "" }, card_url: "...",
             report_url: "https://.../report?run_date=2026-12-07&brand=..." }],  // 화면 "지난 추천"은 in_this_week를 빼고 last_in 주별로 묶음 (12/16)
  other_reports: [{ run_date: "2026-11-30", url: "https://.../report?run_date=2026-11-30" }]
}
```

- **흐름(trend):** 5주 안 실행마다 최근 4주 언급 수(scores `mentions_4w`)를 놓고 처음과 마지막을 비교합니다. 10% 넘게 늘면 up, 줄면 down, 아니면 flat, 점이 하나면 new.
- **결정:** 같은 브랜드·같은 주에 여러 번 누르면 가장 나중 것을 씁니다. 그 주 이후의 결정과 판정은 쓰지 않습니다(지난 주 리포트를 열어도 그때 기준).

## 카드 데이터 (지민)

`GET {webhook_base_url}/card?brand=메노킨&run_date=2026-12-07`은 지금 임시 화면을 돌려줍니다. 화면에 필요한 데이터는 페이지 안 `window.CARD` 하나에 모두 들어 있으니, 지민님 HTML은 이것만 읽어서 그리면 됩니다. HTML을 `card/`에 올려 주시면 **카드 만들기** 노드의 임시 템플릿 자리에 넣겠습니다.

```js
window.CARD = {
  brand: "메노킨", run_date: "2026-12-07",
  verdict: "주목", one_line: "버블팩 리뷰가 늘고 검색도 오름",
  numbers: { G: 4.5, S: 3.5, mentions_4w: 18 },
  weeks: ["2026-08-17", "... 16개"],
  series: { youtube: [1, 1, "... 16개"], datalab: [10, 10, "... 16개, 없으면 null"] },
  reasons: [{ text: "...", link_ids: ["L001"], links: [{ link_id, url, title, source, date }] }],
  risks: ["광고 비중 높음", "반짝 의심"],
  past_pattern: "비슷한 패턴이던 메노킨은 포착 6주 뒤 올리브영 Top3",
  status: "ok",
  product: "버블팩",                                     // candidates 탭의 가장 많이 언급된 제품명 ('' 가능)
  product_links: { naver: "https://search.naver.com/search.naver?...", oliveyoung: "https://www.oliveyoung.co.kr/store/search/..." },
  decisions: [{ decision: "승인", memo: "", who: "MD", decided_at: "..." }],                 // 이번 주
  past_decisions: [{ run_date: "2026-11-30", decision: "보류", memo: "", who: "", decided_at: "..." }],  // 지난주까지
  approve_url: "https://.../webhook/earlybud/approve",
  report_url: "https://.../webhook/earlybud/report?run_date=2026-12-07"
}
```

MD 버튼은 `approve_url`로 `brand, run_date, decision(승인|보류|탈락), who, memo`를 폼(POST)으로 보내면 approvals 탭에 기록됩니다. 성공은 200, 입력이 틀리면 400입니다. 12/14부터 승인 / 보류 / 탈락만 받습니다. 예전 기록(관심·제외)은 화면에서 승인·탈락으로 보입니다.

## 테스트하는 법

1. settings 탭에 `samples/settings.csv`를 붙여 넣고 `mail_to`, `webhook_base_url`을 채웁니다.
2. settings 탭 `run_date`를 고정하고, WF-D를 `backtest_brands = 메노킨`으로 수동 실행 → SUB-3 수집(weekly 탭)과 N주 먼저 결과 확인. YouTube 할당량이 하루 10,000이라 백테스트는 하루에 브랜드 1~2개씩.
3. WF-A를 수동 실행 → posts 탭(①), candidates 탭(②), weekly·links 탭(③) 확인.
4. WF-B를 수동 실행 → scores·verdicts 탭, 메일, 리포트·카드 링크 확인. 반짝 의심이 붙은 브랜드는 ⚠️로 보입니다.

Code 노드 로직은 `dev/`에서 n8n 없이 테스트할 수 있습니다: `node n8n/dev/test.js`

## 품질 장치 (발표용)

- **프롬프트 인젝션 방어**: 게시물·근거를 `<게시물>`, `<근거>`로 감싸고 그 안의 지시는 따르지 않게 함. 꺾쇠·백틱을 지워 구분자를 탈출하지 못하게 함. posts 샘플에 공격 문구가 든 글이 하나 있음.
- **근거 검증**: LLM은 link_id만 고르고, 없는 번호·URL은 코드가 버림. 기준 날짜 이후 글은 근거로 쓰지 않음 (과거 날짜로 다시 돌려도 미래 정보가 섞이지 않음).
- **형식 오류**: 구조화 출력 + Auto-Fix로 한 번 고쳐 씀. 그래도 실패하면 ②는 그 묶음만 건너뛰고, ⑤는 숫자만 담은 카드.
- **시트 수식 주입 차단**: 시트에는 RAW로 쓰고, 승인 메모가 `=`로 시작하면 글자로 저장.
