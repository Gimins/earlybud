// ① 카테고리 수집 2/4 — 네이버 카페 검색 요청: 검색어 × start 1·101·201 (최신순 100개씩 = 300개)
// NAVER API HUB 검색 API /search/v1/cafearticle. 카페는 검색 결과에 날짜가 없어 최신순으로 받고 최근 글로 본다.
// 블로그는 여기서 받지 않는다: WF-F(매일 06:00)가 매일 최신 1,000개씩 받아 브랜드까지 뽑아 blog_posts 탭에 쌓고,
// ② 브랜드 합치기가 최근 4주를 센다 (12/12 승재 결정: 월요일 한 번 최신순으로는 4주 중 1~5일치뿐, 정확도순은 2015년 글까지 섞임)
const ctx = $('설정 정리').first().json;
const out = [];
for (const q of ctx.settings.category_queries) {
  for (const start of [1, 101, 201]) out.push({ json: { q, source: 'naver_cafe', endpoint: 'cafearticle', sort: 'date', start } });
}
return out;
