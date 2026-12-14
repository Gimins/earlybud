// ③ 브랜드별 재수집 1/8 — YouTube 첫 페이지 요청 만들기 (SPEC 3장 "수집 규칙", 9장 API 호출 표)
// 입력: 받기 item 1개 { mode, weeks: [...월요일], brands: [{ brand, search_terms }] }  (n8n/README.md "③ 재수집")
// - 검색어 변형마다 따로 검색한다. |(OR)로 묶으면 띄어쓰기 있는 검색어가 섞일 때 결과가 줄어서다 (메노킨 16개 → 11개).
// - 백테스트는 기간 전체를 COLLECT.yt_window_weeks주씩 나눠 검색한다 (검색 1번 최대 10페이지 = 500개).
// - 라이브 (12/9 승재 승인):
//   Y7 지난주에도 v2 방식으로 센 브랜드는 최근 yt_recent_weeks주만 검색하고, 그 전 주는 weekly 탭 기록을 쓴다.
//      처음 보는 브랜드(또는 옛 방식 기록만 있는 브랜드)는 16주 전체.
//   Y5 예산(yt_live_budget_units)은 첫 페이지 + 다음 페이지를 모두 센다. 여기서는 첫 페이지(100)를
//      모든 브랜드의 브랜드명 검색 → 둘째 검색어 → … 순서로 배정하고, 남는 예산은 '③ 다음 쪽 계획'이 쓴다.
//      둘째 검색어부터는 다음 페이지 몫(yt_next_reserve_per_full)을 남겨 둔다: 브랜드명 검색을 끝까지 못 받으면 브랜드가 실패하지만,
//      제품명 검색이 빠지면 언급이 조금 덜 잡힐 뿐이라서 (12/9: 새 후보 30개가 16주 전체면 첫 페이지가 70번을 다 써서
//      영상이 50개 넘는 브랜드는 전부 실패했음)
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
  // 브랜드명 검색의 다음 페이지 몫: 16주 전체면 yt_next_reserve_per_full페이지, 최근 3주만이면 지난 기록의 최근 3주 언급 수로
  // (검색 결과는 센 언급보다 많아서 25% 얹어 50개마다 1페이지, 첫 페이지 몫은 뺌). 첫 페이지로 바로 큰 브랜드가 될 브랜드(3주 검색은 기준 2배)는 0
  const lastSum = incremental ? [...pw.keys()].sort().slice(-COLLECT.yt_recent_weeks).reduce((s, w) => s + pw.get(w), 0) : 0;
  const bigEarly = lastSum > ytBigEarlyLimit({ win_weeks: recent.length }); // 첫 페이지로 바로 큰 브랜드가 될 만큼이면 다음 쪽 몫 0 (3주 검색은 2배 기준, 12/14)
  const reserve = !live ? 0 : !incremental ? chunks.length * (COLLECT.yt_next_reserve_per_full || 0)
    : bigEarly ? 0 : Math.min(COLLECT.yt_max_pages - 1, Math.max(0, Math.ceil(lastSum * 1.25 / 50) - 1));
  return { incremental, wins: incremental ? [recent] : chunks, reserve };
});

let left = live ? Math.floor(ytLiveBudget(inp) / 100) : Infinity;
const reserve = plan.reduce((s, p) => s + p.reserve, 0);
const out = [];
for (let rank = 0; ; rank++) {
  let any = false;
  inp.brands.forEach((b, bi) => {
    const t = allTerms[bi][rank];
    if (t == null) return;
    any = true;
    for (const w of plan[bi].wins) {
      if (left < 1 || (rank > 0 && left <= reserve)) return; // 예산 끝 (제품명 검색은 다음 페이지 몫을 남기고): 이 검색은 하지 않음 (브랜드명 검색이 빠지면 ③ 브랜드 행에서 실패 처리)
      left--;
      out.push({ json: {
        brand_no: bi, brand: String(b.brand).trim(), term_rank: rank, incremental: plan[bi].incremental,
        window: `${w[0]}~${addDays(w[w.length - 1], 6)} "${t}"`, win_weeks: w.length,
        q: t,
        publishedAfter: kstStartUTC(w[0]),
        publishedBefore: kstStartUTC(addDays(w[w.length - 1], 7)),
      } });
    }
  });
  if (!any) break;
}
return out;
