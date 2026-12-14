// ③ 브랜드별 재수집 4/7 — 근거 링크용 네이버 블로그·카페 검색 (라이브만. 백테스트는 근거 링크를 쓰지 않음)
// 브랜드 × (블로그, 카페) × 검색어 2개, display=100, sort=date (SPEC 9장 API 호출 표)
// 12/14 승재 결정: 예전엔 최신 10개만 받고 걸렀더니, 월요일 7시엔 인기 브랜드의 최신 10개가 전부 그날 새벽 글이라
//   날짜 규칙에 다 걸려 블로그 근거 0개인 브랜드가 30개 중 17개였음 → 100개 받고 거른 뒤 고름(③ 브랜드 행 만들기).
// 검색어 2개: ① 브랜드명(또는 첫 검색어) ② 브랜드명 + 카테고리 이름('랩고니 마스크팩'). ②는 이름이 흔한 단어인 브랜드
//   (랩고니 → 철새 '고니' 글)도 화장품 글이 잡히게. 결과는 합쳐서 같은 글은 하나로. 네이버 검색 하루 25,000번이라 여유
const inp = $('받기').first().json;
if (inp.mode === 'backtest') return [{ json: { skip: true } }];
const cat = String(inp.category_name ?? '').trim();
const out = [];
inp.brands.forEach((b, bi) => {
  const brand = String(b.brand).trim();
  const q1 = String((b.search_terms || [])[0] || brand).trim();
  const qs = [...new Set([q1, cat ? `${brand} ${cat}` : ''].filter(Boolean))];
  for (const [source, endpoint] of [['naver_blog', 'blog'], ['naver_cafe', 'cafearticle']]) {
    for (const q of qs) out.push({ json: { brand_no: bi, brand, source, endpoint, q } });
  }
});
return out;
