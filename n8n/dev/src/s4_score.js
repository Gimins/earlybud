// ④ 점수 (SPEC 4장·7장). 은지 검토 반영 2026-12-02: 백테스트 포착에 최소 언급 조건 추가. 2026-12-03: 반짝 의심(급등·정점 지남) 추가.
// 입력 { sheet_id, mode: 'live' | 'backtest', run_date, eval_dates?: [...], brands?: [...], settings }
//   live: eval_dates = [run_date], 이번 주 수집된 브랜드만, 제외 목록 적용, Top N
//   backtest: eval_dates = 여러 run_date, 절대 기준 capture = 최근 4주 언급 >= min_mentions_4w && G >= backtest_g && S > 1
// 출력: (run_date × 브랜드) 행
const inp = $('받기').first().json;
const S = inp.settings;
const mode = inp.mode || 'live';
const evalDates = (inp.eval_dates && inp.eval_dates.length) ? inp.eval_dates : [inp.run_date];
const only = (inp.brands && inp.brands.length) ? new Set(inp.brands.map(b => keyOf(typeof b === 'string' ? b : b.brand))) : null;

// weekly 색인: brandKey → 'source|metric' → week_start → 합
const idx = new Map();
const display = new Map();
for (const it of $('weekly 읽기').all()) {
  const r = it.json;
  if (!r.brand || !r.week_start) continue;
  const k = keyOf(r.brand);
  if (only && !only.has(k)) continue;
  const val = num(r.value);
  if (val == null) continue;
  if (!display.has(k)) display.set(k, String(r.brand).trim());
  const sm = `${String(r.source).trim()}|${String(r.metric).trim()}`;
  if (!idx.has(k)) idx.set(k, new Map());
  const m = idx.get(k);
  if (!m.has(sm)) m.set(sm, new Map());
  const w = toDate(r.week_start);
  m.get(sm).set(w, (m.get(sm).get(w) || 0) + val);
}

// 제외: settings 제외 목록 + MD가 "제외"를 누른 브랜드(그 run_date 이전 기록)
const excl = new Set(S.exclude_brands.map(keyOf));
// 이미 큰 브랜드 (결정 7·Y4, 12/9 승재 승인, WF-B '이미 큰 브랜드'가 넘김): 라이브에서 Top N에서 빼고 이유를 scores에 남김
const bigReason = new Map((inp.big_brands || []).map(b => [keyOf(b.brand), String(b.reason || '이미 큰 브랜드')]));
const mdExcluded = [];
for (const it of $('approvals 읽기').all()) {
  const r = it.json;
  if (r.brand && String(r.decision).trim() === '제외') mdExcluded.push({ k: keyOf(r.brand), d: toDate(r.run_date) });
}

const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
const out = [];
for (const rd of evalDates) {
  const P = periodFor(rd);
  const rows = [];
  for (const [k, m] of idx) {
    const yt = m.get('youtube|mentions');
    if (!yt) continue;
    const hasAny = P.weeks.some(w => yt.has(w));
    if (!hasAny) continue;
    if (mode === 'live' && !yt.has(P.last_week_start)) continue; // 이번 주에 수집된 브랜드만
    const y = P.weeks.map(w => yt.get(w) || 0);
    const dlm = m.get('naver_datalab|search_index');
    const hasDl = dlm && P.weeks.some(w => dlm.has(w));
    const dl = hasDl ? P.weeks.map(w => dlm.get(w) || 0) : null;
    const y4 = avg(y.slice(12)), y12 = avg(y.slice(0, 12));
    const G = y4 / (y12 === 0 ? 1 : y12);
    let Sv = null, d4 = null, d12 = null;
    if (dl) { d4 = avg(dl.slice(12)); d12 = avg(dl.slice(0, 12)); Sv = d4 / (d12 === 0 ? 1 : d12); }
    // 반짝 의심 (SPEC 7장, 2026-12-03): 광고·연예인 캠페인처럼 검색이 한꺼번에 폭등했다가 꺾이는 모양을 잡는다.
    //  ① 급등: 최근 8주 안의 어느 4주 평균 검색이 앞 8주 평균(최소 1)의 flash_spike_s배 이상
    //  ② 정점 지남: 지난주 검색이 16주 최고치의 flash_peak_ratio 미만 (이미 꺾이는 중)
    let search_spike = null, search_vs_peak = null;
    if (dl) {
      const base8 = Math.max(avg(dl.slice(0, 8)), 1);
      search_spike = Math.max(...[11, 12, 13, 14, 15].map(j => avg(dl.slice(j - 3, j + 1)))) / base8;
      const peak = Math.max(...dl);
      search_vs_peak = peak > 0 ? dl[15] / peak : null;
    }
    const flash_spike = search_spike != null && search_spike >= S.flash_spike_s;
    const flash_past_peak = search_vs_peak != null && search_vs_peak < S.flash_peak_ratio;
    const flash_suspect = flash_spike || flash_past_peak;
    const mentions_4w = y.slice(12).reduce((s, x) => s + x, 0);
    const big_reason = mode === 'live' ? (bigReason.get(k) || '') : '';
    const excluded = mode === 'live' && (excl.has(k) || !!big_reason || mdExcluded.some(e => e.k === k && (!e.d || e.d < rd)));
    rows.push({
      key: `${rd}|${display.get(k)}`,
      run_date: rd, mode, brand: display.get(k),
      G: round2(G), S: round2(Sv), mentions_4w,
      yt_4w_avg: round2(y4), yt_12w_avg: round2(y12), dl_4w_avg: round2(d4), dl_12w_avg: round2(d12),
      pass_min: mentions_4w >= S.min_mentions_4w,
      pass_g: G > 1,
      pass_s: Sv != null && Sv > 1,
      excluded, big_reason,
      search_spike: round2(search_spike), search_vs_peak: round2(search_vs_peak),
      flash_spike, flash_past_peak, flash_suspect, // 라이브: 탈락시키지 않고 카드·Slack에 '반짝 의심' 경고로 표시
      // 백테스트 포착: 라이브 1단계(최소 언급)와 같은 문턱을 넘은 뒤에만 G·S를 본다 (노이즈로 'N주 먼저'가 부풀지 않게)
      // + 반짝 의심이면 "주목"으로 알리지 않은 것으로 본다 (경고가 붙은 알림은 포착으로 세지 않음)
      capture: mentions_4w >= S.min_mentions_4w && G >= S.backtest_g && Sv != null && Sv > 1 && !flash_suspect,
      capture_week: P.last_week_start,
      rank: 0, is_top: false,
    });
  }
  if (mode === 'live') {
    const elig = rows.filter(r => r.pass_min && r.pass_g && r.pass_s && !r.excluded)
      .sort((a, b) => b.G - a.G || b.S - a.S);
    elig.forEach((r, i) => { r.rank = i + 1; r.is_top = i < S.top_n; });
  }
  out.push(...rows);
}
return out.map(r => ({ json: r }));
