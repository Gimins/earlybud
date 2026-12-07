// ② 정제 3/3 — 브랜드 합치기: 묶음별 LLM 결과를 합쳐 표기를 통일하고, 언급으로 줄 세워 candidates 행을 만든다.
// 언급 = 블로그·YouTube 글 수 + 서로 다른 카페 수 (12/5 팀 합의: 몇몇 카페가 몰아 올린 브랜드가 자리를 차지하지 않게)
// 후보 자리 = 일부는 언급 증가율(지난 실행 대비), 나머지는 언급 수 (가중치 A: 큰 브랜드가 언급 수로 30자리를 독점하던 문제)
// 표기 통일 3단계: ① 규칙(대소문자·공백·기호 무시) → ② 같은 글에서 LLM이 묶은 표기(as_written) + settings의 brand_aliases → ③ 같은 키끼리 합침
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const run_date = ctx.run_date;

// 브랜드가 아닌 일반어·유통처·성분 (계속 보강)
const STOP = new Set([
  '마스크팩', '시트마스크', '겔마스크', '워시오프팩', '마스크', '팩', '시트팩', '수분팩', '진정팩', '모델링팩', '패드',
  '올리브영', 'oliveyoung', '다이소', '쿠팡', '무신사', '컬리', '마켓컬리', '네이버', '유튜브', '에이블리', '지그재그', '아마존', '화해', '29cm',
  '시카', '히알루론산', '콜라겐', '비타민', '나이아신아마이드', '레티놀', '세라마이드', '판테놀', '병풀',
].map(keyOf));
const excludeKeys = new Set(S.exclude_brands.map(keyOf));

// union-find
const parent = new Map();
const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
const add = k => { if (!parent.has(k)) parent.set(k, k); };
const union = (a, b) => { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };

// settings: brand_aliases = "MENOKIN=메노킨; BIODANCE=바이오던스"
const canon = new Map(); // 대표 이름 키 → 대표 이름
for (const pair of S.brand_aliases.split(/[;\n]/)) {
  const [ra, rb] = pair.split('=').map(s => String(s ?? '').normalize('NFKC').trim());
  const a = keyOf(ra), b = keyOf(rb);
  if (a && b) { union(b, a); canon.set(b, rb); }
}

// 글 정보
const postMeta = new Map();
for (const b of $('게시물 고르기').all()) for (const p of b.json.posts) postMeta.set(p.post_id, p);

const mentions = []; // {key, brand, as_written, product, post_id}
let failedBatches = 0, okBatches = 0;
for (const it of $('브랜드 추출').all()) {
  const o = it.json.output;
  if (!o || it.json.error) { failedBatches++; continue; }
  okBatches++;
  for (const row of (o.items || [])) {
    const pid = String(row.post_id ?? '').trim();
    if (!postMeta.has(pid)) continue; // 묶음에 없는 번호는 버림
    for (const b of (row.brands || [])) {
      const brand = String(b.brand ?? '').normalize('NFKC').trim();
      const k = keyOf(brand);
      if (k.length < 2 || STOP.has(k)) continue;
      add(k);
      const aw = String(b.as_written ?? '').normalize('NFKC').trim();
      const ak = keyOf(aw);
      if (ak.length >= 2 && !STOP.has(ak)) union(k, ak);
      mentions.push({ k, brand, as_written: aw, product: String(b.product ?? '').normalize('NFKC').trim(), post_id: pid });
    }
  }
}

// 묶기
const groups = new Map();
for (const m of mentions) {
  const r = find(m.k);
  if (!groups.has(r)) groups.set(r, { root: r, keys: new Set(), names: new Map(), posts: new Set(), products: new Map() });
  const g = groups.get(r);
  g.keys.add(m.k);
  if (keyOf(m.as_written)) g.keys.add(keyOf(m.as_written));
  g.names.set(m.brand, (g.names.get(m.brand) || 0) + 1);
  if (m.as_written) g.names.set(m.as_written, (g.names.get(m.as_written) || 0) + 0.1);
  g.posts.add(m.post_id);
  if (m.product) g.products.set(m.product, (g.products.get(m.product) || 0) + 1);
}

const hasHangul = s => /[가-힣]/.test(s);
// 카페 아이디: cafe.naver.com/{아이디}/글번호 (여은 12/6). 주소 꼴이 다르면 주소 전체를 한 카페로
const cafeId = url => { const m = String(url || '').match(/cafe\.naver\.com\/([^/?#]+)/i); return m ? m[1].toLowerCase() : String(url || ''); };
// 이전 실행의 candidates (first_seen 계산용)
const firstSeen = new Map();
for (const it of $input.all()) {
  const r = it.json;
  if (!r.brand) continue;
  const k = keyOf(r.brand);
  const d = toDate(r.first_seen) || toDate(r.run_date);
  if (d && (!firstSeen.has(k) || d < firstSeen.get(k))) firstSeen.set(k, d);
}

let excludedCount = 0;
const rows = [];
for (const g of groups.values()) {
  if ([...g.keys].some(k => excludeKeys.has(k))) { excludedCount++; continue; }
  const names = [...g.names.entries()].sort((a, b) => b[1] - a[1] || (hasHangul(b[0]) - hasHangul(a[0])));
  const canonName = [...canon.entries()].find(([k]) => parent.has(k) && find(k) === g.root)?.[1];
  const brand = canonName || (names.find(([n]) => hasHangul(n)) || names[0])[0];
  const aliases = [...new Set(names.map(([n]) => n).filter(n => n && keyOf(n) !== keyOf(brand)))].slice(0, 5);
  const bk = keyOf(brand);
  const products = [...g.products.entries()]
    .map(([p, c]) => [clean(p.replace(new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')), c])
    .filter(([p]) => p.length >= 2)
    .sort((a, b) => b[1] - a[1]);
  const product = products.length ? products[0][0] : '';
  const search_terms = [...new Set([brand, ...aliases.filter(a => keyOf(a).length >= 2).slice(0, 3), product ? `${brand} ${product}` : ''].filter(Boolean))].slice(0, 5);
  const postIds = [...g.posts];
  const sources = [...new Set(postIds.map(p => postMeta.get(p)?.source).filter(Boolean))];
  const sample_urls = postIds.map(p => postMeta.get(p)?.url).filter(Boolean).slice(0, 3);
  const knownFirst = [...g.keys].map(k => firstSeen.get(k)).filter(Boolean).sort()[0];
  const cafes = new Set(postIds.map(p => postMeta.get(p)).filter(m => m && m.source === 'naver_cafe').map(m => cafeId(m.url)));
  const nonCafe = postIds.filter(p => postMeta.get(p)?.source !== 'naver_cafe').length;
  const first_seen = knownFirst && knownFirst < run_date ? knownFirst : run_date;
  rows.push({
    key: `${run_date}|${brand}`,
    run_date, brand,
    aliases: aliases.join(', '),
    product,
    search_terms: search_terms.join(', '),
    post_count: postIds.length,
    cafe_count: cafes.size,
    slot_count: nonCafe + cafes.size,
    growth: null,
    slot_reason: '',
    sources: sources.join(', '),
    sample_urls: sample_urls.join(' '),
    first_seen,
    is_new: first_seen === run_date,
    short_name: bk.length <= 2,
    selected: false,
    rank: 0,
    note: '',
    _search_terms: search_terms,
  });
}
// 증가율: 이번 언급 ÷ 지난 실행(최근 slot_history_runs번) 평균 언급. 그 실행에 없던 브랜드는 0, 평균이 1보다 작으면 1로.
// 지난 실행 기록이 없으면(첫 실행) 증가율 없이 언급 수로만 고른다. 미래 날짜 기록은 쓰지 않음(과거 날짜로 다시 돌릴 때).
const hist = new Map(); // run_date → Map(brandKey → 언급)
for (const it of $input.all()) {
  const r = it.json, d = toDate(r.run_date);
  if (!r.brand || !d || d >= run_date) continue;
  if (!hist.has(d)) hist.set(d, new Map());
  const c = num(r.slot_count) ?? num(r.post_count) ?? 0; // 예전 행은 slot_count가 없어 post_count로
  hist.get(d).set(keyOf(r.brand), c);
}
const pastRuns = [...hist.keys()].sort().slice(-S.slot_history_runs);
for (const r of rows) {
  if (!pastRuns.length) break;
  const ks = new Set([keyOf(r.brand), ...String(r.aliases).split(',').map(keyOf).filter(Boolean)]);
  const prev = pastRuns.map(d => { const m = hist.get(d); let v = 0; for (const k of ks) v = Math.max(v, m.get(k) || 0); return v; });
  r.growth = round2(r.slot_count / Math.max(1, prev.reduce((s, x) => s + x, 0) / prev.length));
}

const byCount = (a, b) => b.slot_count - a.slot_count || b.post_count - a.post_count || a.brand.localeCompare(b.brand, 'ko');
const eligible = rows.filter(r => r.slot_count >= S.slot_min_count);
const picked = [];
const take = (list, n, reason) => { for (const r of list) { if (picked.length >= S.candidate_cap || n <= 0) break; if (r.slot_reason) continue; r.slot_reason = reason; picked.push(r); n--; } };
if (pastRuns.length) take([...eligible].sort((a, b) => b.growth - a.growth || byCount(a, b)), S.slot_growth_count, '증가율');
take([...eligible].sort(byCount), S.candidate_cap, '언급 수');
const rest = rows.filter(r => !r.slot_reason).sort(byCount);
take(rest, S.candidate_cap, '언급 수'); // 문턱을 넘는 브랜드가 모자랄 때만
[...picked, ...rows.filter(r => !r.slot_reason).sort(byCount)].forEach((r, i) => {
  r.rank = i + 1;
  r.selected = !!r.slot_reason;
  if (r.short_name) r.note = '이름이 짧아 일반 단어와 겹칠 수 있음: 제품명 붙은 검색어 권장';
});
rows.sort((a, b) => a.rank - b.rank);

const stats = { batches_ok: okBatches, batches_failed: failedBatches, brands: rows.length, excluded: excludedCount, selected: rows.filter(r => r.selected).length,
  by_growth: rows.filter(r => r.slot_reason === '증가율').length, history_runs: pastRuns.length };
return rows.map(r => ({ json: { ...r, _stats: stats } }));
