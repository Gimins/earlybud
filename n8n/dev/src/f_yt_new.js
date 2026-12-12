// WF-H YouTube 매일 수집 2/3 — 새 영상 고르기: 받은 영상 중 한글이 있는 영상만(12/12 승재 승인, ③과 같은 규칙 Y2),
// youtube_posts 탭에 없는 것만 50개씩 묶어 LLM(브랜드 추출)에 넘긴다. 지난번 LLM이 실패한 영상(status = llm_failed, 3번 미만)도 다시.
// - 날짜: 영상의 올린 시각(publishedAt)을 한국 날짜로
// - 잘림 확인: 한 기간에서 10쪽(500개)을 받고도 다음 쪽이 남으면 그 기간을 다 못 받은 것 → stats.gaps (→ '빈틈 확인'이 오류 메일)
// - 검색 횟수: 받은 쪽 수 = 쓴 검색 횟수 (하루 한도 100번)
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const hasKorean = s => /[가-힣]/.test(String(s ?? ''));
const ctx = $('설정 정리').first().json;
const BATCH = ctx.settings.extract_batch_size;
const reqs = $('YouTube 요청').all().map(i => i.json);
const storedRows = $('youtube_posts 읽기').all().map(i => i.json);
const stored = new Set(storedRows.map(r => String(r.url ?? '').trim()).filter(Boolean));
const retry = storedRows.filter(r => String(r.status ?? '').trim() === 'llm_failed' && (Number(r.tries) || 0) < 3 && r.url);
const perReq = new Map(); // 요청 번호 → { pages, lastNext }
const posts = [];
const seen = new Set();
let received = 0, errors = 0, already = 0, foreign = 0;
$input.all().forEach((it, k) => {
  const j = it.json || {};
  const ri = (it.pairedItem && it.pairedItem.item) ?? k;
  const pr = perReq.get(ri) || { pages: 0, lastNext: false, err: false };
  perReq.set(ri, pr);
  pr.pages++;
  if (j.error) { errors++; pr.err = true; return; }
  pr.lastNext = !!j.nextPageToken;
  const q = (reqs[ri] || {}).q || '';
  for (const v of j.items || []) {
    const id = v.id && v.id.videoId;
    if (!id) continue;
    received++;
    const url = `https://www.youtube.com/watch?v=${id}`;
    const s = v.snippet || {};
    if (seen.has(url)) continue;
    seen.add(url);
    if (stored.has(url)) { already++; continue; }
    if (!hasKorean(`${s.title} ${s.description}`)) { foreign++; continue; }
    posts.push({ post_id: `p${posts.length + 1}`, source: 'youtube', url, title: cut(s.title, 1000), desc: cut(s.description, 300),
                 date: toDate(s.publishedAt), query: q, channel: cut(s.channelTitle, 100) });
  }
});
const searches = [...perReq.values()].reduce((a, p) => a + p.pages, 0);
if (reqs.length && [...perReq.values()].filter(p => p.err).length >= reqs.length) throw new Error(`YouTube 검색이 모두 실패 (${errors}번): 키·하루 검색 한도(100번) 확인`);
for (const r of retry) {
  posts.push({ post_id: `p${posts.length + 1}`, source: 'youtube', url: String(r.url).trim(), title: cut(r.title, 1000), desc: '',
               date: toDate(r.published_at), query: String(r.query ?? ''), channel: String(r.channel ?? ''), tries: Number(r.tries) || 0 });
}
const gaps = [...perReq].filter(([, p]) => p.pages >= 10 && p.lastNext).map(([ri]) => ({ q: (reqs[ri] || {}).q, oldest: `${(reqs[ri] || {}).publishedAfter} ~ ${(reqs[ri] || {}).publishedBefore} 기간이 500개를 넘어 잘림` }));
// 키워드별 결과 → 수집 기록(collect_log). YouTube는 받은 기간도 남겨 다음 수집이 빠진 날짜부터 받게 함
const by_query = [...new Set(reqs.map(r => r.q))].map(q => {
  const idx = reqs.map((r, i) => r.q === q ? i : -1).filter(i => i >= 0);
  const ps = idx.map(i => perReq.get(i) || { pages: 0, err: true });
  return { q, requests: idx.length, errors: ps.filter(p => p.err || !p.pages).length, searches: ps.reduce((a, p) => a + p.pages, 0),
           received: posts.filter(p => p.query === q).length, new_posts: posts.filter(p => p.query === q && !p.tries).length,
           window_from: toDate(idx.map(i => reqs[i].publishedAfter).sort()[0]), window_to: toDate(idx.map(i => reqs[i].publishedBefore).sort().pop()) };
});
const stats = { source: 'YouTube', by_query, requests: reqs.length, searches, errors, received, already_stored: already, not_korean: foreign,
                retry: retry.length, new_posts: posts.length - retry.length, first_run: reqs.some(r => r.first_run), gaps };
if (!posts.length) return [{ json: { stats } }];
const out = [];
for (let i = 0; i < posts.length; i += BATCH) {
  const chunk = posts.slice(i, i + BATCH);
  out.push({ json: {
    batch_no: out.length + 1,
    posts_text: chunk.map(p => `[${p.post_id}] (${p.source}) 제목: ${p.title}${p.desc ? ` | 설명: ${p.desc}` : ''}`).join('\n'),
    posts: chunk.map(({ post_id, url, title, date, query, channel, tries }) => ({ post_id, url, title, date, query, channel, tries: tries || 0 })),
    stats,
  } });
}
return out;
