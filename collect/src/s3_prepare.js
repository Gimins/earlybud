// ③ 브랜드별 재수집 1/7 — YouTube 검색 요청 만들기 (SPEC 3장 "수집 규칙", 9장 API 호출 표)
// 입력: 받기 item 1개 { mode, weeks: [...월요일], brands: [{ brand, search_terms }] }  (n8n/README.md "③ 재수집")
// - 기간 전체를 COLLECT.yt_window_weeks주씩 나눠 검색한다. 라이브(16주)는 1번, 백테스트(약 70주)는 4~5번.
//   한 번에 최대 10페이지(500개)라서, 긴 기간을 한 번에 검색하면 오래된 주가 잘린다.
// - q는 검색어 변형을 |(OR)로 묶는다: 메노킨|MENOKIN|메노킨 버블팩
const inp = $('받기').first().json;
const weeks = [...(inp.weeks || [])].map(toDate).filter(Boolean).sort();
if (!weeks.length) throw new Error('③ 입력에 weeks가 없어요 (n8n/README.md "③ 재수집" 형식)');
if (!(inp.brands || []).length) throw new Error('③ 입력에 brands가 없어요');
const out = [];
inp.brands.forEach((b, bi) => {
  const terms = brandTerms(b);
  for (let i = 0; i < weeks.length; i += COLLECT.yt_window_weeks) {
    const w = weeks.slice(i, i + COLLECT.yt_window_weeks);
    out.push({ json: {
      brand_no: bi, brand: String(b.brand).trim(), window: `${w[0]}~${addDays(w[w.length - 1], 6)}`,
      q: terms.join('|'),
      publishedAfter: kstStartUTC(w[0]),
      publishedBefore: kstStartUTC(addDays(w[w.length - 1], 7)),
    } });
  }
});
return out;
