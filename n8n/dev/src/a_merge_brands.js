// ② 정제 3/3 — 브랜드 합치기: 묶음별 LLM 결과를 합쳐 표기를 통일하고, 언급으로 줄 세워 candidates 행을 만든다.
// 언급(slot_count) = 블로그·YouTube 글 수 + 서로 다른 카페 수 (결정 1, 12/9 승인: 몇몇 카페가 몰아 올린 브랜드가 자리를 차지하지 않게)
// 순위 (12/13 은지 제안, settings candidate_rank): share(기본) = 채널별 비율 합 = 블로그 글 수 ÷ 블로그 전체 + YouTube 글 수 ÷ YouTube 전체
//   + 카페 수 ÷ 카페 전체 (세 채널 같은 무게). 매일 수집으로 블로그 4주가 다 차면 마스크팩만 약 1만 4천 개(YouTube 약 1,600)라
//   글 수를 그냥 더하면(sum, 예전 방식) 순위가 사실상 블로그로 정해져 체험단 많은 큰 브랜드가 30칸을 먼저 채움.
// 올영 이미 큰 브랜드 미리 빼기 (12/13 은지 제안, settings skip_oy_big, 기본 켬): b_big.js ①과 같은 규칙(올영 페이셜팩 Top100 최근 8주 중
//   6주 이상 + 처음 들어온 지 8주 지남)에 걸리는 브랜드는 ③으로 보내지 않음(selected = false, big_reason에 이유). 어차피 ④에서 Top에서
//   빠지는 브랜드라 후보 칸과 ③ YouTube 예산을 아끼려는 것. candidates 탭에는 남김
// 채널 비중 (12/14 승재 결정): 비율 합에 채널마다 비중(settings rank_weight_blog·youtube·cafe, 기본 1)을 곱함. 카페는 여기에
//   '지난 4주 중 카페를 모은 날 ÷ 4주 날수'를 더 곱함. 카페는 12/12부터 모아 첫 월요일(12/14)엔 이틀치(언급 합 56)뿐이라 카페 1곳이
//   블로그 글 약 45개 무게가 되어, 4주 언급 2~5번인 브랜드가 30칸 중 15칸을 차지했음. 4주가 다 차면(1/11 실행부터) 곱하는 값은 1
// 표기 통일 3단계: ① 규칙(대소문자·공백·기호 무시) → ② 같은 글에서 LLM이 묶은 표기(as_written) + settings의 brand_aliases → ③ 같은 키끼리 합침
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const run_date = ctx.run_date;

// 브랜드가 아닌 일반어·유통처·성분 (계속 보강)
const STOP = new Set([
  '마스크팩', '시트마스크', '겔마스크', '워시오프팩', '마스크', '팩', '시트팩', '수분팩', '진정팩', '모델링팩', '패드',
  '올리브영', 'oliveyoung', '다이소', '쿠팡', '무신사', '컬리', '마켓컬리', '네이버', '유튜브', '에이블리', '지그재그', '아마존', '화해', '29cm',
  '시카', '히알루론산', '콜라겐', '비타민', '나이아신아마이드', '레티놀', '세라마이드', '판테놀', '병풀',
].map(keyOf));
const excludeKeys = new Set(S.exclude_brands.map(keyOf));

// union-find
const parent = new Map();
const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
const add = k => { if (!parent.has(k)) parent.set(k, k); };
const union = (a, b) => { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };

// settings: brand_aliases = "MENOKIN=메노킨; BIODANCE=바이오던스"
const canon = new Map(); // 대표 이름 키 → 대표 이름
for (const pair of S.brand_aliases.split(/[;\n]/)) {
  const [ra, rb] = pair.split('=').map(s => String(s ?? '').normalize('NFKC').trim());
  const a = keyOf(ra), b = keyOf(rb);
  if (a && b) { union(b, a); canon.set(b, rb); }
}

// 글 정보
// 월요일에 직접 받는 게시물은 이제 없음(블로그·카페·YouTube 모두 매일 쌓은 탭을 셈). 예전 구조·테스트를 위해 있으면 읽음
const safeNode = n => { try { return $(n).all(); } catch (e) { return []; } };
const postMeta = new Map();
for (const b of safeNode('게시물 고르기')) for (const p of b.json.posts || []) postMeta.set(p.post_id, p);

const mentions = []; // {key, brand, as_written, product, post_id}
const addMention = (b, pid) => {
  const brand = String(b.brand ?? '').normalize('NFKC').trim();
  const k = keyOf(brand);
  if (k.length < 2 || STOP.has(k)) return;
  add(k);
  const aw = String(b.as_written ?? '').normalize('NFKC').trim();
  const ak = keyOf(aw);
  if (ak.length >= 2 && !STOP.has(ak)) union(k, ak);
  mentions.push({ k, brand, as_written: aw, product: String(b.product ?? '').normalize('NFKC').trim(), post_id: pid });
};
let failedBatches = 0, okBatches = 0;
// AI 결과: 'AI 결과 모으기'(실패 묶음을 쪼개 다시 물은 뒤)가 있으면 그것, 없으면 '브랜드 추출' 그대로
let llmItems = safeNode('AI 결과 모으기');
if (!llmItems.length) llmItems = safeNode('브랜드 추출');
for (const it of llmItems) {
  const o = it.json.output;
  if (!o || it.json.error) { failedBatches++; continue; }
  okBatches++;
  for (const row of (o.items || [])) {
    const pid = String(row.post_id ?? '').trim();
    if (!postMeta.has(pid)) continue; // 묶음에 없는 번호는 버림
    for (const b of (row.brands || [])) addMention(b, pid);
  }
}

// 블로그·카페: WF-F·WF-G(매일 06:00·18:00, 월요일엔 이 워크플로가 세기 직전에 한 번 더 부름)가 모아 브랜드까지 뽑아 둔 탭에서
// 지난 4주(posts_from ~ posts_to) 글만 센다 (12/12 승재 결정: 월요일에 한 번 받으면 블로그·카페 모두 최근 1~5일치뿐이라서).
// 블로그는 글 날짜(published_at), 카페는 날짜가 없어 처음 본 날(first_seen)이고 첫날 받은 옛 글(date_known = false)은 세지 않음.
// YouTube도 WF-H가 매일 쌓음 (12/12 승재 결정: 하루 검색 한도 안에서 4주 전부). 같은 URL은 한 번만 셈
const storeRows = name => { try { return $(name).all().map(i => i.json); } catch (e) { return []; } };
const { posts_from, posts_to } = ctx.period;
const seenUrls = new Set([...postMeta.values()].map(p => p.url).filter(Boolean));
const storeStats = {};
for (const [node, source, dateCol, prefix] of [['블로그 결과 읽기', 'naver_blog', 'published_at', 'b'], ['카페 결과 읽기', 'naver_cafe', 'first_seen', 'c'], ['YouTube 결과 읽기', 'youtube', 'published_at', 'y']]) {
  const st = storeStats[source] = { counted: 0, bad: 0, date_unknown: 0 };
  storeRows(node).forEach((r, i) => {
    const url = String(r.url ?? '').trim();
    if (!url || seenUrls.has(url)) return;
    if (source === 'naver_cafe' && !truthy(r.date_known)) { st.date_unknown++; return; }
    if (String(r.status ?? '').trim() === 'llm_failed') { st.llm_failed = (st.llm_failed || 0) + 1; return; } // 브랜드를 아직 못 뽑은 글
    const date = toDate(r[dateCol]);
    if (!date || date < posts_from || date > posts_to) return;
    let list;
    try { list = JSON.parse(r.brands_json || '[]'); } catch (e) { st.bad++; return; }
    if (!Array.isArray(list)) { st.bad++; return; }
    seenUrls.add(url);
    const pid = `${prefix}${i + 1}`;
    postMeta.set(pid, { post_id: pid, source, url, title: String(r.title ?? '') });
    st.counted++;
    for (const b of list) addMention(b, pid);
  });
}

// 묶기
const groups = new Map();
for (const m of mentions) {
  const r = find(m.k);
  if (!groups.has(r)) groups.set(r, { root: r, keys: new Set(), names: new Map(), posts: new Set(), products: new Map() });
  const g = groups.get(r);
  g.keys.add(m.k);
  if (keyOf(m.as_written)) g.keys.add(keyOf(m.as_written));
  g.names.set(m.brand, (g.names.get(m.brand) || 0) + 1);
  if (m.as_written) g.names.set(m.as_written, (g.names.get(m.as_written) || 0) + 0.1);
  g.posts.add(m.post_id);
  if (m.product) g.products.set(m.product, (g.products.get(m.product) || 0) + 1);
}

const hasHangul = s => /[가-힣]/.test(s);
// 카페 아이디: cafe.naver.com/{아이디}/글번호. 주소 꼴이 다르면 주소 전체를 한 카페로
const cafeId = url => { const m = String(url || '').match(/cafe\.naver\.com\/([^/?#]+)/i); return m ? m[1].toLowerCase() : String(url || ''); };
// ③ YouTube 검색어로 쓰지 않을 표기 (결정 Y3', 12/9 승인): 괄호가 든 표기(랩고니(LAB GONY.)), 영문 4글자 미만(EGA·VT).
// 짧은 영문은 다른 뜻과 겹쳐 해외 영상이 잔뜩 걸렸다(에가 'EGA' 500개 중 대부분이 인도네시아 선수). 브랜드명 자체는 늘 남김
const searchable = t => !/[()]/.test(t) && !(/^[A-Za-z0-9 .&'+-]+$/.test(t) && t.replace(/[^A-Za-z]/g, '').length < 4);
// 이전 실행의 candidates (first_seen 계산용)
const firstSeen = new Map();
for (const it of $input.all()) {
  const r = it.json;
  if (!r.brand) continue;
  const k = keyOf(r.brand);
  const d = toDate(r.first_seen) || toDate(r.run_date);
  if (d && (!firstSeen.has(k) || d < firstSeen.get(k))) firstSeen.set(k, d);
}

// 올영 이미 큰 브랜드 (b_big.js ①과 같은 규칙 — 바꾸면 둘 다). oy_ranking 읽기가 없거나 비면 건너뜀
const OY_WIN = 8, OY_MIN = 6, OY_NEW = 8;
const oyBig = new Map(); // brandKey → 이유
if (S.skip_oy_big !== false) {
  const oyW = new Map(); // brandKey → Map(week → best rank)
  let latest = '';
  for (const r of storeRows('oy_ranking 읽기')) {
    const w = toDate(r.week_start), k = keyOf(r.brand), rank = num(r.rank);
    if (!w || !k || rank == null || w > ctx.period.last_week_start) continue;
    if (!oyW.has(k)) oyW.set(k, new Map());
    const m = oyW.get(k);
    if (!m.has(w) || rank < m.get(w)) m.set(w, rank);
    if (w > latest) latest = w;
  }
  if (latest) {
    const win = Array.from({ length: OY_WIN }, (_, i) => addDays(latest, -7 * i));
    const newLimit = addDays(latest, -7 * OY_NEW);
    for (const [k, m] of oyW) {
      const inWin = win.filter(w => m.has(w));
      const first = [...m.keys()].sort()[0];
      if (inWin.length >= OY_MIN && first <= newLimit)
        oyBig.set(k, `올영 페이셜팩 Top100 최근 ${OY_WIN}주 중 ${inWin.length}주 (최고 ${Math.min(...inWin.map(w => m.get(w)))}위)`);
    }
  }
}

let excludedCount = 0;
const rows = [];
for (const g of groups.values()) {
  if ([...g.keys].some(k => excludeKeys.has(k))) { excludedCount++; continue; }
  const names = [...g.names.entries()].sort((a, b) => b[1] - a[1] || (hasHangul(b[0]) - hasHangul(a[0])));
  const canonName = [...canon.entries()].find(([k]) => parent.has(k) && find(k) === g.root)?.[1];
  const brand = canonName || (names.find(([n]) => hasHangul(n)) || names[0])[0];
  const aliases = [...new Set(names.map(([n]) => n).filter(n => n && keyOf(n) !== keyOf(brand)))].slice(0, 5);
  const bk = keyOf(brand);
  const products = [...g.products.entries()]
    .map(([p, c]) => [clean(p.replace(new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')), c])
    .filter(([p]) => p.length >= 2)
    .sort((a, b) => b[1] - a[1]);
  const product = products.length ? products[0][0] : '';
  const search_terms = [...new Set([brand, ...aliases.filter(a => keyOf(a).length >= 2 && searchable(a)).slice(0, 3), product ? `${brand} ${product}` : ''].filter(Boolean))].slice(0, 5);
  const postIds = [...g.posts];
  const sources = [...new Set(postIds.map(p => postMeta.get(p)?.source).filter(Boolean))];
  const sample_urls = postIds.map(p => postMeta.get(p)?.url).filter(Boolean).slice(0, 3);
  const knownFirst = [...g.keys].map(k => firstSeen.get(k)).filter(Boolean).sort()[0];
  const cafes = new Set(postIds.map(p => postMeta.get(p)).filter(m => m && m.source === 'naver_cafe').map(m => cafeId(m.url)));
  const nonCafe = postIds.filter(p => postMeta.get(p)?.source !== 'naver_cafe').length;
  const blogN = postIds.filter(p => postMeta.get(p)?.source === 'naver_blog').length;
  const ytN = postIds.filter(p => postMeta.get(p)?.source === 'youtube').length;
  const bigWhy = [...g.keys].map(k => oyBig.get(k)).find(Boolean) || '';
  const first_seen = knownFirst && knownFirst < run_date ? knownFirst : run_date;
  rows.push({
    key: `${run_date}|${brand}`,
    run_date, brand,
    aliases: aliases.join(', '),
    product,
    search_terms: search_terms.join(', '),
    post_count: postIds.length,
    cafe_count: cafes.size,
    slot_count: nonCafe + cafes.size,
    blog_count: blogN,
    youtube_count: ytN,
    rank_score: 0,
    big_reason: bigWhy,
    sources: sources.join(', '),
    sample_urls: sample_urls.join(' '),
    first_seen,
    is_new: first_seen === run_date,
    short_name: bk.length <= 2,
    selected: false,
    rank: 0,
    note: '',
    _search_terms: search_terms,
  });
}
// 순위 점수: share = 채널별 비율 합 (채널 전체 = 모든 브랜드의 그 채널 언급 합) × 채널 비중, sum = 예전 방식(slot_count)
const byShare = S.candidate_rank !== 'sum';
const tot = { blog: 0, yt: 0, cafe: 0 };
for (const r of rows) { tot.blog += r.blog_count; tot.yt += r.youtube_count; tot.cafe += r.cafe_count; }
const share = (n, t) => t > 0 ? n / t : 0;
// 카페를 모은 날: 카페 탭에서 가장 이른 first_seen(첫날 받은 옛 글 포함 = 카페 수집을 시작한 날)부터 posts_to까지, 지난 4주 안만
const windowDays = Math.round((Date.parse(posts_to) - Date.parse(posts_from)) / 864e5) + 1;
const cafeStart = storeRows('카페 결과 읽기').map(r => toDate(r.first_seen)).filter(Boolean).sort()[0];
const cafeDays = !cafeStart || cafeStart > posts_to ? 0
  : Math.round((Date.parse(posts_to) - Date.parse(cafeStart > posts_from ? cafeStart : posts_from)) / 864e5) + 1;
const cafeCover = windowDays > 0 ? Math.min(1, cafeDays / windowDays) : 0;
const wt = { blog: S.rank_weight_blog ?? 1, yt: S.rank_weight_youtube ?? 1, cafe: (S.rank_weight_cafe ?? 1) * cafeCover };
const rawScore = r => byShare
  ? wt.blog * share(r.blog_count, tot.blog) + wt.yt * share(r.youtube_count, tot.yt) + wt.cafe * share(r.cafe_count, tot.cafe)
  : r.slot_count;
for (const r of rows) r.rank_score = byShare ? Math.round(1e5 * rawScore(r)) / 1e5 : r.slot_count;
rows.sort((a, b) => rawScore(b) - rawScore(a) || b.slot_count - a.slot_count || b.post_count - a.post_count || a.brand.localeCompare(b.brand, 'ko'));
let picked = 0;
rows.forEach((r, i) => {
  r.rank = i + 1;
  if (r.big_reason) { r.selected = false; r.note = `이미 큰 브랜드라 ③ 안 함: ${r.big_reason}`; return; }
  r.selected = picked < S.candidate_cap;
  if (r.selected) picked++;
  if (r.short_name) r.note = '이름이 짧아 일반 단어와 겹칠 수 있음: 제품명 붙은 검색어 권장';
});

const stats = { batches_ok: okBatches, batches_failed: failedBatches, blog_posts: storeStats.naver_blog.counted, blog_bad_rows: storeStats.naver_blog.bad, cafe_posts: storeStats.naver_cafe.counted, cafe_date_unknown: storeStats.naver_cafe.date_unknown, youtube_posts: storeStats.youtube.counted, brands: rows.length, excluded: excludedCount, oy_big_skipped: rows.filter(r => r.big_reason).length, rank_method: byShare ? 'share' : 'sum', rank_weights: byShare ? { blog: wt.blog, youtube: wt.yt, cafe: Math.round(1000 * wt.cafe) / 1000, cafe_days: cafeDays, window_days: windowDays } : null, selected: rows.filter(r => r.selected).length };
return rows.map(r => ({ json: { ...r, _stats: stats } }));
