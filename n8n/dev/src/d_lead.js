// N주 먼저: 브랜드별로 포착 시점(G >= backtest_g 이면서 S > 1인 첫 주)과 결과 시점의 차이를 계산한다.
const targets = $('백테스트 대상').all().map(i => i.json);
const rows = $input.all().map(i => i.json).filter(r => r.brand);
return targets.map(t => {
  const mine = rows.filter(r => keyOf(r.brand) === keyOf(t.brand)).sort((a, b) => a.capture_week < b.capture_week ? -1 : 1);
  const first = mine.find(r => r.capture);
  const capture_week = first ? first.capture_week : '';
  let weeks_ahead = null;
  if (capture_week && t.outcome_week) weeks_ahead = Math.round((Date.parse(t.outcome_week) - Date.parse(capture_week)) / (7 * 864e5));
  let verdict;
  if (!t.outcome_week) verdict = capture_week ? '반짝 브랜드를 잡음 (거짓 경보)' : '반짝 브랜드를 걸러냄';
  else if (!capture_week) verdict = '포착 못 함';
  else verdict = weeks_ahead > 0 ? `${weeks_ahead}주 먼저 포착` : `${-weeks_ahead}주 늦게 포착`;
  return { json: {
    brand: t.brand, kind: t.kind, outcome_week: t.outcome_week,
    capture_week, weeks_ahead, verdict,
    weeks_scored: mine.length,
    series: mine.map(r => ({ week: r.capture_week, G: r.G, S: r.S, capture: r.capture })),
  } };
});
