// ③ 브랜드별 재수집 2/8 — 다음 페이지 계획 (Y5 한도 관리, 12/9 승재 승인 · 12/14 순서 바꿈)
// 첫 페이지에 다음 페이지가 있는 검색마다, 결과 수 추정(_collect.js ytEstimate: 첫 페이지 날짜 분포)으로 몇 페이지 더 받을지 정한다.
// 브랜드명 검색 추정이 큰 브랜드 기준을 넘으면(최근 3주 검색은 2배) 더 받지 않는다(S2 12/12, 3주 2배 12/14)(③ 브랜드 행이 같은 규칙으로 큰 브랜드 표시).
// 다 못 받을 검색은 아예 받지 않는다: 최신순이라 덜 받으면 옛날 주가 적게 세져 성장률이 부풀기 때문.
// 라이브 예산 순서 (12/14 승재): ③ 준비가 받은 건 브랜드명 검색 첫 페이지뿐. 남은 예산을
//   ① 브랜드명 검색 다음 페이지(추정만큼, 적게 필요한 브랜드부터 → 많은 브랜드를 빠짐없이) ② 그 여유 1페이지
//   ③ 다른 표기·제품명 검색 첫 페이지(모든 브랜드의 둘째 검색어 → 셋째 → …, 큰 브랜드·큰 브랜드 의심은 뺌)
//   ④ 그래도 남으면 브랜드명 검색 → 제품명 검색 순으로 최대 페이지까지 한 장씩 얹는다(결과가 끝나면 n8n이 멈춰 할당량은 안 씀)
//   순서로 나눈다. ③은 이 단계에서 처음 받는 검색이라 pageToken 없이 { first: true, pages = 받을 페이지 수 }.
// 돌려주는 것: 받을 검색마다 { fetch: true, req_index, pageToken, pages, ... }. 없으면 { fetch: false } 하나 (노드 사슬 유지)
//   req_index: 다음 페이지는 ③ 준비의 순번, 새 첫 페이지(first)는 ③ 준비 개수 뒤로 이어지는 순번 (③ 브랜드 행이 같은 번호로 맞춤)
const inp = $('받기').first().json;
const live = inp.mode !== 'backtest';
const reqs = $('③ 준비').all().map(i => i.json);
const first = new Map();
$('③ YouTube 1쪽').all().forEach((it, k) => first.set(pairedIndex(it) ?? k, it.json));
const MAXP = COLLECT.yt_max_pages - 1; // 첫 페이지 뒤 최대 페이지

let left = live ? Math.floor(ytLiveBudget(inp) / 100) - reqs.length : Infinity;
const need = [];
const bigBrands = new Set();
reqs.forEach((r, ri) => {
  const p = first.get(ri);
  if (!p || isErr(p) || ytDone(r, p)) return; // 다음 페이지가 없거나 최근 3주만 세는 검색이 이미 3주 전을 지남
  const est = ytEstimate(r, p);
  if (live && ytBigEarly(r, p)) { bigBrands.add(r.brand_no); return; } // Y4: 바로 큰 브랜드
  // 백테스트는 예산 제한이 없으니 추정과 상관없이 끝까지(최대 페이지) 받는다. 추정이 실제보다 작으면
  // 다음 페이지가 남아 '예산 부족'으로 버려지기 때문 (12/9 은지: 에이프릴스킨 백테스트가 이렇게 실패)
  // 라이브: base = 추정으로 첫 페이지 뒤 필요한 페이지. 추정이 작게 나오면 받기로 한 페이지를 다 받고도
  //   다음 페이지가 남아 그 검색을 통째로 버리게 되니 여유 1페이지를 더 얹음 (12/9 은지: 넘버즈인)
  const base = Math.min(MAXP, Math.max(1, Math.ceil(est / 50) - 1));
  need.push({ ri, base, spare: live ? Math.min(MAXP, base + 1) : MAXP, rank: r.term_rank, est,
              bigSuspect: r.term_rank === 0 && est > ytBigLimit(r) });
});
need.sort((a, b) => a.rank - b.rank || a.base - b.base || a.ri - b.ri);

const got = [];   // 다음 페이지 { n, pages }
const fresh = []; // ③ 새 첫 페이지 { req, pages }
if (!live) {
  for (const n of need) got.push({ n, pages: n.spare });
} else {
  // ① 추정만큼: 브랜드명 검색부터, 적게 필요한 것부터 (못 받는 건 받지 않음 → ③ 브랜드 행에서 버림)
  for (const n of need) {
    if (n.base > left) continue;
    left -= n.base;
    got.push({ n, pages: n.base });
  }
  // ② 여유 1페이지
  for (const g of got) if (left > 0 && g.pages < g.n.spare) { g.pages++; left--; }
  // ③ 다른 표기·제품명 첫 페이지: 브랜드명 검색과 같은 기간으로. 큰 브랜드(확정·의심)와 브랜드명 검색을 못 받는 브랜드는 뺌
  //   (Y4: 큰 브랜드에 예산을 쏟지 않게. 브랜드명 검색이 빠진 브랜드는 어차피 YouTube 실패)
  const suspect = new Set(need.filter(n => n.bigSuspect).map(n => reqs[n.ri].brand_no));
  const willFail = new Set(need.filter(n => n.rank === 0 && !got.some(g => g.n === n)).map(n => reqs[n.ri].brand_no));
  const byBrand = new Map();
  reqs.forEach(r => { if (r.term_rank === 0) { if (!byBrand.has(r.brand_no)) byBrand.set(r.brand_no, []); byBrand.get(r.brand_no).push(r); } });
  const terms = inp.brands.map(brandTerms);
  const maxRank = Math.max(0, ...terms.map(t => t.length - 1));
  for (let rank = 1; rank <= maxRank && left > 0; rank++) {
    inp.brands.forEach((b, bi) => {
      const t = terms[bi][rank];
      if (t == null || !byBrand.has(bi) || bigBrands.has(bi) || suspect.has(bi) || willFail.has(bi)) return;
      for (const r0 of byBrand.get(bi)) {
        if (left < 1) return;
        left--;
        fresh.push({ req: { ...r0, term_rank: rank, q: t, window: `${r0.window.split(' ')[0]} "${t}"` }, pages: 1 });
      }
    });
  }
  // ④ 남는 예산: 브랜드명 검색 다음 페이지 → 새 첫 페이지 검색 순으로 최대 페이지까지 한 장씩
  // 새 첫 페이지 검색도 n8n '③ YouTube 다음 쪽'의 최대 요청 9번까지 (pageToken이 비면 YouTube가 첫 페이지를 줌, 12/14 실제 확인)
  for (const [list, cap] of [[got, () => MAXP], [fresh, () => MAXP]]) {
    let more = true;
    while (left > 0 && more) {
      more = false;
      for (const g of list) if (left > 0 && g.pages < cap(g)) { g.pages++; left--; more = true; }
    }
  }
}
const out = [
  ...got.map(({ n, pages }) => ({ json: { ...reqs[n.ri], fetch: true, req_index: n.ri,
    pageToken: first.get(n.ri).nextPageToken, pages, est: n.est } })),
  ...fresh.map(({ req, pages }, k) => ({ json: { ...req, fetch: true, first: true, req_index: reqs.length + k, pageToken: '', pages } })),
];
return out.length ? out : [{ json: { fetch: false } }];
