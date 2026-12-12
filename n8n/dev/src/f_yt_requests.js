// WF-H YouTube 매일 수집 1/3 — 요청: 카테고리 검색어마다 기간을 정해 최신순으로 (YouTube는 네이버와 달리 publishedAfter·Before로 기간 지정 가능)
// 입력($input): youtube_posts 탭 (비어 있으면 빈 item 하나)
// - 평소: 그제 0시 ~ 오늘 0시(한국 시간) 이틀치. 올린 뒤 검색에 늦게 잡히는 영상을 한 번 더 확인하려고 하루를 겹침 (같은 영상은 한 번만 저장)
// - 처음 받는 날(탭이 비어 있음): 최근 4주를 1주씩 (검색 1번은 최대 10쪽 = 500개라 마스크팩 4주(약 1,400개)를 한 번에 못 받음)
// 하루 검색 한도 100번(search.list, 쪽마다 1번). 평소 하루 약 12번 (12/12 실측: 기간이 좁을수록 영상이 더 나옴)
const ctx = $('설정 정리').first().json;
const today = ctx.run_date;
const kst0 = d => `${addDays(d, -1)}T15:00:00Z`;   // 한국 시간 d일 0시
const first = !$input.all().some(i => String(i.json.url ?? '').trim());
const out = [];
for (const q of ctx.settings.category_queries) {
  if (first) {
    for (let k = 4; k >= 1; k--) out.push({ json: { q, publishedAfter: kst0(addDays(today, -7 * k)), publishedBefore: kst0(addDays(today, -7 * (k - 1))), first_run: true } });
  } else {
    out.push({ json: { q, publishedAfter: kst0(addDays(today, -2)), publishedBefore: kst0(today), first_run: false } });
  }
}
return out;
