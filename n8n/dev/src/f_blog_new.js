// WF-F 블로그 매일 수집 2/3 — 새 글 고르기: 받은 글 중 blog_posts 탭에 아직 없는 글만 50개씩 묶어 LLM(브랜드 추출)에 넘긴다.
// 입력($input): blog_posts 탭 (이미 저장된 글. 탭이 비어 있으면 빈 item 하나)
// - 같은 글은 한 번만 읽는다 (URL 기준). 월요일 WF-A는 저장된 결과를 세기만 함
// - 기준 날짜(run_date, 비우면 오늘)에서 35일보다 오래된 글은 받지 않음 (후보 고르기는 최근 4주만 씀)
// - 빈틈 확인: 검색어마다 이번에 받은 글이 지난번 저장분과 겹치는지 (stats.gaps → '빈틈 확인'이 오류 메일)
// - 묶음 형식은 WF-A '게시물 고르기'와 같음 → 같은 프롬프트·형식으로 브랜드를 뽑는다
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const BATCH = ctx.settings.extract_batch_size;
const oldest = addDays(ctx.run_date, -35);
const reqs = $('블로그 요청').all().map(i => i.json);
const storedRows = $input.all().map(i => i.json);
const stored = new Set(storedRows.map(r => String(r.url ?? '').trim()).filter(Boolean));
const storedQueries = new Set(storedRows.map(r => String(r.query ?? '').trim()).filter(Boolean));
const byQuery = new Map(); // 검색어 → { got, hit, oldest }: 빈틈 확인용

const posts = [];
const seen = new Set();
let received = 0, errors = 0, already = 0, tooOld = 0;
$('블로그 검색').all().forEach((it, k) => {
  const j = it.json || {};
  const q = (reqs[(it.pairedItem && it.pairedItem.item) ?? k] || {}).q || '';
  const bq = byQuery.get(q) || { got: 0, hit: false, oldest: '', err: 0 };
  byQuery.set(q, bq);
  if (j.error) { errors++; bq.err++; return; }
  for (const p of j.items || []) {
    received++;
    const url = String(p.link ?? '').trim();
    bq.got++;
    if (stored.has(url)) bq.hit = true;
    const pd = toDate(p.postdate);
    if (pd && (!bq.oldest || pd < bq.oldest)) bq.oldest = pd;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    if (stored.has(url)) { already++; continue; }
    const date = toDate(p.postdate);
    if (!date || date < oldest || date > ctx.run_date) { tooOld++; continue; }
    posts.push({ post_id: `p${posts.length + 1}`, source: 'naver_blog', url, title: cut(p.title, 1000), desc: cut(p.description, 300), date, query: q });
  }
});
if (reqs.length && errors === reqs.length) throw new Error(`블로그 검색이 모두 실패 (${errors}번): 네이버 키·한도 확인`);
// 지난번 AI가 실패한 글(status = llm_failed, 3번 미만)은 그 글만 다시 (12/12: 세 채널 같은 규칙)
const retry = storedRows.filter(r => String(r.status ?? '').trim() === 'llm_failed' && (Number(r.tries) || 0) < 3 && r.url);
for (const r of retry) posts.push({ post_id: `p${posts.length + 1}`, source: 'naver_blog', url: String(r.url).trim(), title: cut(r.title, 1000), desc: '', date: toDate(r.published_at), query: String(r.query ?? ''), tries: Number(r.tries) || 0 });

// 빈틈: 지난번에 받은 적 있는 검색어인데, 이번 최신 1,000개(10쪽을 다 채움) 중 저장된 글이 하나도 없으면
// 지난번 저장분과 이어지지 않은 것 → 그 사이 글을 못 받음 (하루 글이 1,000개를 넘거나 수집이 한동안 멈춘 경우)
const gaps = [...byQuery].filter(([q, b]) => storedQueries.has(q) && b.got >= 1000 && !b.hit).map(([q, b]) => ({ q, oldest: b.oldest }));
// 키워드별 결과 → 수집 기록(collect_log)에 한 줄씩
const by_query = [...new Set(reqs.map(r => r.q))].map(q => {
  const b = byQuery.get(q) || { got: 0, err: 0 };
  return { q, requests: reqs.filter(r => r.q === q).length, errors: b.err || 0, received: b.got, new_posts: posts.filter(p => p.query === q && !p.tries).length };
});
const stats = { source: '블로그', by_query, requests: reqs.length, errors, received, stored_before: stored.size, already_stored: already, too_old: tooOld, retry: retry.length, new_posts: posts.length - retry.length, gaps };
if (!posts.length) return [{ json: { stats } }];
const out = [];
for (let i = 0; i < posts.length; i += BATCH) {
  const chunk = posts.slice(i, i + BATCH);
  out.push({ json: {
    batch_no: out.length + 1,
    posts_text: chunk.map(p => `[${p.post_id}] (${p.source}) 제목: ${p.title}${p.desc ? ` | 설명: ${p.desc}` : ''}`).join('\n'),
    posts: chunk.map(({ post_id, url, title, date, query, tries }) => ({ post_id, url, title, date, query, tries: tries || 0 })),
    stats,
  } });
}
return out;
