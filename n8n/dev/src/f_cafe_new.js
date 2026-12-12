// WF-G 카페 매일 수집 2/3 — 새 글 고르기: 받은 글 중 cafe_posts 탭에 아직 없는 글만, 거래 카페를 빼고 카페 한 곳당 검색어별 cafe_cap개(기본 5)까지,
// 50개씩 묶어 LLM(브랜드 추출)에 넘긴다. 입력($input): cafe_posts 탭 (비어 있으면 빈 item 하나)
// - 날짜: 카페 결과에는 날짜가 없어서 '처음 본 날'(first_seen)을 쓴다. 지금 시각에서 12시간 뺀 날:
//   06:00 수집은 대부분 전날 밤 글이라 전날, 18:00 수집은 그날 낮 글이라 그날, 월요일 07시대 WF-A 호출은 일요일
// - 처음 받는 날(탭이 비어 있음)의 글은 언제 쓴 글인지 모름 → date_known = false, 후보 고르기에서 세지 않음
// - 그 뒤로는 검색어마다 최신순 목록을 위에서 내려가다 **저장된 글을 처음 만나면 그 아래는 받지 않음**: 지난번보다 옛 글
//   (첫날 AI 실패·카페당 상한으로 빠졌던 글)이 '처음 본 날'로 새 글처럼 찍히지 않게 (12/12 첫 수집에서 2묶음 실패·상한 1,116개)
// - 거래 카페·카페당 상한 (12/5 팀 합의, 기본값은 collect/src/_collect.js COLLECT와 같게): settings의 cafe_cap·cafe_exclude가 있으면 그 값
// - 빈틈 확인: 지난번 받은 적 있는 검색어인데 이번 1,000개 중 저장된 글이 하나도 없으면 stats.gaps (→ '빈틈 확인'이 오류 메일)
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const BATCH = S.extract_batch_size;
const capN = Number(S.cafe_cap);
const CAP = Number.isFinite(capN) && capN > 0 ? capN : 5;
const EX_IDS = new Set((S.cafe_exclude && S.cafe_exclude.length ? S.cafe_exclude : ['joonggonara', 'baramkor', 'purple4jqa5', 'trtransaction']).map(x => String(x).trim().toLowerCase()));
const EX_WORDS = ['중고', '거래'];
const cafeIdOf = url => (String(url || '').match(/cafe\.naver\.com\/([^/?#]+)/i) || [])[1]?.toLowerCase() || '';
const seenDate = toDate(new Date(Date.now() - 12 * 3600e3).toISOString());

const reqs = $('카페 요청').all().map(i => i.json);
const storedRows = $input.all().map(i => i.json);
const stored = new Set(storedRows.map(r => String(r.url ?? '').trim()).filter(Boolean));
const storedQueries = new Set(storedRows.map(r => String(r.query ?? '').trim()).filter(Boolean));
const firstRun = stored.size === 0;
// 지난번에 LLM이 실패한 글(status = llm_failed, 3번 미만)은 그 글만 다시 LLM에. 처음 본 날·date_known은 그대로
const retry = storedRows.filter(r => String(r.status ?? '').trim() === 'llm_failed' && (Number(r.tries) || 0) < 3 && r.url);
const byQuery = new Map();
const perCafe = new Map();
const posts = [];
const seen = new Set();
let received = 0, errors = 0, already = 0, excluded = 0, capped = 0, below = 0;
$('카페 검색').all().forEach((it, k) => {
  const j = it.json || {};
  const q = (reqs[(it.pairedItem && it.pairedItem.item) ?? k] || {}).q || '';
  const bq = byQuery.get(q) || { got: 0, hit: false, err: 0 };
  byQuery.set(q, bq);
  if (j.error) { errors++; bq.err++; return; }
  for (const p of j.items || []) {
    received++;
    const url = String(p.link ?? '').trim();
    bq.got++;
    if (stored.has(url)) { bq.hit = true; already++; continue; }
    if (bq.hit) { below++; continue; }          // 저장된 글보다 아래 = 지난번보다 옛 글
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const cafe_id = cafeIdOf(p.cafeurl) || cafeIdOf(url);
    const cafename = clean(p.cafename);
    if (EX_IDS.has(cafe_id) || EX_WORDS.some(w => cafename.includes(w))) { excluded++; continue; }
    const ck = `${q}|${cafe_id || cafename}`;
    if ((perCafe.get(ck) || 0) >= CAP) { capped++; continue; }   // 최신순이라 최신 글부터 남음
    perCafe.set(ck, (perCafe.get(ck) || 0) + 1);
    posts.push({ post_id: `p${posts.length + 1}`, source: 'naver_cafe', url, title: cut(p.title, 1000), desc: cut(p.description, 300),
                 query: q, cafe_id, cafename, first_seen: seenDate, date_known: !firstRun });
  }
});
if (reqs.length && errors === reqs.length) throw new Error(`카페 검색이 모두 실패 (${errors}번): 네이버 키·한도 확인`);
for (const r of retry) {
  posts.push({ post_id: `p${posts.length + 1}`, source: 'naver_cafe', url: String(r.url).trim(), title: cut(r.title, 1000), desc: '', query: String(r.query ?? ''),
               cafe_id: String(r.cafe_id ?? ''), cafename: String(r.cafename ?? ''), first_seen: toDate(r.first_seen), date_known: truthy(r.date_known), tries: Number(r.tries) || 0 });
}
const gaps = [...byQuery].filter(([q, b]) => storedQueries.has(q) && b.got >= 1000 && !b.hit).map(([q]) => ({ q, oldest: '날짜 없음(카페)' }));
// 키워드별 결과 → 수집 기록(collect_log)에 한 줄씩
const by_query = [...new Set(reqs.map(r => r.q))].map(q => {
  const b = byQuery.get(q) || { got: 0, err: 0 };
  return { q, requests: reqs.filter(r => r.q === q).length, errors: b.err || 0, received: b.got, new_posts: posts.filter(p => p.query === q && !p.tries).length };
});
const stats = { source: '카페', by_query, requests: reqs.length, errors, received, stored_before: stored.size, already_stored: already,
                excluded_cafes: excluded, over_cap: capped, below_last: below, retry: retry.length, new_posts: posts.length - retry.length, first_run: firstRun, first_seen: seenDate, gaps };
if (!posts.length) return [{ json: { stats } }];
const out = [];
for (let i = 0; i < posts.length; i += BATCH) {
  const chunk = posts.slice(i, i + BATCH);
  out.push({ json: {
    batch_no: out.length + 1,
    posts_text: chunk.map(p => `[${p.post_id}] (${p.source}) 제목: ${p.title}${p.desc ? ` | 설명: ${p.desc}` : ''}`).join('\n'),
    posts: chunk.map(({ post_id, url, title, query, cafe_id, cafename, first_seen, date_known, tries }) => ({ post_id, url, title, query, cafe_id, cafename, first_seen, date_known, tries: tries || 0 })),
    stats,
  } });
}
return out;
