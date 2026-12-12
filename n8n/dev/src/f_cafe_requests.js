// WF-G 카페 매일 수집 1/3 — 요청: 카테고리 검색어마다 네이버 카페글 최신순(sort=date) 100개 × 10쪽 = 1,000개 (API 최대)
// 왜 매일: 카페 검색은 날짜를 못 정하고(파라미터는 query·display·start·sort뿐, 12/12 문서·실험 확인) 결과에 날짜 칸도 없다.
// 월요일 한 번 최신 300개는 마스크팩이 약 2일치, 워시오프팩은 2~3달 전 글까지 섞였다(12/12 실측: 하루 새 글 마스크팩 약 180 · 시트·겔 약 30 · 워시오프 약 4).
// 매일 받으면 새 글을 하루 안에 처음 보게 되어 '처음 본 날'을 날짜로 쓸 수 있다 (12/12 승재 결정)
const ctx = $('설정 정리').first().json;
const out = [];
for (const q of queriesToRun(ctx.settings.category_queries)) {   // 월요일 WF-A 호출이면 오늘 성공한 키워드는 건너뜀 (수집 기록 확인)
  for (let p = 0; p < 10; p++) out.push({ json: { q, start: 1 + 100 * p } });
}
return out;
