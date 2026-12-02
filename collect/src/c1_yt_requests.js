// ① 카테고리 수집 1/4 — YouTube 검색 요청: 카테고리 검색어마다 최근 4주 (SPEC 3장 [2], 9장 API 호출 표)
// 다음 HTTP 노드가 검색어마다 최대 4페이지(200개)를 받는다.
const ctx = $('설정 정리').first().json;
const { posts_from, posts_to } = ctx.period;
return ctx.settings.category_queries.map(q => ({ json: {
  q,
  publishedAfter: kstStartUTC(posts_from),             // 4주 전 월요일 0시(한국)
  publishedBefore: kstStartUTC(addDays(posts_to, 1)),  // 지난주 일요일 24시(한국)
} }));
