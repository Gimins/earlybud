// ③ 브랜드별 재수집 3/9 — 이어 받기 계획 (라이브, 12/14 승재)
// 1차 다음 페이지를 받은 뒤 **실제로 쓴 검색 수**를 세고, 남은 예산을 이 순서로 나눈다:
//   ① 아직 덜 받은 브랜드명 검색: 지금까지 받은 페이지 전부로 다시 추정(ytEstimateAll)해 남은 만큼, 적게 필요한 것부터
//   ② 그 여유 1페이지 ③ 대표 제품 검색('브랜드 제품명') 첫 페이지(큰 브랜드·실패할 브랜드·② 기록이 없는 최근 3주 브랜드는 뺌)
//   ④ 그래도 남으면 최대 페이지까지 한 장씩(결과가 끝나면 n8n이 멈춰 할당량은 안 씀)
// 덜 받은 숫자는 쓰지 않는 원칙은 그대로: 이어 받기 뒤에도 덜 받은 검색은 ③ 브랜드 행에서 버림
// 돌려주는 것: 이어 받을 검색 { fetch, req_index, pageToken, pages, cont: true } · 새 첫 페이지 { fetch, first: true, pageToken: '' }
const inp = $('받기').first().json;
if (inp.mode === 'backtest') return [{ json: { fetch: false } }]; // 백테스트는 1차에서 끝까지 받음
const reqs = $('③ 준비').all().map(i => i.json);
const { pages } = ytGather();
const used = $('③ YouTube 1쪽').all().length + safeAll('③ YouTube 다음 쪽').length; // 응답 1개 = 검색 1번
let left = Math.floor(ytLiveBudget(inp) / 100) - used;
const MAXP = COLLECT.yt_max_pages; // 검색 1번 최대 페이지 (500개)

const big = new Set(), suspect = new Set(), cont = [];
reqs.forEach((r, ri) => {
  const ps = pages.get(ri) || [];
  const p0 = ps[0], last = ps[ps.length - 1];
  if (!p0 || isErr(p0) || ps.some(isErr)) return;
  if (ytBigEarly(r, p0)) { big.add(r.brand_no); return; }
  if (ytDone(r, last)) return; // 다 받음
  const est = ytEstimateAll(r, ps);
  if (ytOverBig(r, est)) {
    // 받은 페이지 전부로 다시 추정해도 큰 브랜드 기준 초과: 16주 검색은 더 받지 않음(S2와 같은 생각, ③ 브랜드 행이 큰 브랜드로 표시).
    // 최근 3주만 세는 검색은 막 뜨는 브랜드 추정이 부풀 수 있어(여은 12/14) 끝까지 받아 확인, 제품명은 안 받음
    if (!r.count_from) { big.add(r.brand_no); return; }
    suspect.add(r.brand_no);
  }
  const got = ps.flatMap(p => p.items || []).length;
  const base = Math.max(1, Math.ceil((est - got) / 50));
  if (ps.length + base > MAXP) { big.add(r.brand_no); return; } // 10페이지(500개)를 넘음 = 큰 브랜드 (③ 브랜드 행이 판정)
  cont.push({ ri, base, pages: 0, room: MAXP - ps.length, token: last.nextPageToken, est });
});
cont.sort((a, b) => a.base - b.base || a.ri - b.ri);
// ① 남은 만큼 ② 여유 1페이지
for (const c of cont) if (c.base <= left) { c.pages = c.base; left -= c.base; }
const willFail = new Set(cont.filter(c => !c.pages).map(c => reqs[c.ri].brand_no));
for (const c of cont) if (c.pages && left > 0 && c.pages < c.room) { c.pages++; left--; }
// ③ 다른 표기·제품명 첫 페이지: 브랜드명 검색과 같은 기간
const byBrand = new Map();
reqs.forEach(r => { if (r.term_rank === 0) { if (!byBrand.has(r.brand_no)) byBrand.set(r.brand_no, []); byBrand.get(r.brand_no).push(r); } });
const failed0 = new Set(reqs.map((r, ri) => [r, ri]).filter(([r, ri]) => { const ps = pages.get(ri) || []; return !ps.length || ps.some(isErr); }).map(([r]) => r.brand_no));
const terms = inp.brands.map(b => ytTerms(b, true)); // 브랜드명 + 대표 제품 (12/14)
const maxRank = Math.max(0, ...terms.map(t => t.length - 1));
const fresh = [];
for (let rank = 1; rank <= maxRank && left > 0; rank++) {
  inp.brands.forEach((b, bi) => {
    const t = terms[bi][rank];
    if (t == null || !byBrand.has(bi) || big.has(bi) || suspect.has(bi) || willFail.has(bi) || failed0.has(bi)) return;
    for (const r0 of byBrand.get(bi)) {
      if (r0.incremental && !r0.full_hist) continue; // ② 앞 13주 기록이 없으면 이번 주 ②를 못 만듦 → 대표 제품 검색에 예산을 쓰지 않음
      if (left < 1) return;
      left--;
      fresh.push({ req: { ...r0, term_rank: rank, q: t, window: `${r0.window.split(' ')[0]} "${t}"` }, pages: 1 });
    }
  });
}
// ④ 남는 예산: 이어 받는 브랜드명 검색 → 새 첫 페이지 검색 순으로 한 장씩 (n8n 노드 최대 요청 9번)
const NODE_MAX = COLLECT.yt_max_pages - 1;
for (const [list, cap] of [[cont.filter(c => c.pages), c => Math.min(c.room, NODE_MAX)], [fresh, () => NODE_MAX]]) {
  let more = true;
  while (left > 0 && more) {
    more = false;
    for (const g of list) if (left > 0 && g.pages < cap(g)) { g.pages++; left--; more = true; }
  }
}
const out = [
  ...cont.filter(c => c.pages).map(c => ({ json: { ...reqs[c.ri], fetch: true, cont: true, req_index: c.ri, pageToken: c.token, pages: c.pages, est: c.est } })),
  ...fresh.map(({ req, pages: n }, k) => ({ json: { ...req, fetch: true, first: true, req_index: reqs.length + k, pageToken: '', pages: n } })),
];
return out.length ? out : [{ json: { fetch: false } }];
