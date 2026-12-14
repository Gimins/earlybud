// N주 먼저: 브랜드별로 포착 시점과 결과 시점의 차이를 계산한다.
// 포착 = 최근 4주 언급 >= min_mentions_4w 이면서 동반 성장률 >= backtest_growth(또는 score_method 'g'면 G >= backtest_g), S > 1, 반짝 의심 아님인 첫 주 (s4_score의 capture)
// 같이 내는 것: 첫 평가 주에 이미 포착됐는지(censored: 실제로는 더 일찍 잡혔을 수 있음), 2주 연속 기준 포착(민감도)
const targets = $('백테스트 대상').all().map(i => i.json);
const rows = $input.all().map(i => i.json).filter(r => r.brand);
const wk = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / (7 * 864e5));
return targets.map(t => {
  const mine = rows.filter(r => keyOf(r.brand) === keyOf(t.brand)).sort((a, b) => a.capture_week < b.capture_week ? -1 : 1);
  const firstIdx = mine.findIndex(r => r.capture);
  const capture_week = firstIdx >= 0 ? mine[firstIdx].capture_week : '';
  const censored = firstIdx === 0;
  const i2 = mine.findIndex((r, i) => r.capture && mine[i + 1] && mine[i + 1].capture);
  const capture_week_2w = i2 >= 0 ? mine[i2].capture_week : '';
  const weeks_ahead = capture_week && t.outcome_week ? wk(t.outcome_week, capture_week) : null;
  const weeks_ahead_2w = capture_week_2w && t.outcome_week ? wk(t.outcome_week, capture_week_2w) : null;
  let verdict;
  const what = /대형/.test(t.kind || '') ? '대형 브랜드' : '반짝 브랜드';
  if (!t.outcome_week) verdict = capture_week ? `${what}를 잡음 (거짓 경보)` : `${what}를 걸러냄`;
  else if (!capture_week) verdict = '포착 못 함';
  else if (weeks_ahead > 0) verdict = censored ? `${weeks_ahead}주 이상 먼저 포착 (첫 평가 주에 이미 포착)` : `${weeks_ahead}주 먼저 포착`;
  else verdict = `${-weeks_ahead}주 늦게 포착`;
  return { json: {
    brand: t.brand, kind: t.kind, outcome_week: t.outcome_week,
    capture_week, weeks_ahead, censored, capture_week_2w, weeks_ahead_2w, verdict,
    weeks_scored: mine.length,
    flash_weeks: mine.filter(r => r.flash_suspect).length,
    series: mine.map(r => ({ week: r.capture_week, G: r.G, S: r.S, S_raw: r.S_raw, search_new: r.search_new, growth: r.growth, mentions_4w: r.mentions_4w, search_spike: r.search_spike, search_vs_peak: r.search_vs_peak, flash_suspect: r.flash_suspect, capture: r.capture })),
  } };
});
