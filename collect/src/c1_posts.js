// ① 카테고리 수집 2/3 — posts 탭 [2] 행 만들기: YouTube 결과를 한 형식으로 (source, query, url, title, description, published_at)
// 블로그·카페는 ①에서 받지 않는다: n8n WF-F·WF-G가 매일 받아 blog_posts·cafe_posts 탭에 쌓고 ②가 지난 4주를 센다 (12/12 승재 결정)
// - 4주(posts_from ~ posts_to) 밖의 글은 버림
// - 같은 URL이 여러 검색어에서 나오면 처음 것 하나만
// - 행이 하나도 없으면 { _none: true } 하나만 돌려줌 → 다음 IF가 시트 쓰기를 건너뜀
const ctx = $('설정 정리').first().json;
const { posts_from, posts_to } = ctx.period;
const ytReq = $('① YouTube 요청').all().map(i => i.json);
const inRange = d => !d || (d >= posts_from && d <= posts_to);

const rows = new Map();
const add = r => { if (r.url && !rows.has(r.url)) rows.set(r.url, r); };

for (const it of $('① YouTube 검색').all()) {
  const j = it.json;
  if (isErr(j)) continue;
  const req = ytReq[pairedIndex(it)] || {};
  for (const v of j.items || []) {
    const id = v.id && v.id.videoId;
    if (!id) continue;
    const s = v.snippet || {};
    const date = toDate(s.publishedAt);
    if (!inRange(date)) continue;
    add({ source: 'youtube', query: req.q || '', url: ytUrl(id), title: clean(s.title),
          description: clean(s.description).slice(0, COLLECT.desc_chars), published_at: date });
  }
}
const out = [...rows.values()];
return out.length ? out.map(r => ({ json: r })) : [{ json: { _none: true } }];
