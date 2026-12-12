// WF-F 블로그 매일 수집 2/3 — 새 글 고르기: 받은 글 중 blog_posts 탭에 아직 없는 글만 50개씩 묶어 LLM(브랜드 추출)에 넘긴다.
// 입력($input): blog_posts 탭 (이미 저장된 글. 탭이 비어 있으면 빈 item 하나)
// - 같은 글은 한 번만 읽는다 (URL 기준). 월요일 WF-A는 저장된 결과를 세기만 함
// - 기준 날짜(run_date, 비우면 오늘)에서 35일보다 오래된 글은 받지 않음 (후보 고르기는 최근 4주만 씀)
// - 묶음 형식은 WF-A '게시물 고르기'와 같음 → 같은 프롬프트·형식으로 브랜드를 뽑는다
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const BATCH = ctx.settings.extract_batch_size;
const oldest = addDays(ctx.run_date, -35);
const reqs = $('블로그 요청').all().map(i => i.json);
const stored = new Set($input.all().map(i => String(i.json.url ?? '').trim()).filter(Boolean));

const posts = [];
const seen = new Set();
let received = 0, errors = 0, already = 0, tooOld = 0;
$('블로그 검색').all().forEach((it, k) => {
  const j = it.json || {};
  if (j.error) { errors++; return; }
  const q = (reqs[(it.pairedItem && it.pairedItem.item) ?? k] || {}).q || '';
  for (const p of j.items || []) {
    received++;
    const url = String(p.link ?? '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    if (stored.has(url)) { already++; continue; }
    const date = toDate(p.postdate);
    if (!date || date < oldest || date > ctx.run_date) { tooOld++; continue; }
    posts.push({ post_id: `p${posts.length + 1}`, source: 'naver_blog', url, title: cut(p.title, 1000), desc: cut(p.description, 300), date, query: q });
  }
});
if (reqs.length && errors === reqs.length) throw new Error(`블로그 검색이 모두 실패 (${errors}번): 네이버 키·한도 확인`);

const stats = { requests: reqs.length, errors, received, stored_before: stored.size, already_stored: already, too_old: tooOld, new_posts: posts.length };
if (!posts.length) return [{ json: { stats } }];
const out = [];
for (let i = 0; i < posts.length; i += BATCH) {
  const chunk = posts.slice(i, i + BATCH);
  out.push({ json: {
    batch_no: out.length + 1,
    posts_text: chunk.map(p => `[${p.post_id}] (${p.source}) 제목: ${p.title}${p.desc ? ` | 설명: ${p.desc}` : ''}`).join('\n'),
    posts: chunk.map(({ post_id, url, title, date, query }) => ({ post_id, url, title, date, query })),
    stats,
  } });
}
return out;
