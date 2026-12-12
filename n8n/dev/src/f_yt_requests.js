// WF-H YouTube 매일 수집 1/3 — 요청: 카테고리 검색어마다 기간을 정해 최신순으로 (YouTube는 네이버와 달리 publishedAfter·Before로 기간 지정 가능)
// 읽는 탭: youtube_posts(처음 받는 날인지), collect_log(빠진 날·오늘 성공했나 — f_log_check.js)
// - 평소: 그제 0시 ~ 오늘 0시(한국 시간) 이틀치. 올린 뒤 검색에 늦게 잡히는 영상을 한 번 더 확인하려고 하루를 겹침 (같은 영상은 한 번만 저장)
// - 처음 받는 날(탭이 비어 있음): 최근 4주를 1주씩 (검색 1번은 최대 10쪽 = 500개라 마스크팩 4주(약 1,400개)를 한 번에 못 받음)
// - 빠진 날 메우기: 수집 기록(collect_log)에서 키워드마다 마지막 성공의 끝 날짜를 보고 그 하루 전부터 받는다 (이틀씩 나눠)
// 하루 검색 한도 100번(search.list, 쪽마다 1번). 평소 하루 약 12번 (12/12 실측: 기간이 좁을수록 영상이 더 나옴)
const ctx = $('설정 정리').first().json;
const today = ctx.run_date;
const kst0 = d => `${addDays(d, -1)}T15:00:00Z`;   // 한국 시간 d일 0시
const first = !$('youtube_posts 읽기').all().some(i => String(i.json.url ?? '').trim());
const out = [];
for (const q of queriesToRun(ctx.settings.category_queries)) {   // 월요일 WF-A 호출이면 오늘 성공한 키워드는 건너뜀
  if (first) {
    for (let k = 4; k >= 1; k--) out.push({ json: { q, publishedAfter: kst0(addDays(today, -7 * k)), publishedBefore: kst0(addDays(today, -7 * (k - 1))), first_run: true } });
    continue;
  }
  // 빠진 날 메우기: 마지막으로 성공한 수집이 받은 끝 날짜(window_to)의 하루 전부터 (하루 겹침). 평소엔 그제부터. 최대 4주 전까지
  const last = lastOkTo(q);
  let from = addDays(today, -2);
  if (last && addDays(last, -1) < from) from = addDays(last, -1);
  if (from < addDays(today, -28)) from = addDays(today, -28);
  for (let d = from; d < today; d = addDays(d, 2)) {   // 이틀씩 (기간이 좁을수록 영상이 더 나옴, 12/12 실측)
    const to = addDays(d, 2) < today ? addDays(d, 2) : today;
    out.push({ json: { q, publishedAfter: kst0(d), publishedBefore: kst0(to), first_run: false, fill: d < addDays(today, -2) } });
  }
}
return out;
