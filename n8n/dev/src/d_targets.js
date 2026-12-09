// 백테스트 대상 (SPEC 7장 표). YouTube 할당량 때문에 하루에 브랜드 1~2개씩: settings의 backtest_brands로 고른다(비우면 전부).
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const TARGETS = [
  { brand: '바이오던스', kind: '뜬 브랜드(간접 근거)', outcome_week: '2023-04-17', start_date: '2022-10-03', end_date: '2023-05-21', search_terms: ['바이오던스', 'BIODANCE', '바이오던스 마스크', '바이오던스 콜라겐'] },
  // 메노킨: 쇼핑 클릭이 2024-11에 이미 올라서(score/data), 상승 전 16주가 들어가도록 2024-03부터 받는다
  { brand: '메노킨', kind: '뜬 브랜드', outcome_week: '2025-05-05', start_date: '2024-03-04', end_date: '2025-06-29', search_terms: ['메노킨', '메노킨 버블팩'] },
  { brand: '리터니티', kind: '뜬 브랜드', outcome_week: '2025-05-05', start_date: '2024-10-21', end_date: '2025-06-29', search_terms: ['리터니티', '리터니티 율무팩'] },
  // 메디힐: 대형 브랜드 대조군 (2026-12-05). 결과 시점 없음. 메노킨·리터니티와 같은 기간이라 같은 주의 순위를 비교할 수 있다
  { brand: '메디힐', kind: '대형 브랜드(대조군)', outcome_week: '', start_date: '2024-03-04', end_date: '2025-06-29', search_terms: ['메디힐'] },
  // 2026 하반기 세트 (2026-12-05): 결과 시점 = 올리브영 페이셜팩 주간 순위(뷰틱스랩 아카이브)에서 처음 상위권(20위 안팎)에 든 주. Top3는 아님
  //   같은 기간(2025-11-03~2026-11-29)이라 같은 주 순위를 비교할 수 있다
  { brand: '셀올로지', kind: '뜬 브랜드(순위권)', outcome_week: '2026-07-27', start_date: '2025-11-03', end_date: '2026-11-29', search_terms: ['셀올로지'] },
  { brand: '아임프롬', kind: '뜬 브랜드(순위권)', outcome_week: '2026-08-31', start_date: '2025-11-03', end_date: '2026-11-29', search_terms: ['아임프롬'] },
  { brand: '에이프릴스킨', kind: '뜬 브랜드(순위권)', outcome_week: '2026-11-23', start_date: '2025-11-03', end_date: '2026-11-29', search_terms: ['에이프릴스킨'] },
  { brand: '비건이펙트', kind: '반짝 브랜드(대조군)', outcome_week: '', start_date: '2025-11-03', end_date: '2026-11-29', search_terms: ['비건이펙트'] },
  { brand: '라네즈', kind: '대형 브랜드(대조군)', outcome_week: '', start_date: '2025-11-03', end_date: '2026-11-29', search_terms: ['라네즈'] },
  { brand: '샤르드', kind: '반짝 브랜드(대조군)', outcome_week: '', start_date: '2025-09-08', end_date: '2026-04-26', search_terms: ['샤르드', '샤르드 멜라필', '멜라필 크림 마스크'] },
];
const want = new Set(S.backtest_brands.map(keyOf));
const picked = TARGETS.filter(t => !want.size || want.has(keyOf(t.brand)));
return picked.map(t => {
  // G를 계산할 수 있는 첫 주(앞 16주 뒤)부터 끝 주까지, 매주 월요일 run_date
  const weeks = [];
  for (let w = t.start_date; w <= t.end_date; w = addDays(w, 7)) weeks.push(w);
  const eval_dates = weeks.slice(15).map(w => addDays(w, 7));
  return { json: {
    ...t,
    sheet_id: ctx.sheet_id,
    mode: 'backtest',
    run_date: addDays(t.end_date, 1),
    weeks,
    eval_dates,
    brands: [{ brand: t.brand, search_terms: t.search_terms }],
    settings: S,
    skip_collect: S.backtest_skip_collect,
  } };
});
