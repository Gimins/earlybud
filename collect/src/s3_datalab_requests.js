// ③ 브랜드별 재수집 3/7 — 데이터랩 요청: 브랜드당 1번, 수집 기간 전체 (SPEC 3장 5, 9장)
// 지수는 요청마다 0~100으로 다시 맞춰지므로 브랜드끼리 묶지 않고, 한 브랜드의 기간 전체를 한 번에 받는다.
const inp = $('받기').first().json;
const weeks = [...inp.weeks].map(toDate).sort();
return inp.brands.map((b, bi) => {
  const terms = brandTerms(b).slice(0, 20);  // 데이터랩은 그룹당 검색어 20개까지
  return { json: { brand_no: bi, brand: String(b.brand).trim(), body: {
    startDate: weeks[0],                              // 월요일
    endDate: addDays(weeks[weeks.length - 1], 6),     // 마지막 주 일요일
    timeUnit: 'week',
    keywordGroups: [{ groupName: String(b.brand).trim(), keywords: terms }],
  } } };
});
