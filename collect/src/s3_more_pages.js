// ③ 브랜드별 재수집 2/8 — 다음 페이지 계획 (Y5 한도 관리, 12/9 승재 승인)
// 첫 페이지에 다음 페이지가 있는 검색마다, 결과 수 추정(_collect.js ytEstimate: 첫 페이지 날짜 분포)으로 몇 페이지 더 받을지 정한다.
// 브랜드명 검색 추정이 큰 브랜드 기준의 2배를 넘으면 더 받지 않는다(③ 브랜드 행이 같은 규칙으로 큰 브랜드 표시).
// 남은 예산 안에서 브랜드명 검색(term_rank 0)부터, 같은 순위면 적게 필요한 것부터 배정한다 (많은 브랜드를 빠짐없이).
// 다 못 받을 검색은 아예 받지 않는다: 최신순이라 덜 받으면 옛날 주가 적게 세져 성장률이 부풀기 때문.
// 돌려주는 것: 받을 검색마다 { fetch: true, req_index, pageToken, pages, ... }. 없으면 { fetch: false } 하나 (노드 사슬 유지)
const inp = $('받기').first().json;
const live = inp.mode !== 'backtest';
const reqs = $('③ 준비').all().map(i => i.json);
const first = new Map();
$('③ YouTube 1쪽').all().forEach((it, k) => first.set(pairedIndex(it) ?? k, it.json));

let left = live ? Math.floor(COLLECT.yt_live_budget_units / 100) - reqs.length : Infinity;
const need = [];
reqs.forEach((r, ri) => {
  const p = first.get(ri);
  if (!p || isErr(p) || !p.nextPageToken) return;
  const est = ytEstimate(r, p);
  if (live && ytBigEarly(r, p)) { need.push({ ri, rank: r.term_rank, est, skip: true }); return; } // Y4: 바로 큰 브랜드
  // 한 페이지 여유. 검색 1번 최대 yt_max_pages페이지
  // 백테스트는 예산 제한이 없으니 추정과 상관없이 끝까지(최대 페이지) 받는다. 추정이 실제보다 작으면
  // 다음 페이지가 남아 '예산 부족'으로 버려지기 때문 (12/9 은지: 에이프릴스킨 백테스트가 이렇게 실패)
  const pages = live ? Math.min(COLLECT.yt_max_pages - 1, Math.max(1, Math.ceil(est / 50))) : COLLECT.yt_max_pages - 1;
  need.push({ ri, pages, rank: r.term_rank, est });
});
// Y4: 브랜드명 검색이 '언급 매우 많음' 속도(16주 yt_big_per_16w개)를 넘을 것 같은 브랜드는 큰 브랜드 확인용으로
// 브랜드명 검색만 끝까지 받고, 다른 검색어의 다음 페이지는 받지 않는다 (큰 브랜드에 예산을 쏟지 않게)
const bigSuspect = new Set(need.filter(n => n.rank === 0 && n.est > ytBigLimit(reqs[n.ri])).map(n => reqs[n.ri].brand_no));
need.sort((a, b) => a.rank - b.rank || a.pages - b.pages || a.ri - b.ri);
const out = [];
for (const n of need) {
  if (n.skip) continue;
  if (live && n.rank > 0 && bigSuspect.has(reqs[n.ri].brand_no)) continue;
  if (n.pages > left) continue; // 예산 부족: 받지 않음 → ③ 브랜드 행에서 이 검색 결과를 버림
  left -= n.pages;
  out.push({ json: { ...reqs[n.ri], fetch: true, req_index: n.ri, pageToken: first.get(n.ri).nextPageToken, pages: n.pages, est: n.est } });
}
return out.length ? out : [{ json: { fetch: false } }];
