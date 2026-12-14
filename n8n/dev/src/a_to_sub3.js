// ③에 넘길 묶음: 선택된 후보(상한 30)만 하나의 item으로 넘긴다. (형식은 n8n/README.md의 "③ 입력" 참고)
const ctx = $('설정 정리').first().json;
// 오늘(YouTube 할당량 하루) 이미 쓴 YouTube 검색 유닛 (12/13 은지 제안): collect_log의 YouTube 행 searches × 100.
// ③은 하루 한도 10,000에서 이 값과 여유를 뺀 만큼만 씀(_collect.js ytLiveBudget). 평소 월요일은 WF-H 약 12번(1,200)이라 ③ 예산은 그대로 8,500,
// WF-H가 빠진 날을 메운 월요일에만 줄어 한도를 넘지 않음. 할당량 하루는 태평양 시간 0시 = 한국 17:00(서머타임엔 16:00)에 시작 → 안전하게 16:00부터 셈.
// 기록에 안 남는 사용(n8n 밖 시험, 같은 날 ③ 다시 돌리기)은 못 셈
function ytUsedUnits() {
  let rows = [];
  try { rows = $('collect_log 읽기').all().map(i => i.json); } catch (e) { return 0; }
  const now = kstNow();
  const today = now.slice(0, 10);
  const start = now.slice(11, 13) >= '16' ? `${today}T16:00` : `${addDays(today, -1)}T16:00`;
  let n = 0;
  for (const r of rows) {
    if (String(r.source ?? '') !== 'YouTube' || String(r.run_at ?? '') < start) continue;
    n += num(r.searches, num(r.requests, 0)) || 0;
  }
  return n * 100;
}
const picked = $('브랜드 합치기').all().map(i => i.json).filter(r => r.selected);
if (!picked.length) return [];
return [{ json: {
  sheet_id: ctx.sheet_id,
  mode: 'live',
  run_date: ctx.run_date,
  category_name: ctx.settings.category_name, // ③ 근거 검색어 '브랜드 + 카테고리' (12/14)
  settings: { cafe_exclude: ctx.settings.cafe_exclude, cafe_cap: ctx.settings.cafe_cap }, // ③ 카페 근거도 매일 수집과 같은 거래 카페 규칙
  start_date: ctx.period.start_date,
  end_date: ctx.period.end_date,
  weeks: ctx.period.weeks,
  brands: picked.map(r => ({ brand: r.brand, search_terms: r._search_terms, product: r.product || '' })), // product: ③ YouTube '브랜드 대표 제품' 검색 (12/14)
  yt_used_units: ytUsedUnits(),
  stats: picked[0]._stats,
} }];
