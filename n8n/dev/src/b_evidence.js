// ⑤ 판정 1/3 — 근거 고르기 + 리스크 플래그(코드 규칙, SPEC 5장)
// Top N 브랜드마다 links 탭([4])에서 근거를 골라 LLM 입력을 만든다. LLM은 여기 적힌 link_id만 고를 수 있다.
// 글자 단위로 자르기: .slice는 이모지를 반으로 잘라 반쪽 글자를 남기고, 그게 LLM 요청에 들어가면 400으로 거절됨 (12/12)
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const P = ctx.period;
const top = $('④ 점수').all().map(i => i.json).filter(r => r.brand);
const links = $input.all().map(i => i.json).filter(r => r.brand && r.link_id);

const out = [];
for (const t of top) {
  const bk = keyOf(t.brand);
  const seen = new Set();
  const L = [];
  for (const l of links) {
    if (keyOf(l.brand) !== bk) continue;
    const u = String(l.url || '').trim();
    if (!u || seen.has(u)) continue;
    seen.add(u);
    const date = toDate(l.published_at);
    // 12/14 승재: 실행일까지 글은 씀(월요일 새벽 글도 근거. 과거 날짜로 다시 돌릴 땐 그날 이후가 막힘), 최근 4주 전 글은 안 씀
    //   (links 탭은 주마다 쌓여서 몇 주 전 근거가 섞였음). 날짜 모르는 카페 글은 이번 실행(run_date)에 받은 것만
    if (date && (date > ctx.run_date || date < P.recent4[0])) continue;
    if (!date && String(l.run_date ?? '') !== ctx.run_date) continue;
    L.push({
      link_id: String(l.link_id).trim(), source: String(l.source || '').trim(), url: u,
      title: cut(l.title, 120), desc: cut(l.description, 200),
      date, views: num(l.views), comments: num(l.comments), has_utm: truthy(l.has_utm),
    });
  }

  // 리스크 플래그
  const risks = [];
  const yt4 = L.filter(l => l.source === 'youtube' && l.date && l.date >= P.recent4[0]);
  const adRatio = yt4.length ? yt4.filter(l => l.has_utm).length / yt4.length : null;
  if (adRatio != null && adRatio >= S.ad_flag_ratio) risks.push('광고 비중 높음');
  if (L.length < S.min_evidence) risks.push('근거 부족');
  if (t.S != null && t.S < S.weak_search_s) risks.push('검색 약함');
  if (truthy(t.search_new)) risks.push('검색 막 생김'); // ④: 앞 12주 검색이 거의 0 → S는 상한값(s_cap). 숫자보다 '이제 막 검색되기 시작' (12/14)
  if (truthy(t.flash_suspect)) risks.push('반짝 의심'); // ④가 붙인 경고(검색 급등·정점 지남). 탈락시키지 않고 표시만 (SPEC 4장)

  // 근거 고르기: 최신·조회수 점수로 정렬한 뒤 출처를 번갈아 뽑아 다양성 확보
  const daysAgo = d => d ? Math.max(0, (Date.parse(P.last_week_end) - Date.parse(d)) / 864e5) : 60;
  const score = l => -daysAgo(l.date) / 14 + Math.log10((l.views || 0) + 10);
  const bySrc = new Map();
  for (const l of [...L].sort((a, b) => score(b) - score(a))) {
    if (!bySrc.has(l.source)) bySrc.set(l.source, []);
    bySrc.get(l.source).push(l);
  }
  const picked = [];
  while (picked.length < S.max_evidence_in_prompt && [...bySrc.values()].some(a => a.length)) {
    for (const a of bySrc.values()) if (a.length && picked.length < S.max_evidence_in_prompt) picked.push(a.shift());
  }
  const evidence_text = picked.map(l =>
    `[${l.link_id}] ${l.source} · ${l.date || '날짜 없음'} · 조회 ${l.views ?? '-'} · 광고표시(utm) ${l.has_utm ? '있음' : '없음'}\n` +
    `제목: ${l.title}${l.desc ? `\n설명: ${l.desc}` : ''}`
  ).join('\n\n');

  out.push({ json: {
    brand: t.brand, run_date: ctx.run_date, rank: t.rank,
    G: t.G, S: t.S, mentions_4w: t.mentions_4w,
    risks, ad_ratio: round2(adRatio),
    evidence_count: L.length,
    evidence_text: evidence_text || '(근거 없음)',
    allowed_ids: picked.map(l => l.link_id),
    link_map: Object.fromEntries(picked.map(l => [l.link_id, { url: l.url, title: l.title, source: l.source, date: l.date }])),
  } });
}
return out;
