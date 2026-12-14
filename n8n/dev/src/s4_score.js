// ④ 점수 (SPEC 4장·7장). 은지 검토 반영 2026-12-02: 백테스트 포착에 최소 언급 조건 추가. 2026-12-03: 반짝 의심(급등·정점 지남) 추가.
// 2026-12-05: 순위·포착을 '동반 성장률'(growth = √(G × S))로. G·S는 둘 다 브랜드 자기 직전 12주 대비 배수라
//   규모와 상관없이 비교되는데, 언급(G)만 보면 세일·광고로 영상만 몰린 큰 브랜드(메디힐 G 2.2, S 1.03)가 걸린다.
//   언급과 검색이 같이 늘어야 점수가 높다. settings score_method = 'g'면 예전처럼 G만 본다(전후 비교용).
// 입력 { sheet_id, mode: 'live' | 'backtest', run_date, eval_dates?: [...], brands?: [...], settings }
//   live: eval_dates = [run_date], 이번 주 수집된 브랜드만, 제외 목록 적용, Top N
//   backtest: eval_dates = 여러 run_date, 절대 기준 capture = 최근 4주 언급 >= min_mentions_4w && growth >= backtest_growth && S > 1 (score_method 'g'면 G >= backtest_g)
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
  // 라이브는 YouTube 언급을 지금 세는 방식(count_method v3 = collect/src/_collect.js yt_count_method)으로 센 숫자만 쓴다.
  // v3 (12/14 승재): 최근 3주만 다시 셀 때도 16주 기간 검색. v2는 3주 기간 검색이 섞여 G가 부풀어서 다시 쓰지 않음
  // 옛 방식 숫자가 섞이면 G가 틀리고, 재수집에 실패한 브랜드가 옛 숫자로 순위에 든다 (12/12 서버 시험: 프리메라 Top5 4위).
  // 이번 주에 못 센 브랜드는 지난주 행이 없어 아래 '이번 주에 수집된 브랜드만'에서 빠진다. 검색 지수는 방식이 같아 그대로. 백테스트는 따로 모은 데이터라 그대로
  if (mode === 'live' && String(r.source).trim() === 'youtube' && String(r.count_method || '').trim() !== 'v3') continue;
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
const byG = String(S.score_method || 'growth').trim().toLowerCase() === 'g';
const captureMin = byG ? S.backtest_g : S.backtest_growth;
const out = [];
for (const rd of evalDates) {
  const P = periodFor(rd);
  const rows = [];
  for (const [k, m] of idx) {
    // 12/14 승재: 라이브 YouTube는 두 숫자. ① mentions = 브랜드명 검색만(늘 끝까지 받음), ② mentions_full = 브랜드명 + 대표 제품.
    //   16주가 다 ②로 있으면 ②(백테스트와 같은 구성), 하나라도 없으면 ①. 한 브랜드의 16주를 같은 방식으로 센 숫자끼리만 나누려고
    //   (대표 제품 검색은 남는 예산으로만 해서, 섞으면 최근 주만 더 넓게 세져 G가 부풂: 12/14 시험 브이티 1.92 → 3.08)
    const yt1 = m.get('youtube|mentions');
    if (!yt1) continue;
    const ytF = m.get('youtube|mentions_full');
    const useFull = mode === 'live' && !!ytF && P.weeks.every(w => ytF.has(w));
    const yt = useFull ? ytF : yt1;
    const hasAny = P.weeks.some(w => yt.has(w));
    if (!hasAny) continue;
    if (mode === 'live' && !yt1.has(P.last_week_start)) continue; // 이번 주에 수집된 브랜드만
    const y = P.weeks.map(w => yt.get(w) || 0);
    const dlm = m.get('naver_datalab|search_index');
    const hasDl = dlm && P.weeks.some(w => dlm.has(w));
    const dl = hasDl ? P.weeks.map(w => dlm.get(w) || 0) : null;
    const y4 = avg(y.slice(12)), y12 = avg(y.slice(0, 12));
    const G = y4 / (y12 === 0 ? 1 : y12);
    // 2026-12-14 승재: 검색이 거의 없던 브랜드는 앞 12주 평균이 0에 가까워 S가 몇십 배로 부풀었다(랩고니 25, 베러해빗 9.6).
    //   앞 12주 중 new_search_zero_weeks(8)주 이상이 0이고 최근 4주가 더 높으면 '검색 막 생김' → S = s_cap(5).
    //   그 밖의 브랜드도 S는 s_cap을 넘지 않음 (백테스트 329주 중 99%가 3.67 이하, 진짜 뜬 브랜드 최대 3.3). S_raw에 원래 값
    let Sv = null, S_raw = null, d4 = null, d12 = null, search_new = false;
    if (dl) {
      d4 = avg(dl.slice(12)); d12 = avg(dl.slice(0, 12)); S_raw = d4 / (d12 === 0 ? 1 : d12);
      search_new = dl.slice(0, 12).filter(x => x === 0).length >= S.new_search_zero_weeks && S_raw > 1;
      Sv = search_new ? S.s_cap : Math.min(S_raw, S.s_cap);
    }
    // 동반 성장률: 언급 배수와 검색 배수의 기하평균. 둘 중 하나만 늘면 반만 오른다 (G 4·S 1 → 2, G 2·S 2 → 2)
    const growth = Sv != null ? Math.sqrt(G * Sv) : null;
    const score = byG ? G : growth; // 순위·포착에 쓰는 값
    // 반짝 의심 (SPEC 7장, 2026-12-03): 광고·연예인 캠페인처럼 검색이 한꺼번에 폭등했다가 꺾이는 모양을 잡는다.
    //  ① 급등: 최근 8주 안의 어느 4주 평균 검색이 앞 8주 평균(최소 1)의 flash_spike_s배 이상
    //  ② 정점 지남: 16주 최고치가 최근 8주(9~16주차) 안에 있고, 지난주 검색이 그 flash_peak_ratio 미만 (최근에 튀었다 꺾이는 중)
    //     2026-12-14 승재: 예전엔 정점이 넉 달 전이어도 걸려서 로벡틴·피노·듀이셀, 백테스트 메디힐 20주·아임프롬 20주에 잘못 붙음.
    //     백테스트 포착 결과는 그대로(메노킨 19주·리터니티 8주 먼저, 샤르드·메디힐 걸러냄). 아예 빼면 아임프롬 반짝(G 54)을 포착해 버림
    //  '검색 막 생김'이면 둘 다 검사하지 않음: 검색이 너무 적어 한 주 잡혔다 0이 되는 건 잡음 (랩고니 0,…,0,100,0)
    let search_spike = null, search_vs_peak = null, search_peak_week = null;
    if (dl) {
      const base8 = Math.max(avg(dl.slice(0, 8)), 1);
      search_spike = Math.max(...[11, 12, 13, 14, 15].map(j => avg(dl.slice(j - 3, j + 1)))) / base8;
      const peak = Math.max(...dl);
      search_vs_peak = peak > 0 ? dl[15] / peak : null;
      search_peak_week = peak > 0 ? dl.lastIndexOf(peak) + 1 : null; // 1 = 16주 전, 16 = 지난주
    }
    const flash_spike = !search_new && search_spike != null && search_spike >= S.flash_spike_s;
    const flash_past_peak = !search_new && search_vs_peak != null && search_peak_week >= 9 && search_vs_peak < S.flash_peak_ratio;
    const flash_suspect = flash_spike || flash_past_peak;
    const mentions_4w = y.slice(12).reduce((s, x) => s + x, 0);
    const big_reason = mode === 'live' ? (bigReason.get(k) || '') : '';
    const excluded = mode === 'live' && (excl.has(k) || !!big_reason || mdExcluded.some(e => e.k === k && (!e.d || e.d < rd)));
    rows.push({
      key: `${rd}|${display.get(k)}`,
      run_date: rd, mode, brand: display.get(k),
      yt_basis: mode === 'live' ? (useFull ? 'name+product' : 'name') : 'all_terms', // G를 어떤 숫자로 셌나 (12/14)
      G: round2(G), S: round2(Sv), S_raw: round2(S_raw), search_new, growth: round2(growth), score_method: byG ? 'g' : 'growth', mentions_4w,
      yt_4w_avg: round2(y4), yt_12w_avg: round2(y12), dl_4w_avg: round2(d4), dl_12w_avg: round2(d12),
      pass_min: mentions_4w >= S.min_mentions_4w,
      pass_g: G > 1,
      pass_s: Sv != null && Sv > 1,
      excluded, big_reason,
      search_spike: round2(search_spike), search_vs_peak: round2(search_vs_peak), search_peak_week,
      flash_spike, flash_past_peak, flash_suspect, // 라이브: 탈락시키지 않고 카드·Slack에 '반짝 의심' 경고로 표시
      // 백테스트 포착: 라이브 1단계(최소 언급)와 같은 문턱을 넘은 뒤에만 G·S를 본다 (노이즈로 'N주 먼저'가 부풀지 않게)
      // + 반짝 의심이면 "주목"으로 알리지 않은 것으로 본다 (경고가 붙은 알림은 포착으로 세지 않음)
      capture: mentions_4w >= S.min_mentions_4w && score != null && score >= captureMin && Sv != null && Sv > 1 && !flash_suspect,
      _score: score,
      capture_week: P.last_week_start,
      rank: 0, is_top: false,
    });
  }
  if (mode === 'live') {
    const elig = rows.filter(r => r.pass_min && r.pass_g && r.pass_s && !r.excluded)
      .sort((a, b) => b._score - a._score || b.G - a.G || b.S - a.S);
    elig.forEach((r, i) => { r.rank = i + 1; r.is_top = i < S.top_n; });
  }
  out.push(...rows);
}
return out.map(({ _score, ...r }) => ({ json: r }));
