// ── 수집 공통 도구 (담당: 여은) ── n8n/dev/src/_helpers.js 뒤에 붙어서 ①·③ Code 노드에 같이 들어감
// 고치면 `python3 collect/build.py`로 워크플로 JSON을 다시 만든다.

// 수집 기본값. 바꾸고 싶으면 여기 숫자만 고치고 build를 다시 돌린다.
const COLLECT = {
  yt_window_weeks: 16,
  // ③ 라이브 YouTube 검색 예산(유닛). 하루 무료 한도 10,000 − 카테고리 수집 몫(12/12부터 WF-H 매일 약 1,200, 예전 ① 최대 1,600)
  // − videos.list 여유 300 = 8,500 (12/14 승재: 7,000 → 8,500. 7,000은 월요일 ①이 YouTube를 최대 1,600 쓰던 때 숫자.
  // 12/14 아침 후보 30개는 브랜드명 검색만 끝까지 받아도 약 75번이 필요해 70번이면 1~2개가 '예산 부족'). 검색 1번 = 100유닛으로 세고, 모든 브랜드의 첫 검색어 → 둘째 검색어 → …
  // 순서로 예산이 닿을 때까지 검색한다. 후보 30개면 브랜드당 2~3개, 후보가 적으면 검색어 전부.
  // 백테스트는 검색어를 다 검색(브랜드별로 따로 돌림). 일치 판정은 언제나 검색어 전부로
  yt_live_budget_units: 8500,       // ③ YouTube 검색을 몇 주 단위로 나눠서 할지. 10페이지(500개)를 넘는 브랜드가 있으면 줄인다
  // ③ YouTube 품질·한도 (12/9 승재 승인, 측정 근거는 SPEC 변경 이력)
  //  - 예산(yt_live_budget_units)은 이제 첫 페이지 + 다음 페이지를 모두 센다 (Y5). 브랜드명 검색이 먼저
  //  - 지난주에도 v2 방식으로 센 브랜드는 최근 yt_recent_weeks주만 다시 받고 그 전 주는 시트 기록을 쓴다 (Y7)
  //  - 16주에 yt_big_per_16w개(검색 1번 최대 500개)를 넘는 속도면 '언급 매우 많음 = 큰 브랜드'로 표시하고 더 받지 않는다 (Y4)
  //  - 제목·설명에 한글이 있는 영상만 센다 (Y2, SPEC 1장 지역: 한국)
  //  - 라이브 예산 순서 (12/14 승재): 브랜드명 검색 첫 페이지 → 그 다음 페이지(추정만큼 + 여유 1) → 남으면 다른 표기·제품명 검색.
  //    예전엔 제품명 첫 페이지를 먼저 받고 다음 페이지 몫은 짐작(yt_next_reserve_per_full, 12/9 여은)으로 남겼는데 짐작이 모자랐음
  yt_daily_quota: 10000,     // YouTube Data API 하루 무료 한도
  yt_quota_margin: 300,      // videos.list 여유 (50개당 1유닛: ③ 85쪽 영상 약 4,250개 ≈ 85 + WF-H 약 35). 12/14: 1,400 → 300
  yt_recent_weeks: 3,
  yt_big_per_16w: 500,
  yt_max_pages: 10,
  // weekly 행의 count_method. 이 값인 행만 다음 주에 다시 씀 (옛 방식으로 센 주와 섞지 않게)
  // v3 (12/14 승재): 최근 3주만 다시 받을 때도 16주 기간으로 검색 (v2는 3주 기간 검색이라 같은 주가 19% 더 나와 G가 부풂)
  yt_count_method: 'v3',
  links_per_source: 20,      // ③ 근거 링크: 소스(youtube / naver_blog / naver_cafe)마다 몇 개 (12/14 승재: 10 → 20)
  desc_chars: 300,           // links·posts의 description 앞부분 길이
  // 브랜드명이 다른 뜻으로도 쓰여서, 같이 나와야 하는 단어 (SPEC 7장: 샤르드는 '멜라필'이나 '마스크'가 같이 있는 영상만)
  context_words: { '샤르드': ['멜라필', '마스크'] },
  // ① 카페 글 거르기 (12/5 팀 합의, SPEC 3장): 화제성과 무관한 카페는 빼고, 한 카페가 몰아 올린 글은 검색어당 cafe_cap개까지만.
  // 홍보 카페는 계속 새로 생겨서 목록보다 상한이 주된 장치. settings 탭에 cafe_exclude·cafe_cap이 있으면 그 값을 씀
  cafe_cap: 5,
  cafe_exclude_ids: ['joonggonara', 'baramkor', 'purple4jqa5', 'trtransaction'], // 중고나라, 디아블로2·테일즈런너 거래 카페 (cafe.naver.com/아이디)
  cafe_exclude_words: ['중고', '거래'],  // 카페 이름에 이 말이 들어가면 제외 (중고 거래·게임 아이템 거래 카페)
  // 올영 랭킹 모니터링: 뷰틱스랩(beauticslab.com)이 공개하는 올리브영 주간 랭킹 TOP 100. 2026-03-09 주부터 있음.
  // 과제용(비상업). 한 주에 한 페이지만 받고, 출처를 발표에 표기한다.
  oy_base: 'https://beauticslab.com/marketing/weekly-rankings',
  oy_category: 'facial-pack',
  oy_weeks_back: 2,          // 실행일 기준 지난주·그 전 주를 받는다 (랭킹은 주가 끝난 뒤 올라와서 지난주가 아직 없을 수 있음)
};

// 월요일 날짜 → ISO 주차 [연, 주] (뷰틱스랩 주소가 ISO 주차를 씀: 2026-06-08 → 2026/24)
function isoWeek(d) {
  const t = _d(d); const day = (t.getUTCDay() + 6) % 7;
  const thu = new Date(t.getTime() + (3 - day) * 864e5);
  const y = thu.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w1Mon = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 864e5;
  return [y, 1 + Math.round((thu.getTime() - 3 * 864e5 - w1Mon) / (7 * 864e5))];
}
const oyUrl = weekStart => { const [y, w] = isoWeek(weekStart); return `${COLLECT.oy_base}/${y}/${w}/${COLLECT.oy_category}`; };

// 카페 아이디: https://cafe.naver.com/{아이디}/{글번호} → 아이디 (② 후보 순위에서 "서로 다른 카페 수"를 셀 때도 이 방식)
const cafeIdOf = url => (String(url || '').match(/cafe\.naver\.com\/([^/?#]+)/i) || [])[1]?.toLowerCase() || '';
// 카페 거르기 기준: settings(있으면) > COLLECT 기본값
function cafeRules(settings) {
  const st = settings || {};
  const ids = st.cafe_exclude != null ? [].concat(st.cafe_exclude).flatMap(x => String(x).split(',')) : COLLECT.cafe_exclude_ids;
  const cap = Number(st.cafe_cap);
  return { ids: new Set(ids.map(x => String(x).trim().toLowerCase()).filter(Boolean)),
           words: COLLECT.cafe_exclude_words, cap: Number.isFinite(cap) && cap > 0 ? cap : COLLECT.cafe_cap };
}

// YYYY-MM-DD가 속한 주의 월요일
const mondayOf = d => addDays(d, -((_d(d).getUTCDay() + 6) % 7));
// 한국 날짜 0시를 YouTube가 받는 RFC3339(UTC)로: 2026-08-17 → 2026-08-16T15:00:00Z
const kstStartUTC = d => `${addDays(d, -1)}T15:00:00Z`;

// 브랜드 일치는 단어 단위로 본다 ('포들'이 '포들러스(신발)'에 걸리지 않게).
// - 앞: 글 처음이거나 글자·숫자가 아닌 것(띄어쓰기, #, 괄호 등)
// - 뒤: 글 끝이거나 글자·숫자가 아닌 것. 한국어 조사(은·는·이·가·을·를·의·에·도·로 …)는 붙어도 됨
// - 띄어쓰기 있는 검색어는 붙여 써도 됨: '메노킨 버블팩'은 '#메노킨버블팩'에도 걸림
// 그래서 '#바이오던스콜라겐'처럼 브랜드명에 제품명을 붙여 쓴 것은 그 붙인 형태를 검색어로 넣어야 잡힌다.
const WORD_CH = '0-9a-z\\u3131-\\u318e\\uac00-\\ud7a3';
const JOSA = ['이에요', '예요', '이랑', '으로', '에서', '에게', '까지', '부터', '처럼', '보다', '이나', '이고',
  '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '로', '랑', '만', '나', '요', '고'];
const normText = s => String(s ?? '').normalize('NFKC').toLowerCase();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function termRegex(term) {
  const parts = normText(term).split(new RegExp(`[^${WORD_CH}]+`)).filter(Boolean);
  if (parts.join('').length < 2) return null; // 한 글자짜리는 아무 데나 걸리니 뺀다
  return new RegExp(`(?:^|[^${WORD_CH}])${parts.map(escRe).join(`[^${WORD_CH}]*`)}(?:${JOSA.join('|')})?(?=$|[^${WORD_CH}])`);
}
const termKeys = terms => [...new Set((terms || []).map(t => normText(t).trim()))].map(termRegex).filter(Boolean);
// 제목+설명에 브랜드 검색어 중 하나라도 단어로 있고, 문맥 단어가 정해진 브랜드는 그 단어도 있어야 일치 (문맥 단어는 글자 포함: '마스크팩'의 '마스크')
function matchesBrand(text, keys, ctxWords) {
  const t = normText(text);
  if (!keys.some(re => re.test(t))) return false;
  if (ctxWords && ctxWords.length) { const k = keyOf(text); return ctxWords.map(keyOf).some(w => k.includes(w)); }
  return true;
}
const contextFor = brand => COLLECT.context_words[brand] || COLLECT.context_words[String(brand).trim()] || null;

// 설명란에 utm_ 파라미터가 있으면 광고·제휴 링크로 본다 (SPEC 9장 has_utm)
const hasUtm = s => /[?&#;]utm_[a-z]+=/i.test(String(s ?? '')) || /\butm_(source|medium|campaign|content|term)\b/i.test(String(s ?? ''));

// URL로 정하는 link_id. 같은 URL은 언제 돌려도 같은 번호라 links 탭을 덮어써도 판정 기록과 어긋나지 않음
function linkId(url) {
  let h = 0x811c9dc5;
  const s = String(url);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'L' + h.toString(16).padStart(8, '0');
}

// HTTP Request 노드가 실패를 결과로 넘긴 item인가 (onError: continueRegularOutput)
const isErr = j => !!(j && (j.error || (j.json && j.json.error)));
const errText = j => { const e = j.error; return typeof e === 'string' ? e : (e && (e.message || e.description)) || JSON.stringify(e).slice(0, 200); };
// 입력 item이 몇 번째 요청에서 나왔는지 (HTTP 노드가 붙여 주는 pairedItem)
const pairedIndex = it => {
  const p = it && it.pairedItem;
  if (p == null) return null;
  if (typeof p === 'number') return p;
  if (Array.isArray(p)) return p.length ? p[0].item : null;
  return p.item ?? null;
};
const ytUrl = id => `https://www.youtube.com/watch?v=${id}`;
// 실행되지 않은 노드(IF로 건너뛴 쪽)를 읽으면 n8n이 오류를 내므로 빈 목록으로
const safeAll = name => { try { return $(name).all(); } catch (e) { return []; } };
// ③ YouTube로 검색할 검색어 (12/14 승재 결정): 라이브는 **브랜드명 + '브랜드 대표 제품'** 둘뿐(은지 11/28 요청·백테스트와 같은 구성).
//   다른 표기(영문·띄어쓰기 변형)는 검색하지 않고, 영상이 이 브랜드 것인지 볼 때(matchesBrand)만 씀:
//   12/14 시험에서 다른 표기 검색은 거의 한 브랜드(VT코스메틱)에만 효과가 있고 영문 표기는 해외 영상이 섞여 끝까지 못 받았음(Bioderma 추정 759).
//   백테스트는 d_targets의 검색어 전부
const ytTerms = (b, live) => live
  ? [...new Set([String(b.brand).trim(), b.product ? `${String(b.brand).trim()} ${String(b.product).trim()}` : ''].filter(Boolean))]
  : brandTerms(b);
// 지난 수집 기록: brandKey → Map(주 → 값). metric = mentions(① 브랜드명 검색만) / mentions_full(② 브랜드명 + 대표 제품)
function prevYoutube(metric) {
  const m = new Map();
  for (const it of safeAll('weekly 읽기 (지난 수집)')) {
    const r = it.json;
    if (r.source !== 'youtube' || r.metric !== metric || String(r.count_method || '') !== COLLECT.yt_count_method) continue;
    const k = keyOf(r.brand), w = toDate(r.week_start);
    if (!k || !w || num(r.value) == null) continue;
    if (!m.has(k)) m.set(k, new Map());
    m.get(k).set(w, num(r.value, 0));
  }
  return m;
}
// ③ YouTube 검색 요청 하나 (③ 준비·③ 다음 쪽 계획이 같이 씀). w = 검색 기간의 월요일들
// cw = 세는 주 (지난주에도 센 브랜드는 최근 3주). 12/14 승재: 검색 기간은 언제나 w(16주) — YouTube는 기간을 좁히면
//   같은 주 영상을 더 많이 줘서(12/12 실측: 같은 3주가 3주 검색 171개 vs 16주 검색 144개, +19%) 3주 검색 숫자와
//   16주 검색 숫자를 섞으면 G가 부풂. 최근 3주만 셀 때는 최신순으로 count_from(3주 전)을 지날 때까지만 받는다.
//   win_weeks·추정·큰 브랜드 기준은 세는 주(cw) 기준 (12/14 여은: 3주 검색은 바로 판정 2배)
const ytReqFor = (b, bi, rank, t, w, incremental, cw = w) => ({
  brand_no: bi, brand: String(b.brand).trim(), term_rank: rank, incremental,
  window: `${cw[0]}~${addDays(cw[cw.length - 1], 6)} "${t}"${cw.length < w.length ? ` (${w.length}주 기간 검색)` : ''}`,
  win_weeks: cw.length,
  q: t,
  publishedAfter: kstStartUTC(w[0]),
  publishedBefore: kstStartUTC(addDays(w[w.length - 1], 7)),
  ...(cw.length < w.length ? { count_from: kstStartUTC(cw[0]) } : {}),
});
// 최근 몇 주만 세는 검색(count_from)이 그 날짜를 지났나: 페이지에 그보다 옛 영상이 5개 이상 (YouTube가 최신순에도
//   옛 영상을 몇 개 섞어 줘서 4개까지는 무시, ytEstimate와 같은 이유). n8n '③ YouTube 다음 쪽'도 같은 조건으로 멈춤
const ytPassed = (req, page) => !!(req && req.count_from) &&
  ((page && page.items) || []).filter(v => String((v.snippet || {}).publishedAt || '') < req.count_from).length >= 5;
// 이 검색은 더 받을 게 없나 (다음 페이지가 없거나, 세는 기간을 다 지났거나)
const ytDone = (req, page) => !page || !page.nextPageToken || ytPassed(req, page);
// 브랜드 검색어 변형: 브랜드명 + search_terms, 중복·빈 값 제거
// ③ YouTube 검색 1번(req)의 기간 전체 결과 수 추정: 결과는 최신순이라 첫 페이지의 오래된 날짜로 '50개가 며칠에 걸쳐 있나'를 본다.
// 가장 오래된 날짜가 아니라 5번째로 오래된 날짜: YouTube가 최신순 첫 페이지에도 옛 영상을 몇 개 섞어 줘서(12/12 실측: 실패 14개 중 13개)
//   가장 오래된 날짜로 보면 추정이 크게 작아짐(린제이 추정 53 → 2쪽까지 받아 보니 100개 넘음) → 다음 페이지를 적게 배정해 '예산 부족' 실패
// pageInfo.totalResults는 쓰지 않음 ('마스크팩'이 1,000,000으로 나오는 등 크게 부풀려져 12/9 실제 시험에서 오판)
function ytEstimate(req, page) {
  const its = (page && page.items) || [];
  if (!page || !page.nextPageToken) return its.length;
  const t0 = Date.parse(req.count_from || req.publishedAfter), t1 = Date.parse(req.publishedBefore); // 세는 기간의 결과 수
  const ds = its.map(v => Date.parse(v.snippet && v.snippet.publishedAt)).filter(x => !isNaN(x));
  const old = ds.sort((x, y) => x - y)[Math.min(4, ds.length - 1)]; // 5번째로 오래된 날짜 (튀는 옛 영상 4개까지 무시)
  const covered = Math.max(864e5, t1 - Math.max(ds.length ? old : t0, t0));
  return Math.ceil(its.length * (t1 - t0) / covered);
}
// ③ 라이브 YouTube 검색 예산(유닛) (12/13 은지 제안): yt_live_budget_units와 (하루 한도 − 오늘 이미 쓴 유닛 − 여유) 중 작은 값.
// 오늘 쓴 유닛은 WF-A가 collect_log(WF-H 매일 수집 기록)로 세어 inp.yt_used_units로 넘김. 평소 월요일은 WF-H 약 1,200이라 그대로 8,500,
// WF-H가 빠진 날을 메운 월요일엔 줄어서 하루 한도를 넘지 않음(넘으면 ③ YouTube 전체가 할당량 오류로 멈춤). 값이 없으면(WF-D 등) 그대로
const ytLiveBudget = inp => {
  const used = Math.max(0, num(inp && inp.yt_used_units, 0) || 0);
  return Math.max(0, Math.min(COLLECT.yt_live_budget_units, COLLECT.yt_daily_quota - used - COLLECT.yt_quota_margin));
};
// Y4 기준: 16주에 yt_big_per_16w개를 넘는 속도 (검색 기간 길이에 맞춰)
const ytBigLimit = req => COLLECT.yt_big_per_16w * (req.win_weeks || 16) / 16;
// 추정치가 기준을 넘으면 더 받지 않고 바로 큰 브랜드 (12/12 승재 제안 S2: 예전엔 2배 기준이라 500~1,000개 브랜드에 9페이지씩 배정하느라
// 다른 브랜드가 예산 부족으로 실패. 12/12 시뮬레이션: 첫 주 실패 16 → 5(추정 수정과 함께), 500 미만을 큰 브랜드로 잘못 뺀 것은 합성 숫자 탓 1건뿐)
// 단 최근 3주만 받는 검색(Y7)은 예전처럼 2배 기준 (12/14 여은): 3주 기준은 약 94개라, 막 뜨는 브랜드는 영상이 최근 며칠에 몰려 추정이 부풀어
//   첫 페이지만으로 큰 브랜드가 됨 (메노킨 백테스트 54주를 라이브 규칙으로: 2025-03-31 주 추정 100 > 94로 빠짐, 실제 3주 75개·16주 116개).
//   3주 검색은 몇 쪽 안 돼서 끝까지 받아 확인해도 예산이 거의 안 늘어남. 끝까지 받아 기준을 넘으면 그때 큰 브랜드(s3_brand_rows.js)
// 큰 브랜드인가: n = 이 검색에서 센(또는 추정한) 세는 기간의 영상 수, mult = 여유 배수.
// 최근 3주만 세는 검색(count_from)은 저장된 앞 13주(prev_count)를 더한 16주 합계로 500개와 비교 (12/14 승재):
//   최근 3주만으로 보면(3주 94개) 막 뜨는 브랜드가 16주 합계 250개인데도 큰 브랜드로 빠졌음(처음 보는 브랜드였다면 500 미만)
const ytOverBig = (req, n, mult = 1) => req.count_from
  ? num(req.prev_count, 0) + n > COLLECT.yt_big_per_16w * mult
  : n > ytBigLimit(req) * mult;
// 첫 페이지 추정만으로 바로 큰 브랜드: 16주 검색은 500 초과(S2), 최근 3주만 세는 검색은 16주 합계 1,000 초과(여은 12/14 2배 여유 유지)
const ytBigEarly = (req, page) => req.term_rank === 0 && ytOverBig(req, ytEstimate(req, page), req.count_from || (req.win_weeks || 16) < 16 ? 2 : 1);
// 지금까지 받은 페이지 전부로 다시 낸 결과 수 추정 (③ 이어 받기 계획·③ 브랜드 행, 12/14). 첫 페이지 하나보다 정확함
function ytEstimateAll(req, ps) {
  const last = ps[ps.length - 1];
  const its = ps.flatMap(p => (p && p.items) || []);
  if (!last || ytDone(req, last)) return its.length;
  return ytEstimate(req, { items: its, nextPageToken: 'x' });
}
// ③ YouTube 검색 결과 모으기: 검색(req)마다 받은 페이지를 순서대로 (첫 페이지 → 다음 쪽 → 이어 받기, 12/14)
// 다른 표기·제품명 검색은 '③ 이어 받기 계획'이 첫 페이지부터 받음(first) → ③ 준비 뒤 순번(req_index)으로 붙임
function ytGather() {
  const ytReq = $('③ 준비').all().map(i => i.json);
  const pages = new Map();
  const unpaired = [];
  $('③ YouTube 1쪽').all().forEach(it => {
    const ri = pairedIndex(it);
    if (ri == null || !ytReq[ri]) { unpaired.push(it.json); return; }
    pages.set(ri, [it.json]);
  });
  for (const [planNode, fetchNode] of [['③ 다음 쪽 계획', '③ YouTube 다음 쪽'], ['③ 이어 받기 계획', '③ YouTube 이어 받기']]) {
    const plan = safeAll(planNode).map(i => i.json).filter(p => p.fetch);
    plan.forEach(p => { if (p.first) ytReq[p.req_index] = p; });
    safeAll(fetchNode).forEach(it => {
      const pi = pairedIndex(it), pl = pi == null ? null : plan[pi];
      if (!pl) { unpaired.push(it.json); return; }
      if (!pages.has(pl.req_index)) pages.set(pl.req_index, []);
      pages.get(pl.req_index).push(it.json);
    });
  }
  return { ytReq, pages, unpaired };
}
// 한국어 콘텐츠: 제목·설명에 한글이 한 글자라도 있으면 (Y2)
const hasKorean = s => /[\uac00-\ud7a3]/.test(String(s ?? ''));
const brandTerms = b => [...new Set([b.brand, ...(b.search_terms || [])].map(s => String(s ?? '').trim()).filter(Boolean))];
// ── 수집 공통 도구 끝 ──
