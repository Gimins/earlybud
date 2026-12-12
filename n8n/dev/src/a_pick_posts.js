// ② 정제 1/3 — 게시물 고르기: posts 탭([2])에서 최근 4주 글만 남기고 중복을 없앤 뒤 50개씩 묶는다.
// 글자 단위로 자르기: .slice는 이모지를 반으로 잘라 반쪽 글자를 남기고, 그게 LLM 요청에 들어가면 400으로 거절됨 (12/12)
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const { posts_from, posts_to } = ctx.period;
const BATCH = ctx.settings.extract_batch_size;

const seen = new Set();
const posts = [];
let skippedOld = 0, skippedDup = 0;
for (const it of $input.all()) {
  const r = it.json;
  const url = String(r.url ?? '').trim();
  const title = cut(r.title, 1000);
  if (!url && !title) continue;
  const date = toDate(r.published_at);
  // 카페는 날짜가 비어 있을 수 있음 → 최근 검색 결과라 그대로 둔다
  if (date && (date < posts_from || date > posts_to)) { skippedOld++; continue; }
  const dedupKey = url || `${r.source}|${title}`;
  if (seen.has(dedupKey)) { skippedDup++; continue; }
  seen.add(dedupKey);
  posts.push({
    post_id: `p${posts.length + 1}`,
    source: String(r.source ?? '').trim(),
    url, title,
    desc: cut(r.description, 300),
    date,
  });
}

// 글이 하나도 없으면(YouTube 한도 바닥 등) 빈 묶음 하나를 넘긴다: 다음 단계가 멈추지 않고 블로그·카페(WF-F·WF-G 탭)만으로 후보를 고르게 (12/12)
if (!posts.length) return [{ json: { batch_no: 0, posts_text: '(게시물 없음)', posts: [], stats: { total_posts: 0, skipped_old: skippedOld, skipped_dup: skippedDup } } }];
const out = [];
for (let i = 0; i < posts.length; i += BATCH) {
  const chunk = posts.slice(i, i + BATCH);
  const posts_text = chunk
    .map(p => `[${p.post_id}] (${p.source}) 제목: ${p.title}${p.desc ? ` | 설명: ${p.desc}` : ''}`)
    .join('\n');
  out.push({ json: {
    batch_no: out.length + 1,
    posts_text,
    posts: chunk.map(({ post_id, source, url, title }) => ({ post_id, source, url, title })),
    stats: { total_posts: posts.length, skipped_old: skippedOld, skipped_dup: skippedDup },
  } });
}
return out;
