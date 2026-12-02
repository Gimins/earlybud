// ① 카테고리 수집 2/4 — 네이버 블로그·카페 검색 요청: 검색어 × (블로그, 카페) × start 1·101·201 (최신순 100개씩)
// NAVER API HUB 검색 API (/search/v1/blog, /search/v1/cafearticle). 날짜 범위를 못 정해서, 4주보다 오래된 글은 다음 노드에서 버린다.
const ctx = $('설정 정리').first().json;
const out = [];
for (const q of ctx.settings.category_queries) {
  for (const [source, endpoint] of [['naver_blog', 'blog'], ['naver_cafe', 'cafearticle']]) {
    for (const start of [1, 101, 201]) out.push({ json: { q, source, endpoint, start } });
  }
}
return out;
