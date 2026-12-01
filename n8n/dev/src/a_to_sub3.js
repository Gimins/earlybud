// ③에 넘길 묶음: 선택된 후보(상한 30)만 하나의 item으로 넘긴다. (형식은 n8n/README.md의 "③ 입력" 참고)
const ctx = $('설정 정리').first().json;
const picked = $('브랜드 합치기').all().map(i => i.json).filter(r => r.selected);
if (!picked.length) return [];
return [{ json: {
  sheet_id: ctx.sheet_id,
  mode: 'live',
  run_date: ctx.run_date,
  start_date: ctx.period.start_date,
  end_date: ctx.period.end_date,
  weeks: ctx.period.weeks,
  brands: picked.map(r => ({ brand: r.brand, search_terms: r._search_terms })),
  stats: picked[0]._stats,
} }];
