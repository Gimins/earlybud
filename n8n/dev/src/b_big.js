// 이미 큰 브랜드 판정 (결정 7·Y4, 12/9 승재 승인) — Top5에서 빼고 리포트 "이미 큰 브랜드(참고)" 칸에 보여 줄 브랜드
//  ① 올영 페이셜팩 Top100(oy_ranking 탭)에 최근 8주 중 6주 이상 + 처음 들어온 지 8주가 지남
//     (처음 들어온 지 8주 안은 은지님 '올영 모니터링'이 '막 뜨는 신호'로 봄 → 겹치지 않게)
//  ② ③ 재수집에서 YouTube 16주 500개를 넘는 속도 (weekly 탭 youtube·over_cap 행, 이번 실행의 지난주)
// 돌려주는 것: item 1개 { big: [{ brand, reason, oy_weeks_8, oy_best, oy_first, over_cap }], oy_new: [...], oy_ref_week, oy_note }
// oy_new (12/9 은지, 올영 '놓치지 않기' M1): oy_ranking 전체 기록에서 처음 Top100에 들어온 지 8주 안인 브랜드.
//   { brand, first_week, first_rank, best_rank, latest_rank, weeks_in, top30, sale_entry, full_price_stay } · top30 = 첫 진입이 30위 안 → '바로 상위권'
//   sale_entry = 첫 진입 주 상품 가격이 그 상품의 지금까지 최고가보다 10% 넘게 쌈 → '세일 주 진입' 배지 (12/9 은지: 알림에서 빼지 않고 표시만)
//   full_price_stay = 그 뒤 정가(최고가의 90% 이상)인 주에도 Top100에 있었음. 세일 진입이 아니면 null
//   8주가 지나면 알림이 끝나고 위 ① 큰 브랜드 규칙이 이어받음. 큰 브랜드(②)로 잡힌 건 뺌. 근거: score/results/oy_monitoring.md
const ctx = $('설정 정리').first().json;
const P = ctx.period;
const OY_WIN = 8, OY_MIN = 6, OY_NEW = 8;

// ① 올영: 기준 주 = 이번 실행의 지난주(또는 그 전에 올라온 가장 최근 주). 랭킹은 주가 끝난 뒤 올라와서 늦을 수 있음
const oy = new Map(); // brandKey → { name, weeks: Map(week → best rank), prod: Map(week → { pid, price } 그 주 최고 순위 상품) }
const pmax = new Map(); // 상품번호 → 지금까지 본 최고가 (정가로 봄)
let latest = '';
for (const it of $('oy_ranking 읽기').all()) {
  const r = it.json, w = toDate(r.week_start), k = keyOf(r.brand), rank = num(r.rank);
  if (!w || !k || rank == null || w > P.last_week_start) continue; // 미래 주는 쓰지 않음 (과거 날짜로 다시 돌릴 때)
  if (!oy.has(k)) oy.set(k, { name: String(r.brand).trim(), weeks: new Map(), prod: new Map() });
  const b = oy.get(k), pid = String(r.product_id || '').trim(), price = num(r.price);
  if (!b.weeks.has(w) || rank < b.weeks.get(w)) { b.weeks.set(w, rank); b.prod.set(w, { pid, price }); }
  if (pid && price != null) pmax.set(pid, Math.max(pmax.get(pid) ?? 0, price));
  if (w > latest) latest = w;
}
const onSale = x => !!(x && x.pid && x.price != null && pmax.get(x.pid) > 0 && x.price < 0.9 * pmax.get(x.pid));
const big = new Map();
const note = !latest ? 'oy_ranking 탭이 비어 있어 올영 기준은 건너뜀' : (latest < P.last_week_start ? `올영 랭킹이 ${latest} 주까지만 있음` : '');
if (latest) {
  const win = Array.from({ length: OY_WIN }, (_, i) => addDays(latest, -7 * i));
  const newLimit = addDays(latest, -7 * OY_NEW); // 이 주 이후에 처음 들어왔으면 '막 뜨는 중'
  for (const [k, b] of oy) {
    const inWin = win.filter(w => b.weeks.has(w));
    const first = [...b.weeks.keys()].sort()[0];
    if (inWin.length >= OY_MIN && first <= newLimit) {
      const best = Math.min(...inWin.map(w => b.weeks.get(w)));
      big.set(k, { brand: b.name, reason: `올영 페이셜팩 Top100 최근 ${OY_WIN}주 중 ${inWin.length}주 (최고 ${best}위)`,
                   oy_weeks_8: inWin.length, oy_best: best, oy_first: first, over_cap: 0 });
    }
  }
}
// ② YouTube 언급 매우 많음
for (const it of $('weekly 읽기').all()) {
  const r = it.json;
  if (r.source !== 'youtube' || r.metric !== 'over_cap' || toDate(r.week_start) !== P.last_week_start) continue;
  const k = keyOf(r.brand), n = num(r.value, 0);
  const why = `YouTube 언급 매우 많음 (16주 500개를 넘는 속도, 최근 검색 ${n}개)`;
  if (big.has(k)) { big.get(k).over_cap = n; big.get(k).reason += ` · ${why}`; }
  else big.set(k, { brand: String(r.brand).trim(), reason: why, oy_weeks_8: 0, oy_best: null, oy_first: '', over_cap: n });
}
// 올영 신규 진입 (최근 8주 안 첫 진입)
const oy_new = [];
if (latest) {
  const since = addDays(latest, -7 * (OY_NEW - 1)); // 기준 주 포함 8주
  for (const [k, b] of oy) {
    if (big.has(k)) continue;
    const ws = [...b.weeks.keys()].sort(), first = ws[0];
    if (first < since) continue;
    const ranks = ws.map(w => b.weeks.get(w)), first_rank = b.weeks.get(first);
    const sale_entry = onSale(b.prod.get(first));
    const full_price_stay = sale_entry ? ws.slice(1).some(w => { const x = b.prod.get(w); return x && x.price != null && !onSale(x); }) : null;
    oy_new.push({ brand: b.name, first_week: first, first_rank, best_rank: Math.min(...ranks),
                  latest_rank: b.weeks.get(latest) ?? null, weeks_in: ws.length, top30: first_rank <= 30, sale_entry, full_price_stay });
  }
  oy_new.sort((a, b) => b.first_week.localeCompare(a.first_week) || a.first_rank - b.first_rank);
}
return [{ json: { big: [...big.values()], oy_new, oy_ref_week: latest, oy_note: note } }];
