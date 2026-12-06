// 올영 랭킹 1/2 — 받을 주 고르기 (은지님 "올영 모니터링" 제안, 담당: 여은)
// 실행일(월요일) 기준 지난주부터 COLLECT.oy_weeks_back주. 랭킹은 주가 끝난 뒤 올라와서 지난주가 아직 없을 수 있어
// 그 전 주도 같이 받는다 (oy_ranking 탭은 key로 덮어써서 겹쳐도 괜찮음).
// 입력: 설정 정리 { run_date } 또는 받기 { weeks: [...월요일] } (과거 주를 한꺼번에 받을 때)
const ctx = $('설정 정리').first().json;
const thisMonday = mondayOf(toDate(ctx.run_date));
const weeks = (ctx.oy_weeks && ctx.oy_weeks.length)
  ? ctx.oy_weeks.map(toDate).filter(Boolean)
  : Array.from({ length: COLLECT.oy_weeks_back }, (_, i) => addDays(thisMonday, -7 * (i + 1)));
return weeks.map(week_start => ({ json: { week_start, url: oyUrl(week_start) } }));
