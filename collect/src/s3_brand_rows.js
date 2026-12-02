// ③ 브랜드별 재수집 5/7 — 브랜드마다 weekly [3]·links [4] 행 만들기 (SPEC 3장·9장)
// YouTube: 검색 결과 중 제목+설명란 전체에 검색어 변형이 있는 영상만, 업로드 날짜(한국)의 주 월요일로 센다.
//          영상이 없는 주도 value 0 행을 쓴다 (수집했는데 없으면 0, 수집을 못 했으면 행 없음).
// 데이터랩: 주 지수(ratio). 응답에 없는 주는 0.
// 실패하면 그 소스는 행을 쓰지 않고 status = 'failed' (반만 받은 숫자로 점수를 내지 않게).
//   YouTube가 10페이지를 다 받고도 다음 페이지가 남았으면 오래된 영상이 잘린 것이라 실패로 본다
//   → _collect.js의 yt_window_weeks를 줄이고 다시 돌리면 됨.
// links는 라이브만: 소스별 최신 COLLECT.links_per_source개.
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
  return { bi, name, terms, keys: termKeys(terms), ctx: contextFor(name),
           errs: { youtube: [], naver_datalab: [] }, warns: [], found: new Map() };
});
const byName = new Map(brands.map(b => [keyOf(b.name), b]));

// ── YouTube 검색 결과 (요청마다 여러 페이지) ──
const ytReq = $('③ 준비').all().map(i => i.json);
const pages = new Map();
const unpaired = [];
for (const it of $('③ YouTube 검색').all()) {
  const ri = pairedIndex(it);
  if (ri == null || !ytReq[ri]) { unpaired.push(it.json); continue; }
  if (!pages.has(ri)) pages.set(ri, []);
  pages.get(ri).push(it.json);
}
ytReq.forEach((req, ri) => {
  const b = brands[req.brand_no];
  const ps = pages.get(ri) || [];
  if (!ps.length && !unpaired.length) { b.errs.youtube.push(`${req.window}: 응답 없음`); return; }
  for (const p of ps) {
    if (isErr(p)) { b.errs.youtube.push(`${req.window}: ${errText(p)}`); continue; }
    for (const v of p.items || []) if (v.id && v.id.videoId) b.found.set(v.id.videoId, v.snippet || {});
  }
  const last = ps[ps.length - 1];
  if (ps.length >= 10 && last && last.nextPageToken) b.errs.youtube.push(`${req.window}: 500개를 넘어 잘림 (yt_window_weeks를 줄여 다시)`);
});
// pairedItem이 없으면(드묾) 글자로 브랜드를 찾아 넣는다. 잘림 확인은 못 함
for (const p of unpaired) {
  if (isErr(p)) { brands.forEach(b => b.errs.youtube.push(errText(p))); continue; }
  for (const v of p.items || []) {
    const s = v.snippet || {};
    for (const b of brands) if (v.id && v.id.videoId && matchesBrand(`${s.title} ${s.description}`, b.keys, null)) b.found.set(v.id.videoId, s);
  }
}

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

// ── 네이버 근거 (라이브만) ──
const nvReq = safeAll('③ 근거 요청').map(i => i.json);
const nvFound = brands.map(() => ({ naver_blog: [], naver_cafe: [] }));
safeAll('③ 네이버 근거').forEach((it, k) => {
  const req = nvReq[pairedIndex(it) ?? k];
  if (!req || req.skip) return;
  const b = brands[req.brand_no];
  if (isErr(it.json)) { b.warns.push(`${req.source} 근거: ${errText(it.json)}`); return; }
  for (const p of it.json.items || []) {
    const title = clean(p.title), desc = clean(p.description);
    if (!matchesBrand(`${title} ${desc}`, b.keys, b.ctx)) continue;
    const date = req.source === 'naver_blog' ? toDate(p.postdate) : '';
    if (date && date > lastDay) continue;
    const url = String(p.link || '').trim();
    if (!url) continue;
    nvFound[b.bi][req.source].push({ link_id: linkId(url), brand: b.name, source: req.source, url, title,
      description: desc.slice(0, COLLECT.desc_chars), published_at: date, views: '', comments: '', has_utm: hasUtm(p.link) });
  }
});

return brands.map(b => {
  const weekly = [], links = [];
  const query = b.terms.join(' | ');
  // YouTube 언급 수
  const counts = new Map();
  const matched = [];
  for (const [id, snip] of b.found) {
    const d = det.get(id);
    const s = (d && d.snippet) || snip;
    const title = clean(s.title);
    const rawDesc = String(s.description ?? '');
    const date = toDate(s.publishedAt);
    if (!date || !weekSet.has(mondayOf(date))) continue;
    if (!matchesBrand(`${title} ${clean(rawDesc)}`, b.keys, b.ctx)) continue;
    counts.set(mondayOf(date), (counts.get(mondayOf(date)) || 0) + 1);
    const st = (d && d.statistics) || {};
    matched.push({ link_id: linkId(ytUrl(id)), brand: b.name, source: 'youtube', url: ytUrl(id), title,
      description: clean(rawDesc).slice(0, COLLECT.desc_chars), published_at: date,
      views: st.viewCount ?? '', comments: st.commentCount ?? '', has_utm: hasUtm(rawDesc) });
  }
  if (!b.errs.youtube.length) {
    for (const w of weeks) weekly.push({ brand: b.name, week_start: w, source: 'youtube', metric: 'mentions',
      value: counts.get(w) || 0, query, collected_at: now });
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
    links.push(...latest(matched), ...nvFound[b.bi].naver_blog.slice(0, N), ...nvFound[b.bi].naver_cafe.slice(0, N));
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
    errors: [...failed.flatMap(k => b.errs[k].map(e => `${k}: ${e}`)), ...b.warns].slice(0, 5),
    _weekly: weekly,
    _links: links,
  } };
});
