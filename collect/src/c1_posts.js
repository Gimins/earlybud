// ① 카테고리 수집 3/4 — posts 탭 [2] 행 만들기: YouTube·블로그·카페 결과를 한 형식으로 (source, query, url, title, description, published_at)
// - 4주(posts_from ~ posts_to) 밖의 글은 버림. 카페는 검색 결과에 날짜가 없어 비워 둠 (SPEC 3장)
// - 같은 URL이 여러 검색어에서 나오면 처음 것 하나만
// - 카페: 중고·게임 거래 카페는 빼고, 같은 카페 글은 검색어당 최신 cafe_cap개까지만 (COLLECT, 12/5 팀 합의)
// - 행이 하나도 없으면 { _none: true } 하나만 돌려줌 → 다음 IF가 시트 쓰기를 건너뜀
const ctx = $('설정 정리').first().json;
const { posts_from, posts_to } = ctx.period;
const ytReq = $('① YouTube 요청').all().map(i => i.json);
const nvReq = $('① 네이버 요청').all().map(i => i.json);
const inRange = d => !d || (d >= posts_from && d <= posts_to);
const cafe = cafeRules(ctx.settings);
const perCafe = new Map(); // 검색어|카페아이디 → 지금까지 받은 글 수

const rows = new Map();
const add = r => { if (r.url && !rows.has(r.url)) rows.set(r.url, r); };

for (const it of $('① YouTube 검색').all()) {
  const j = it.json;
  if (isErr(j)) continue;
  const req = ytReq[pairedIndex(it)] || {};
  for (const v of j.items || []) {
    const id = v.id && v.id.videoId;
    if (!id) continue;
    const s = v.snippet || {};
    const date = toDate(s.publishedAt);
    if (!inRange(date)) continue;
    add({ source: 'youtube', query: req.q || '', url: ytUrl(id), title: clean(s.title),
          description: clean(s.description).slice(0, COLLECT.desc_chars), published_at: date });
  }
}
for (const it of $input.all()) {
  const j = it.json;
  if (isErr(j)) continue;
  const req = nvReq[pairedIndex(it)] || {};
  for (const p of j.items || []) {
    const source = req.source || ('cafename' in p ? 'naver_cafe' : 'naver_blog');
    const date = source === 'naver_blog' ? toDate(p.postdate) : '';
    if (!inRange(date)) continue;
    if (source === 'naver_cafe') {
      const id = cafeIdOf(p.cafeurl) || cafeIdOf(p.link);
      const name = String(p.cafename || '');
      if (cafe.ids.has(id) || cafe.words.some(w => name.includes(w))) continue;
      const k = `${req.q}|${id || name}`;
      if ((perCafe.get(k) || 0) >= cafe.cap) continue;  // 결과가 최신순이라 최신 글부터 남음
      perCafe.set(k, (perCafe.get(k) || 0) + 1);
    }
    add({ source, query: req.q || '', url: String(p.link || '').trim(), title: clean(p.title),
          description: clean(p.description).slice(0, COLLECT.desc_chars), published_at: date });
  }
}
const out = [...rows.values()];
return out.length ? out.map(r => ({ json: r })) : [{ json: { _none: true } }];
