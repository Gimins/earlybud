// ③ 브랜드별 재수집 4/7 — 근거 링크용 네이버 블로그·카페 검색 (라이브만. 백테스트는 근거 링크를 쓰지 않음)
// 브랜드 × (블로그, 카페), display=10, sort=date (SPEC 9장 API 호출 표)
const inp = $('받기').first().json;
if (inp.mode === 'backtest') return [{ json: { skip: true } }];
const out = [];
inp.brands.forEach((b, bi) => {
  const q = String((b.search_terms || [])[0] || b.brand).trim();
  for (const [source, endpoint] of [['naver_blog', 'blog.json'], ['naver_cafe', 'cafearticle.json']]) {
    out.push({ json: { brand_no: bi, brand: String(b.brand).trim(), source, endpoint, q } });
  }
});
return out;
