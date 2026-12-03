// ③ 브랜드별 재수집 1/7 — YouTube 검색 요청 만들기 (SPEC 3장 "수집 규칙", 9장 API 호출 표)
// 입력: 받기 item 1개 { mode, weeks: [...월요일], brands: [{ brand, search_terms }] }  (n8n/README.md "③ 재수집")
// - 기간 전체를 COLLECT.yt_window_weeks주씩 나눠 검색한다. 라이브(16주)는 1번, 백테스트(약 70주)는 4~5번.
//   한 번에 최대 10페이지(500개)라서, 긴 기간을 한 번에 검색하면 오래된 주가 잘린다.
// - 검색어 변형마다 따로 검색한다 (기간 조각 × 검색어). |(OR)로 묶으면 띄어쓰기 있는 검색어가 섞일 때
//   결과가 줄어서다 (메노킨 16개 → 11개). 같은 영상은 ③ 영상 ID 묶기·브랜드 행에서 영상 ID로 한 번만 센다.
// - 라이브는 하루 무료 한도 안에서: COLLECT.yt_live_budget_units까지 모든 브랜드의 첫 검색어 → 둘째 → … 순서로 (백테스트는 전부).
const inp = $('받기').first().json;
const weeks = [...(inp.weeks || [])].map(toDate).filter(Boolean).sort();
if (!weeks.length) throw new Error('③ 입력에 weeks가 없어요 (n8n/README.md "③ 재수집" 형식)');
if (!(inp.brands || []).length) throw new Error('③ 입력에 brands가 없어요');
const out = [];
const nWin = Math.ceil(weeks.length / COLLECT.yt_window_weeks);
const allTerms = inp.brands.map(brandTerms);
// 브랜드마다 검색할 검색어 수
const take = allTerms.map(t => t.length);
if (inp.mode !== 'backtest') {
  let left = Math.floor(COLLECT.yt_live_budget_units / 100);
  take.fill(0);
  for (let rank = 0; left > 0; rank++) {
    let added = false;
    allTerms.forEach((t, bi) => { if (left >= nWin && rank < t.length) { take[bi]++; left -= nWin; added = true; } });
    if (!added) break;
  }
}
inp.brands.forEach((b, bi) => {
  const searchTerms = allTerms[bi].slice(0, take[bi]);
  for (let i = 0; i < weeks.length; i += COLLECT.yt_window_weeks) {
    const w = weeks.slice(i, i + COLLECT.yt_window_weeks);
    for (const t of searchTerms) out.push({ json: {
      brand_no: bi, brand: String(b.brand).trim(), window: `${w[0]}~${addDays(w[w.length - 1], 6)} "${t}"`,
      q: t,
      publishedAfter: kstStartUTC(w[0]),
      publishedBefore: kstStartUTC(addDays(w[w.length - 1], 7)),
    } });
  }
});
return out;
