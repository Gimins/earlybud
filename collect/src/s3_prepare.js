// ③ 브랜드별 재수집 1/8 — YouTube 첫 페이지 요청 만들기 (SPEC 3장 "수집 규칙", 9장 API 호출 표)
// 입력: 받기 item 1개 { mode, weeks: [...월요일], brands: [{ brand, search_terms }] }  (n8n/README.md "③ 재수집")
// - 검색어 변형마다 따로 검색한다. |(OR)로 묶으면 띄어쓰기 있는 검색어가 섞일 때 결과가 줄어서다 (메노킨 16개 → 11개).
// - 백테스트는 기간 전체를 COLLECT.yt_window_weeks주씩 나눠 검색한다 (검색 1번 최대 10페이지 = 500개). 검색어 전부, 예산 없음.
// - 라이브 (12/9 승재 승인):
//   Y7 지난주에도 지금 방식(count_method)으로 센 브랜드는 최근 yt_recent_weeks주만 세고, 그 전 주는 weekly 탭 기록을 쓴다.
//      12/14: 검색 기간은 16주 그대로, 최신순으로 3주 전을 지날 때까지만 받음 (3주 기간 검색은 영상이 19% 더 나와 G가 부풂)
//      처음 보는 브랜드(또는 옛 방식 기록만 있는 브랜드)는 16주 전체.
//   예산 순서 (12/14 승재): 여기서는 **브랜드명 검색 첫 페이지만** 만든다. 다른 표기·제품명 검색은 '③ 다음 쪽 계획'이
//      브랜드명 검색의 다음 페이지를 실제 필요한 만큼 배정한 뒤 남은 예산으로 배정한다.
//      예전엔 여기서 제품명 검색 첫 페이지까지 받고 다음 페이지 몫은 '16주 브랜드 1장' 식으로 짐작해 남겼는데, 12/14 아침 후보 30개는
//      다음 페이지가 약 45장 필요했지만 25장만 남아 중간 크기 브랜드가 '예산 부족'으로 빠졌다(예산을 85번으로 올려도 늘어난 만큼 제품명 첫 페이지로 감).
//      브랜드명 검색을 끝까지 못 받으면 브랜드가 점수에서 빠지지만, 제품명 검색이 빠지면 영상이 조금(12/14 실측 0~10%) 덜 잡힐 뿐이라서
const inp = $('받기').first().json;
const weeks = [...(inp.weeks || [])].map(toDate).filter(Boolean).sort();
if (!weeks.length) throw new Error('③ 입력에 weeks가 없어요 (n8n/README.md "③ 재수집" 형식)');
if (!(inp.brands || []).length) throw new Error('③ 입력에 brands가 없어요');
const live = inp.mode !== 'backtest';

// 지난 수집 기록 (라이브만): brandKey → Map(그 방식으로 센 주 → 언급 수)
const prevWeeks = new Map();
if (live) for (const it of safeAll('weekly 읽기 (지난 수집)')) {
  const r = it.json;
  if (r.source !== 'youtube' || r.metric !== 'mentions' || String(r.count_method || '') !== COLLECT.yt_count_method) continue;
  const k = keyOf(r.brand), w = toDate(r.week_start);
  if (!k || !w || num(r.value) == null) continue;
  if (!prevWeeks.has(k)) prevWeeks.set(k, new Map());
  prevWeeks.get(k).set(w, num(r.value, 0));
}
const recent = weeks.slice(-COLLECT.yt_recent_weeks);
const older = weeks.slice(0, weeks.length - recent.length);
const chunks = [];
for (let i = 0; i < weeks.length; i += COLLECT.yt_window_weeks) chunks.push(weeks.slice(i, i + COLLECT.yt_window_weeks));

const allTerms = inp.brands.map(brandTerms);
const plan = inp.brands.map(b => {
  const pw = prevWeeks.get(keyOf(b.brand));
  const incremental = live && older.length > 0 && !!pw && older.every(w => pw.has(w));
  // 저장된 앞 13주 영상 수: 큰 브랜드 판정을 16주 합계(저장된 13주 + 이번에 센 3주)로 (12/14)
  const prev_count = incremental ? older.reduce((t, w) => t + (pw.get(w) || 0), 0) : 0;
  return { incremental, wins: chunks, prev_count }; // 라이브는 chunks = 16주 하나. 지난주에도 센 브랜드도 16주 기간으로 검색하고 최근 3주만 셈 (12/14)
});

let left = live ? Math.floor(ytLiveBudget(inp) / 100) : Infinity;
const out = [];
const maxRank = live ? 0 : Math.max(0, ...allTerms.map(t => t.length - 1)); // 라이브는 브랜드명 검색만 (나머지는 ③ 다음 쪽 계획)
for (let rank = 0; rank <= maxRank; rank++) {
  inp.brands.forEach((b, bi) => {
    const t = allTerms[bi][rank];
    if (t == null) return;
    for (const w of plan[bi].wins) {
      if (left < 1) return; // 예산 끝: 이 검색은 하지 않음 (브랜드명 검색이 빠지면 ③ 브랜드 행에서 실패 처리)
      left--;
      out.push({ json: { ...ytReqFor(b, bi, rank, t, w, plan[bi].incremental, plan[bi].incremental ? recent : w),
        ...(plan[bi].incremental ? { prev_count: plan[bi].prev_count } : {}) } });
    }
  });
}
return out;
