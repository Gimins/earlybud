// ③ 브랜드별 재수집 6/8 — 브랜드마다 weekly [3]·links [4] 행 만들기 (SPEC 3장·9장)
// YouTube: 검색 결과 중 제목+설명란 전체에 검색어 변형이 있고, 한글이 있는 영상만(Y2) 업로드 날짜(한국)의 주 월요일로 센다.
//          라이브에서 최근 몇 주만 다시 받은 브랜드(Y7)는 그 전 주를 weekly 탭의 v2 기록으로 채운다.
//          16주 500개(검색 1번 상한)를 넘는 속도면 '언급 매우 많음 = 큰 브랜드'(Y4): mentions 행 대신 over_cap 행 하나.
//          다음 페이지를 다 못 받은 검색은 버린다(Y5). 브랜드명 검색을 못 받았으면 그 브랜드 YouTube는 실패.
//          영상이 없는 주도 value 0 행을 쓴다 (수집했는데 없으면 0, 수집을 못 했으면 행 없음).
// 데이터랩: 주 지수(ratio). 응답에 없는 주는 0.
// 실패하면 그 소스는 행을 쓰지 않고 status = 'failed' (반만 받은 숫자로 점수를 내지 않게).
//   YouTube가 10페이지를 다 받고도 다음 페이지가 남았으면 오래된 영상이 잘린 것이라 실패로 본다
//   → _collect.js의 yt_window_weeks를 줄이고 다시 돌리면 됨.
// links는 라이브만: 소스별 COLLECT.links_per_source개 (YouTube는 최신순, 블로그·카페는 거른 뒤 블로그·카페마다 나눠서)
const inp = $('받기').first().json;
const weeks = [...inp.weeks].map(toDate).sort();
const weekSet = new Set(weeks);
const lastDay = addDays(weeks[weeks.length - 1], 6);
const live = inp.mode !== 'backtest';
const now = kstNow();
const N = COLLECT.links_per_source;

const brands = inp.brands.map((b, bi) => {
  const terms = brandTerms(b);
  const name = String(b.brand).trim();
  // found: 모든 검색에서 받은 영상(근거 링크용), found0: 브랜드명 검색, foundP: 대표 제품 검색 (12/14: ①·② 따로 셈)
  return { bi, name, terms, keys: termKeys(terms), ctx: contextFor(name), hasProd: live && ytTerms(b, true).length > 1,
           errs: { youtube: [], naver_datalab: [] }, warns: [], found: new Map(), found0: new Set(), foundP: new Set() };
});
const byName = new Map(brands.map(b => [keyOf(b.name), b]));

// ── YouTube 검색 결과: 첫 페이지(③ YouTube 1쪽) + 다음 페이지(③ YouTube 다음 쪽) ──
const { ytReq, pages, unpaired } = ytGather(); // 첫 페이지 + 다음 쪽 + 이어 받기 (12/14)
ytReq.forEach((req, ri) => {
  const b = brands[req.brand_no];
  if (req.term_rank === 0) { b.rank0 = true; b.fullHist = !!req.full_hist; }
  if (req.incremental) b.incremental = true;
  const ps = pages.get(ri) || [];
  // 브랜드명 검색이 오류면 그 브랜드 YouTube 실패. 다른 표기·제품명 검색 오류는 그 검색만 빼고 경고 (12/14: 케아나 나데시코가
  //   브랜드명 검색은 끝까지 받았는데 '케아나 나데시코 쌀 팩' 검색이 한도 초과(429)라 브랜드 전체가 실패했음)
  const fail = msg => { if (req.term_rank > 0) b.prodBad = true; (req.term_rank === 0 ? b.errs.youtube : b.warns).push(`${req.window}: ${msg}${req.term_rank === 0 ? '' : ' (이 검색어는 뺌)'}`); };
  if (!ps.length && !unpaired.length) { fail('응답 없음'); return; }
  const bad = ps.find(p => isErr(p));
  if (bad) { fail(errText(bad)); return; }
  if (live && ytBigEarly(req, ps[0])) { b.big = Math.max(b.big || 0, num(req.prev_count, 0) + ytEstimate(req, ps[0])); return; } // Y4: 첫 페이지로 이미 기준 초과(S2, 3주 검색은 2배)
  const last = ps[ps.length - 1];
  const items = ps.flatMap(p => p.items || []);
  const done = ytDone(req, last);
  // 최근 3주만 세는 검색(count_from)은 16주 기간으로 받아 3주 전보다 옛 영상도 섞여 옴 → 개수는 세는 기간 것만
  const inWin = req.count_from ? items.filter(v => String((v.snippet || {}).publishedAt || '') >= req.count_from).length : items.length;
  const capped = ps.length >= COLLECT.yt_max_pages && !done;
  if (capped || (live && ytOverBig(req, inWin))) {
    if (live) { b.big = Math.max(b.big || 0, num(req.prev_count, 0) + inWin); return; } // Y4 (최근 3주만 세면 16주 합계)
    b.errs.youtube.push(`${req.window}: 500개를 넘어 잘림 (yt_window_weeks를 줄여 다시)`); return;
  }
  // 이어 받기까지 했는데도 덜 받은 브랜드명 검색: 받은 페이지 전부로 다시 낸 추정이 큰 브랜드 기준을 넘으면 큰 브랜드 (12/14)
  if (!done && live && req.term_rank === 0 && ytOverBig(req, ytEstimateAll(req, ps))) {
    b.big = Math.max(b.big || 0, num(req.prev_count, 0) + ytEstimateAll(req, ps)); return;
  }
  if (!done) { // Y5: 예산 때문에 다음 페이지를 다 못 받음 → 이 검색은 버림
    if (req.term_rank === 0) b.errs.youtube.push(`${req.window}: 예산이 모자라 브랜드명 검색을 끝까지 못 받음`);
    else { b.prodBad = true; b.warns.push(`${req.window}: 예산이 모자라 이 검색어는 뺌`); }
    return;
  }
  for (const v of items) if (v.id && v.id.videoId) {
    b.found.set(v.id.videoId, v.snippet || {});
    (req.term_rank === 0 ? b.found0 : b.foundP).add(v.id.videoId);
  }
  if (req.term_rank > 0) b.prodDone = true;
});
brands.forEach(b => { if (!b.rank0) b.errs.youtube.push('예산이 모자라 브랜드명 검색을 못 함'); });
// pairedItem이 없으면(드묾) 글자로 브랜드를 찾아 넣는다. 잘림 확인은 못 함
for (const p of unpaired) {
  if (isErr(p)) { brands.forEach(b => b.errs.youtube.push(errText(p))); continue; }
  for (const v of p.items || []) {
    const s = v.snippet || {};
    for (const b of brands) if (v.id && v.id.videoId && matchesBrand(`${s.title} ${s.description}`, b.keys, null)) b.found.set(v.id.videoId, s);
  }
}
// 지난 수집 기록으로 채울 주 (Y7): ① 브랜드명 검색만, ② 브랜드명 + 대표 제품
const prevVal = prevYoutube('mentions');
const prevFullVal = prevYoutube('mentions_full');
const recentSet = new Set(weeks.slice(-COLLECT.yt_recent_weeks));

// ── videos.list: 설명란 전체·조회수·댓글 수 ──
const det = new Map();
let videoErr = '';
for (const it of $('③ 영상 정보').all()) {
  if (isErr(it.json)) { videoErr = errText(it.json); continue; }
  for (const v of it.json.items || []) det.set(v.id, v);
}

// ── 데이터랩 ──
const dlReq = $('③ 데이터랩 요청').all().map(i => i.json);
const dl = new Map();
$('③ 데이터랩').all().forEach((it, k) => {
  if (isErr(it.json)) {
    const req = dlReq[pairedIndex(it) ?? k];
    const b = req && brands[req.brand_no];
    if (b) b.errs.naver_datalab.push(errText(it.json));
    return;
  }
  for (const r of it.json.results || []) dl.set(keyOf(r.title), r.data || []);
});
// 데이터랩 주(period)를 가장 가까운 월요일로. 월요일 시작이면 그대로
const snap = p => { const m = mondayOf(p), n = addDays(m, 7); return (_d(p) - _d(m)) <= (_d(n) - _d(p)) ? m : n; };

// ── 네이버 근거 (라이브만) ── 12/14 승재 결정: 100개씩 받아 → 거르고 → 고름 (예전엔 10개 받고 걸러 0개가 되기도 함)
// 거르기: ① 제목·요약에 브랜드명 ② 거래 카페 아님(매일 카페 수집과 같은 규칙) ③ 최근 4주 안(블로그 글 날짜, 카페는 카페 탭의
//   '처음 본 날'. 탭에 없는 카페 글은 날짜 모름으로 두고 뒤로). 위쪽은 실행일까지: 월요일 새벽 글도 근거로 씀(백테스트는 근거를 안 씀)
// 고르기: 최신순으로 줄 세워, 한 블로그·카페에서 몰리지 않게 블로그(카페)마다 돌아가며 1개씩 → 소스마다 N개
const nvReq = safeAll('③ 근거 요청').map(i => i.json);
const recentFrom = weeks[Math.max(0, weeks.length - 4)];
const nvTo = live ? (toDate(inp.run_date) || addDays(lastDay, 1)) : lastDay;
const cafeR = cafeRules(inp.settings || null);
const cafeDate = new Map(); // 카페 글 주소 → 처음 본 날 (WF-G 카페 탭, 날짜 아는 글만)
for (const it of safeAll('카페 날짜 읽기')) {
  const r = it.json, u = String(r.url ?? '').trim();
  if (u && truthy(r.date_known) && toDate(r.first_seen)) cafeDate.set(u, toDate(r.first_seen));
}
const nvPool = brands.map(() => ({ naver_blog: new Map(), naver_cafe: new Map() }));
const nvDrop = brands.map(() => ({ name: 0, old: 0, trade: 0 }));
safeAll('③ 네이버 근거').forEach((it, k) => {
  const req = nvReq[pairedIndex(it) ?? k];
  if (!req || req.skip) return;
  const b = brands[req.brand_no];
  if (isErr(it.json)) { b.warns.push(`${req.source} 근거(${req.q}): ${errText(it.json)}`); return; }
  for (const p of it.json.items || []) {
    const url = String(p.link || '').trim();
    if (!url || nvPool[b.bi][req.source].has(url)) continue;
    const title = clean(p.title), desc = clean(p.description);
    if (!matchesBrand(`${title} ${desc}`, b.keys, b.ctx)) { nvDrop[b.bi].name++; continue; }
    let owner;
    if (req.source === 'naver_cafe') {
      const id = cafeIdOf(p.cafeurl || url), cname = String(p.cafename ?? '');
      if (cafeR.ids.has(id) || cafeR.words.some(w => cname.includes(w))) { nvDrop[b.bi].trade++; continue; }
      owner = id || cname;
    } else owner = String(p.bloggerlink || '').replace(/^https?:\/\//, '').toLowerCase() || (url.match(/blog\.naver\.com\/([^/?#]+)/i) || [])[1] || url;
    const date = req.source === 'naver_blog' ? toDate(p.postdate) : (cafeDate.get(url) || '');
    if (date && (date < recentFrom || date > nvTo)) { nvDrop[b.bi].old++; continue; }
    nvPool[b.bi][req.source].set(url, { owner, row: { link_id: linkId(url), brand: b.name, source: req.source, url, title,
      description: desc.slice(0, COLLECT.desc_chars), published_at: date, views: '', comments: '', has_utm: hasUtm(p.link),
      run_date: inp.run_date || '' } });
  }
});
// 최신순(날짜 모름은 맨 뒤) → 블로그(카페)마다 돌아가며 1개씩 N개
function pickSpread(pool, n) {
  const all = [...pool.values()].sort((x, y) => (y.row.published_at || '0').localeCompare(x.row.published_at || '0'));
  const byOwner = new Map();
  for (const e of all) { if (!byOwner.has(e.owner)) byOwner.set(e.owner, []); byOwner.get(e.owner).push(e.row); }
  const out = [];
  while (out.length < n && [...byOwner.values()].some(a => a.length))
    for (const a of byOwner.values()) if (a.length && out.length < n) out.push(a.shift());
  return out.sort((x, y) => (y.published_at || '0').localeCompare(x.published_at || '0'));
}
const nvFound = nvPool.map(p => ({ naver_blog: pickSpread(p.naver_blog, N), naver_cafe: pickSpread(p.naver_cafe, N) }));

return brands.map(b => {
  const weekly = [], links = [];
  const query = b.terms.join(' | ');
  // YouTube 언급 수: 라이브는 ① 브랜드명 검색으로 찾은 영상(counts0)과 ② 대표 제품 검색까지(counts)를 따로 셈.
  //   점수(④)는 16주가 다 ②로 채워진 브랜드만 ②, 아니면 ① (12/14: 대표 제품 검색은 남는 예산으로만 해서 주마다 했다 안 했다 하면 G가 부풂)
  const counts = new Map(), counts0 = new Map();
  const matched = [];
  for (const [id, snip] of b.found) {
    const d = det.get(id);
    const s = (d && d.snippet) || snip;
    const title = clean(s.title);
    const rawDesc = String(s.description ?? '');
    const date = toDate(s.publishedAt);
    if (!date || !weekSet.has(mondayOf(date))) continue;
    if (!matchesBrand(`${title} ${clean(rawDesc)}`, b.keys, b.ctx)) continue;
    if (!hasKorean(`${title} ${rawDesc}`)) continue; // Y2: 한국 소비자 신호만 (SPEC 1장 지역: 한국)
    counts.set(mondayOf(date), (counts.get(mondayOf(date)) || 0) + 1);
    if (b.found0.has(id)) counts0.set(mondayOf(date), (counts0.get(mondayOf(date)) || 0) + 1);
    const st = (d && d.statistics) || {};
    matched.push({ link_id: linkId(ytUrl(id)), brand: b.name, source: 'youtube', url: ytUrl(id), title,
      description: clean(rawDesc).slice(0, COLLECT.desc_chars), published_at: date,
      views: st.viewCount ?? '', comments: st.commentCount ?? '', has_utm: hasUtm(rawDesc) });
  }
  if (b.big && !b.errs.youtube.length) {
    // Y4: 큰 브랜드 표시 하나만 (mentions 행이 없으니 ④ 점수에서 빠지고, WF-B가 '이미 큰 브랜드' 칸에 씀)
    weekly.push({ brand: b.name, week_start: weeks[weeks.length - 1], source: 'youtube', metric: 'over_cap',
      value: b.big, query, collected_at: now, count_method: COLLECT.yt_count_method });
  } else if (!b.errs.youtube.length) {
    const prev = prevVal.get(keyOf(b.name)) || new Map(), prevF = prevFullVal.get(keyOf(b.name)) || new Map();
    const old = w => b.incremental && !recentSet.has(w);
    // ① mentions: 라이브는 브랜드명 검색만, 백테스트는 검색어 전부(예전 그대로)
    const c1 = live ? counts0 : counts;
    const q1 = live ? b.terms[0] : query;
    for (const w of weeks) weekly.push({ brand: b.name, week_start: w, source: 'youtube', metric: 'mentions',
      value: old(w) ? (prev.get(w) ?? 0) : (c1.get(w) || 0),
      query: q1, collected_at: now, count_method: COLLECT.yt_count_method });
    // ② mentions_full: 대표 제품 검색을 끝까지 받았고(대표 제품이 없으면 ① = ②), 최근 3주만 셌다면 앞 13주 ② 기록도 있을 때만
    const fullOk = live && (!b.hasProd || (b.prodDone && !b.prodBad)) && (!b.incremental || b.fullHist);
    if (fullOk) for (const w of weeks) weekly.push({ brand: b.name, week_start: w, source: 'youtube', metric: 'mentions_full',
      value: old(w) ? (prevF.get(w) ?? 0) : (counts.get(w) || 0),
      query: ytTerms(inp.brands[b.bi], true).join(' | '), collected_at: now, count_method: COLLECT.yt_count_method });
  }
  if (videoErr) b.warns.push(`videos.list 실패 일부: 검색 결과의 짧은 설명으로 판정 (${videoErr})`);
  // 데이터랩 지수
  const data = dl.get(keyOf(b.name));
  if (!b.errs.naver_datalab.length && !data) b.errs.naver_datalab.push('응답에 이 브랜드가 없음');
  if (!b.errs.naver_datalab.length) {
    const val = new Map();
    for (const r of data) { const w = snap(toDate(r.period)); if (weekSet.has(w)) val.set(w, Math.round(Number(r.ratio) * 1000) / 1000); }
    for (const w of weeks) weekly.push({ brand: b.name, week_start: w, source: 'naver_datalab', metric: 'search_index',
      value: val.get(w) || 0, query, collected_at: now });
  }
  // 근거 링크
  if (live) {
    const latest = a => a.sort((x, y) => (y.published_at || '').localeCompare(x.published_at || '')).slice(0, N);
    links.push(...latest(matched).map(l => ({ ...l, run_date: inp.run_date || '' })), ...nvFound[b.bi].naver_blog, ...nvFound[b.bi].naver_cafe);
  }
  const failed = Object.keys(b.errs).filter(k => b.errs[k].length);
  return { json: {
    brand: b.name,
    status: failed.length ? 'failed' : 'ok',
    failed_sources: failed.join(', '),
    weekly_rows: weekly.length,
    link_rows: links.length,
    yt_found: b.found.size,
    yt_matched: matched.length,
    yt_big: b.big || 0,
    yt_mode: b.incremental ? 'recent' : 'full',
    yt_full: live ? !!weekly.some(w => w.metric === 'mentions_full') : null, // ②(브랜드명 + 대표 제품)도 썼나
    nv_links: live ? `블로그 ${nvFound[b.bi].naver_blog.length}·카페 ${nvFound[b.bi].naver_cafe.length} (뺌: 브랜드명 없음 ${nvDrop[b.bi].name}·4주 밖 ${nvDrop[b.bi].old}·거래 카페 ${nvDrop[b.bi].trade})` : '',
    errors: [...failed.flatMap(k => b.errs[k].map(e => `${k}: ${e}`)), ...b.warns].slice(0, 5),
    _weekly: weekly,
    _links: links,
  } };
});
