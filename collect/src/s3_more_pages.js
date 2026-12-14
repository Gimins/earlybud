// ③ 브랜드별 재수집 2/9 — 다음 페이지 계획 1차 (Y5 한도 관리, 12/9 승재 승인 · 12/14 두 번에 나눠 배정)
// 첫 페이지에 다음 페이지가 있는 검색마다, 결과 수 추정(_collect.js ytEstimate: 첫 페이지 날짜 분포)으로 몇 페이지 더 받을지 정한다.
// 브랜드명 검색 추정이 큰 브랜드 기준을 넘으면 더 받지 않는다(S2 12/12, 최근 3주만 세면 16주 합계 1,000 12/14)(③ 브랜드 행이 같은 규칙으로 큰 브랜드 표시).
// 라이브 (12/14 승재): ③ 준비가 받은 건 브랜드명 검색 첫 페이지뿐. 여기서는 브랜드명 검색 다음 페이지를 **추정만큼만**
//   적게 필요한 브랜드부터 배정한다. 여유 페이지·다른 표기·제품명 검색은 '③ 이어 받기 계획'이 실제로 쓰고 남은 예산으로.
//   예전엔 받기 전에 추정으로 한 번 다 나눠서, 많이 추정한 브랜드에 잡아 둔 페이지는 안 쓰고 남고(12/14 저녁 15번)
//   적게 추정한 브랜드는 모자라 실패했음(일소·라이즌·듀이셀·에스트라).
// 백테스트는 예산 제한이 없으니 추정과 상관없이 끝까지(최대 페이지) 받는다 (12/9 은지: 에이프릴스킨)
// 돌려주는 것: 받을 검색마다 { fetch: true, req_index, pageToken, pages, ... }. 없으면 { fetch: false } 하나 (노드 사슬 유지)
const inp = $('받기').first().json;
const live = inp.mode !== 'backtest';
const reqs = $('③ 준비').all().map(i => i.json);
const first = new Map();
$('③ YouTube 1쪽').all().forEach((it, k) => first.set(pairedIndex(it) ?? k, it.json));
const MAXP = COLLECT.yt_max_pages - 1; // 첫 페이지 뒤 최대 페이지

let left = live ? Math.floor(ytLiveBudget(inp) / 100) - reqs.length : Infinity;
const need = [];
reqs.forEach((r, ri) => {
  const p = first.get(ri);
  if (!p || isErr(p) || ytDone(r, p)) return; // 다음 페이지가 없거나 최근 3주만 세는 검색이 이미 3주 전을 지남
  if (live && ytBigEarly(r, p)) return;      // Y4: 바로 큰 브랜드
  const est = ytEstimate(r, p);
  need.push({ ri, est, base: live ? Math.min(MAXP, Math.max(1, Math.ceil(est / 50) - 1)) : MAXP, rank: r.term_rank });
});
need.sort((a, b) => a.rank - b.rank || a.base - b.base || a.ri - b.ri);
const out = [];
for (const n of need) {
  if (n.base > left) continue; // 지금 못 받으면 '③ 이어 받기 계획'이 남은 예산으로 다시 봄
  left -= n.base;
  out.push({ json: { ...reqs[n.ri], fetch: true, req_index: n.ri, pageToken: first.get(n.ri).nextPageToken, pages: n.base, est: n.est } });
}
return out.length ? out : [{ json: { fetch: false } }];
