// 리포트 만들기 (SPEC 6장): GET /report?run_date= → verdicts·scores·approvals 탭을 읽어 주간 리포트 HTML을 만든다.
// 섹션 ① 이번 주 Top5 + MD 결정 집계 ② 최근 5주 동안 Top5에 든 브랜드 (코드로 계산, 요약 탭 없음)
// ③ 이미 큰 브랜드(참고): 이번 주 후보 중 Top5에서 뺀 큰 브랜드 (결정 7 올영 상위권 · Y4 YouTube 언급 매우 많음)
// ④ 올영 신규 진입 (최근 8주): oy_ranking 탭에서 처음 Top100에 든 지 8주 안인 브랜드, 30위 안 첫 진입은 '바로 상위권' (b_big.js와 같은 규칙)
// 화면 디자인은 지민님 HTML로 바꿀 자리. 데이터는 window.REPORT 하나로 넘긴다 (형식은 n8n/README.md "리포트 데이터").
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const q = $('리포트 요청').first().json.query || {};
const WINDOW_WEEKS = 5;

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const page = (title, body, status = 200) => [{ json: { status, html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 16px;color:#111">${body}</body></html>` } }];
const rowsOf = name => $(name).all().map(i => i.json).filter(r => r.brand && toDate(r.run_date));

const verdicts = rowsOf('verdicts 읽기');
const runDates = [...new Set(verdicts.map(r => toDate(r.run_date)))].sort();
let run_date = toDate(q.run_date);
if (!run_date) run_date = runDates[runDates.length - 1] || '';
if (!run_date || !runDates.includes(run_date)) return page('리포트 없음', `<p>${esc(run_date || '아직')} 판정 기록이 없습니다.</p>`, 404);

// 최근 5주 = run_date가 속한 주를 포함해 거슬러 올라간 5주 (그 안에 돈 실행만)
const from = addDays(run_date, -7 * WINDOW_WEEKS + 1);
const inWindow = d => d >= from && d <= run_date;
const windowRuns = runDates.filter(inWindow);

// 결정: 브랜드·run_date마다 가장 늦게 누른 것 하나
const latestBy = new Map();
for (const r of rowsOf('approvals 읽기')) {
  const k = `${keyOf(r.brand)}|${toDate(r.run_date)}`;
  const prev = latestBy.get(k);
  if (!prev || String(r.decided_at) >= String(prev.decided_at)) latestBy.set(k, r);
}
const decisionsOf = bk => [...latestBy.values()].filter(r => keyOf(r.brand) === bk)
  .sort((a, b) => toDate(a.run_date).localeCompare(toDate(b.run_date)) || String(a.decided_at).localeCompare(String(b.decided_at)));
const lastDecision = (bk, upTo) => {
  const d = decisionsOf(bk).filter(r => toDate(r.run_date) <= upTo).pop();
  return d ? { decision: normDecision(d.decision), run_date: toDate(d.run_date), memo: String(d.memo || ''), who: String(d.who || '') } : null;
};

// 브랜드·run_date별 점수 (최근 4주 언급 수로 흐름을 본다)
const scoreOf = new Map();
for (const r of rowsOf('scores 읽기')) {
  if (r.mode && String(r.mode) !== 'live') continue;
  scoreOf.set(`${keyOf(r.brand)}|${toDate(r.run_date)}`, r);
}
const base = S.webhook_base_url;
const cardUrl = (brand, rd) => base ? `${base}/card?brand=${encodeURIComponent(brand)}&run_date=${rd}` : '';
const risksOf = v => String(v.risks || '').split(',').map(s => s.trim()).filter(Boolean);

// 그 실행의 candidates (WF-C 'candidates 읽기 (리포트)'): 대표 제품(① top[].product, 12/14 지민 요청), ②에서 미리 뺀 큰 브랜드(③)
const candsAll = (() => { try { return $('candidates 읽기 (리포트)').all(); } catch (e) { return []; } })().map(i => i.json);
const cands = candsAll.filter(r => r.brand && toDate(r.run_date) === run_date);
const productOf = new Map(cands.map(r => [keyOf(r.brand), String(r.product || '').trim()]));

// ① 이번 주 Top5. card = 카드 화면 데이터(_helpers.js cardData)를 미리 넣음 (12/16): 예전엔 리포트를 열면 화면이 카드 5개를
//   서버에 따로 불러서(요청 6개 동시 → 시트 읽기 ~40번) 60초 넘게 걸려 끊기거나 구글 시트 한도 오류가 났음. 이제 리포트 요청 1번으로 끝
//   series·weeks·growth는 은지 12/15 요청: 비교표 미니 차트와 순위 기준 √(G×S)
const weeklyAll = $('weekly 읽기').all().map(i => i.json);
const approvalsAll = $('approvals 읽기').all().map(i => i.json);
const top = verdicts.filter(r => toDate(r.run_date) === run_date).sort((a, b) => num(a.rank, 99) - num(b.rank, 99))
  .map(v => {
    const bk = keyOf(v.brand);
    const d = latestBy.get(`${bk}|${run_date}`);
    return {
      rank: num(v.rank), brand: String(v.brand), product: productOf.get(bk) || '', // 대표 제품: 글에서 가장 많이 언급된 제품명 (candidates)
      verdict: String(v.verdict || ''), one_line: String(v.one_line || ''),
      G: num(v.G), S: num(v.S), mentions_4w: num(v.mentions_4w), risks: risksOf(v),
      decision: d ? normDecision(d.decision) : '',                   // 이번 주에 누른 결정 (승인 / 보류 / 탈락)
      previous_decision: lastDecision(bk, addDays(run_date, -1)),      // 지난주까지 마지막 결정
      card_url: cardUrl(v.brand, run_date),
    };
  })
  .map((t, i, all) => {
    const v = verdicts.find(r => toDate(r.run_date) === run_date && keyOf(r.brand) === keyOf(t.brand));
    const card = cardData(v, run_date, weeklyAll, approvalsAll, candsAll, S);
    const sc = scoreOf.get(`${keyOf(t.brand)}|${run_date}`);
    const growth = num(sc && sc.growth) ?? (t.G != null && t.S != null && t.G * t.S >= 0 ? Math.sqrt(t.G * t.S) : null);
    return { ...t, product: t.product || card.product, growth: round2(growth), weeks: card.weeks, series: card.series, card };
  });
const tally = { 승인: 0, 보류: 0, 탈락: 0, 미정: 0 };
for (const t of top) tally[t.decision in tally ? t.decision : '미정']++;

// ② 최근 5주 동안 Top5에 든 브랜드 (화면 "지난 추천": 이번 주 브랜드는 빼고 마지막 추천 주별로 묶음)
const byBrand = new Map();
for (const v of verdicts.filter(r => inWindow(toDate(r.run_date)))) {
  const bk = keyOf(v.brand);
  if (!byBrand.has(bk)) byBrand.set(bk, { brand: String(v.brand), runs: [] });
  byBrand.get(bk).runs.push(v);
}
const recent = [...byBrand.entries()].map(([bk, b]) => {
  const runs = b.runs.sort((a, c) => toDate(a.run_date).localeCompare(toDate(c.run_date)));
  const last = runs[runs.length - 1];
  const lastRd = toDate(last.run_date);
  // 흐름: 5주 안 실행마다 최근 4주 언급 수 (Top5 밖이었던 주도 scores에 있으면 포함)
  const series = windowRuns.map(rd => { const s = scoreOf.get(`${bk}|${rd}`); return { run_date: rd, mentions_4w: s ? num(s.mentions_4w) : null, in_top: runs.some(r => toDate(r.run_date) === rd) }; });
  const pts = series.map(p => p.mentions_4w).filter(x => x != null);
  let trend = 'new';
  if (pts.length >= 2) { const a = pts[0], z = pts[pts.length - 1]; trend = z > a * 1.1 ? 'up' : z < a * 0.9 ? 'down' : 'flat'; }
  return {
    brand: b.brand, first_in: toDate(runs[0].run_date), times_in_top: new Set(runs.map(r => toDate(r.run_date))).size,
    last_in: lastRd, last_rank: num(last.rank), // 마지막으로 추천된 주와 그 주 순서 (화면이 주별로 묶음, 12/16)
    in_this_week: lastRd === run_date, last_verdict: String(last.verdict || ''), last_risks: risksOf(last),
    trend, series, last_decision: lastDecision(bk, run_date), card_url: cardUrl(b.brand, lastRd),
    report_url: base ? `${base}/report?run_date=${lastRd}&brand=${encodeURIComponent(b.brand)}` : '', // 누르면 그 주 리포트에서 이 브랜드 선택 (12/16)
  };
}).sort((a, b) => b.last_in.localeCompare(a.last_in) || (a.last_rank ?? 99) - (b.last_rank ?? 99)); // 최근 주 먼저, 같은 주는 그 주 순서 (순위처럼 안 읽히게 화면은 주별로 묶음)

// ③ 이미 큰 브랜드 (참고)
const lastWeek = periodFor(run_date).last_week_start;
const bigMap = new Map();
for (const r of rowsOf('scores 읽기')) {
  if (toDate(r.run_date) !== run_date || !String(r.big_reason || '').trim()) continue;
  bigMap.set(keyOf(r.brand), { brand: String(r.brand), reason: String(r.big_reason), G: num(r.G), S: num(r.S) });
}
for (const it of $('weekly 읽기').all()) {
  const r = it.json;
  if (r.source !== 'youtube' || r.metric !== 'over_cap' || toDate(r.week_start) !== lastWeek || !r.brand) continue;
  const k = keyOf(r.brand), why = 'YouTube 언급 매우 많음 (16주 500개를 넘는 속도)';
  if (bigMap.has(k)) { if (!bigMap.get(k).reason.includes('YouTube')) bigMap.get(k).reason += ` · ${why}`; }
  else bigMap.set(k, { brand: String(r.brand), reason: why, G: null, S: null });
}
// ② 후보 고르기에서 미리 뺀 올영 큰 브랜드 (12/13 은지 제안 → 12/14 승재 결정): 원래라면 후보 30개 안에 들었을 브랜드만
//   (그 실행의 candidates에서 big_reason이 있고 rank_score가 뽑힌 브랜드 중 꼴찌 이상). ③ 재수집을 안 해서 언급·검색 숫자는 없음
const picked = cands.filter(r => truthy(r.selected));
const cut = picked.length ? Math.min(...picked.map(r => num(r.rank_score, 0))) : Infinity;
for (const r of cands) {
  if (truthy(r.selected) || !String(r.big_reason || '').trim() || num(r.rank_score, 0) < cut) continue;
  const k = keyOf(r.brand);
  if (!bigMap.has(k)) bigMap.set(k, { brand: String(r.brand), reason: String(r.big_reason), G: null, S: null, skipped: true });
}
const big = [...bigMap.values()].sort((a, b) => a.brand.localeCompare(b.brand, 'ko'))
  .map(b => ({ ...b, naver_url: `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(b.brand)}` }));

// ④ 올영 신규 진입 (최근 8주) — b_big.js oy_new와 같은 규칙. 큰 브랜드(③)로 잡힌 건 뺌
const OY_NEW = 8;
let oyRows = [];
try { oyRows = $('oy_ranking 읽기').all().map(i => i.json); } catch (e) { oyRows = []; }
const oyMap = new Map(), prices = new Map();
let oyLatest = '';
for (const r of oyRows) {
  const w = toDate(r.week_start), k = keyOf(r.brand), rank = num(r.rank);
  if (!w || !k || rank == null || w > lastWeek) continue;
  if (!oyMap.has(k)) oyMap.set(k, { name: String(r.brand).trim(), weeks: new Map(), prod: new Map() });
  const b = oyMap.get(k), pid = String(r.product_id || '').trim(), price = num(r.price);
  if (!b.weeks.has(w) || rank < b.weeks.get(w)) { b.weeks.set(w, rank); b.prod.set(w, { pid, price }); }
  if (pid && price != null) { if (!prices.has(pid)) prices.set(pid, []); prices.get(pid).push(price); }
  if (w > oyLatest) oyLatest = w;
}
// b_big.js와 같은 규칙: 정가 = 가장 자주 나온 판매가
const regular = new Map(); // 상품번호 → 정가로 볼 값 = 기록된 판매가 중 가장 자주 나온 값 (같으면 높은 쪽), 기록 2주 이상일 때만
for (const [pid, ps] of prices) {
  if (ps.length < 2) continue;
  const cnt = new Map(); ps.forEach(p => cnt.set(p, (cnt.get(p) || 0) + 1));
  regular.set(pid, [...cnt].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]);
}
// true = 할인(정가의 90% 미만), false = 정가, null = 판정 못 함(그 상품 가격 기록이 1주뿐 등)
const onSale = x => (x && x.pid && x.price != null && regular.has(x.pid)) ? x.price < 0.9 * regular.get(x.pid) : null;
const oy_new = [];
if (oyLatest) {
  const since = addDays(oyLatest, -7 * (OY_NEW - 1));
  for (const [k, b] of oyMap) {
    if (bigMap.has(k)) continue;
    const ws = [...b.weeks.keys()].sort(), first = ws[0];
    if (first < since) continue;
    const first_rank = b.weeks.get(first), sale_entry = onSale(b.prod.get(first));
    const full_price_stay = sale_entry === true ? ws.slice(1).some(w => onSale(b.prod.get(w)) === false) : null;
    oy_new.push({ brand: b.name, first_week: first, first_rank, best_rank: Math.min(...ws.map(w => b.weeks.get(w))),
      latest_rank: b.weeks.get(oyLatest) ?? null, weeks_in: ws.length, top30: first_rank <= 30, sale_entry, full_price_stay,
      naver_url: `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(b.name)}` });
  }
  oy_new.sort((a, b) => b.first_week.localeCompare(a.first_week) || a.first_rank - b.first_rank);
}

const REPORT = {
  category: S.category_name, run_date, period: { from: periodFor(run_date).last_week_start, to: periodFor(run_date).last_week_end },
  window: { from, to: run_date, weeks: WINDOW_WEEKS, runs: windowRuns },
  top, tally, recent, big, oy_new, oy_ref_week: oyLatest,
  other_reports: runDates.slice(-8).map(rd => ({ run_date: rd, url: base ? `${base}/report?run_date=${rd}` : '' })),
  approve_url: base ? `${base}/approve` : '', // 리포트 화면의 승인 / 보류 / 탈락 버튼이 보내는 곳
};

// 화면: 지민님 card/report.html (12/14). build.py가 아래 빈 문자열을 그 파일 내용으로 바꾼다(n8n/README.md "리포트 데이터").
//   window.REPORT를 화면 스크립트 앞에 넣으면 예시 데이터 대신 실제 데이터로 그려짐. 비어 있으면(로컬 테스트) 아래 임시 화면
const REPORT_HTML = ''; // @report_html
if (REPORT_HTML) {
  const data = `<script>window.REPORT = ${JSON.stringify(REPORT).replace(/</g, '\\u003c')};</script>\n`;
  const at = REPORT_HTML.indexOf('<script>');
  return [{ json: { status: 200, html: at >= 0 ? REPORT_HTML.slice(0, at) + data + REPORT_HTML.slice(at) : REPORT_HTML.replace('</body>', data + '</body>') } }];
}

// ── 임시 화면 (card/report.html이 없을 때만: 로컬 테스트) ──
const fx = x => x == null ? '-' : `×${Number(x).toFixed(1)}`;
const ARROW = { up: '↗', down: '↘', flat: '→', new: '·' };
const badge = d => d ? `<span style="padding:1px 8px;border-radius:10px;background:${d === '승인' ? '#e6f4ea' : d === '탈락' ? '#fce8e6' : '#f1f3f4'}">${esc(d)}</span>` : '<span style="color:#999">미정</span>';
const th = 'style="text-align:left;padding:6px 8px;border-bottom:2px solid #ddd;font-weight:600"';
const td = 'style="padding:8px;border-bottom:1px solid #eee;vertical-align:top"';
const body = `
<p style="color:#666;margin:0">${esc(S.category_name)} · ${esc(REPORT.period.from)} ~ ${esc(REPORT.period.to)} 기준</p>
<h1 style="margin:4px 0 16px">얼리버드 주간 리포트 · ${esc(run_date)}</h1>
<h2 style="margin-bottom:4px">이번 주 Top${top.length}</h2>
<p style="color:#555;margin-top:0">MD 결정: 승인 ${tally.승인} · 보류 ${tally.보류} · 탈락 ${tally.탈락} · 미정 ${tally.미정}</p>
<table style="width:100%;border-collapse:collapse">
<tr><th ${th}>#</th><th ${th}>브랜드</th><th ${th}>숫자</th><th ${th}>결정</th></tr>
${top.map(t => `<tr><td ${td}>${t.rank ?? ''}</td>
<td ${td}><a href="${esc(t.card_url)}" style="font-weight:600;color:#2563eb">${esc(t.brand)}</a> · ${esc(t.verdict || '판정 없음')}<br><span style="color:#444">${esc(t.one_line)}</span>${t.risks.length ? `<br><span style="color:#b45309">⚠️ ${t.risks.map(esc).join(' · ')}</span>` : ''}${t.previous_decision ? `<br><small style="color:#888">지난 결정: ${esc(t.previous_decision.decision)} (${esc(t.previous_decision.run_date)})</small>` : ''}</td>
<td ${td}>언급 ${fx(t.G)}<br>검색 ${fx(t.S)}<br><small>4주 영상 ${t.mentions_4w ?? '-'}개</small></td>
<td ${td}>${badge(t.decision)}</td></tr>`).join('')}
</table>
<h2 style="margin:28px 0 4px">최근 ${WINDOW_WEEKS}주 들어온 브랜드</h2>
<p style="color:#555;margin-top:0">${esc(from)} ~ ${esc(run_date)} · 실행 ${windowRuns.length}번 · 흐름은 최근 4주 언급 수</p>
<table style="width:100%;border-collapse:collapse">
<tr><th ${th}>브랜드</th><th ${th}>처음 든 주</th><th ${th}>Top5</th><th ${th}>흐름</th><th ${th}>마지막 결정</th></tr>
${recent.map(r => `<tr><td ${td}><a href="${esc(r.card_url)}" style="color:#2563eb">${esc(r.brand)}</a>${r.in_this_week ? ' <small style="color:#1a7f37">이번 주</small>' : ''}${r.last_risks.includes('반짝 의심') ? ' ⚠️' : ''}</td>
<td ${td}>${esc(r.first_in)}</td><td ${td}>${r.times_in_top}번</td>
<td ${td} title="${esc(r.series.map(p => `${p.run_date}: ${p.mentions_4w ?? '-'}`).join(', '))}">${ARROW[r.trend]} <small style="color:#888">${r.series.map(p => p.mentions_4w ?? '-').join(' · ')}</small></td>
<td ${td}>${r.last_decision ? badge(r.last_decision.decision) : badge('')}</td></tr>`).join('')}
</table>
<h2 style="margin:28px 0 4px">이미 큰 브랜드 (참고)</h2>
<p style="color:#555;margin-top:0">이번 주 후보였지만 이미 뜬 브랜드라 Top에서 뺐어요. 올영 페이셜팩 Top100에 꾸준히 있거나, YouTube 언급이 아주 많은 브랜드예요.</p>
${big.length ? `<table style="width:100%;border-collapse:collapse">
<tr><th ${th}>브랜드</th><th ${th}>이유</th><th ${th}>숫자</th></tr>
${big.map(b => `<tr><td ${td}>⚠️ <a href="${esc(b.naver_url)}" target="_blank" rel="noopener" style="color:#2563eb">${esc(b.brand)}</a></td><td ${td}>${esc(b.reason)}</td><td ${td}>${b.skipped ? '<small style="color:#6b7280">올영 상위권이라 재수집 안 함</small>' : b.G == null ? '-' : `언급 ${fx(b.G)}<br>검색 ${fx(b.S)}`}</td></tr>`).join('')}
</table>` : '<p style="color:#888">이번 주에는 없어요.</p>'}
<h2 style="margin:28px 0 4px">올영 신규 진입 (최근 ${OY_NEW}주)</h2>
<p style="color:#555;margin-top:0">올영 페이셜팩 Top100에 처음 들어온 지 ${OY_NEW}주 안인 브랜드예요${oyLatest ? ` (${esc(oyLatest)} 주 랭킹 기준)` : ''}. 30위 안으로 바로 들어오면 '바로 상위권', 정가(가장 자주 나온 판매가)보다 10% 넘게 싸게 처음 들어왔으면 '세일 주 진입'으로 표시해요(가격 기록이 1주뿐이면 '확인 중'). 세일 주 진입이면 그 뒤 정가인 주에도 Top100에 남았는지 같이 봐 주세요.</p>
${oy_new.length ? `<table style="width:100%;border-collapse:collapse">
<tr><th ${th}>브랜드</th><th ${th}>처음 든 주</th><th ${th}>첫 순위</th><th ${th}>최고</th><th ${th}>지금</th></tr>
${oy_new.map(o => `<tr><td ${td}><a href="${esc(o.naver_url)}" target="_blank" rel="noopener" style="color:#2563eb">${esc(o.brand)}</a>${o.top30 ? ' <span style="padding:1px 8px;border-radius:10px;background:#fff4e5;color:#b45309">바로 상위권</span>' : ''}${o.sale_entry === null ? ' <small style="color:#888">세일 여부 확인 중</small>' : ''}${o.sale_entry ? ` <span style="padding:1px 8px;border-radius:10px;background:#f1f3f4;color:#555">세일 주 진입</span> <small style="color:#888">${o.full_price_stay ? '정가에도 Top100 유지' : '정가 주 기록 없음'}</small>` : ''}</td><td ${td}>${esc(o.first_week)}</td><td ${td}>${o.first_rank}위</td><td ${td}>${o.best_rank}위</td><td ${td}>${o.latest_rank == null ? '빠짐' : `${o.latest_rank}위`}</td></tr>`).join('')}
</table>` : `<p style="color:#888">${oyLatest ? '최근 8주에 새로 들어온 브랜드가 없어요.' : 'oy_ranking 탭이 비어 있어요.'}</p>`}
${REPORT.other_reports.length > 1 ? `<p style="margin-top:24px;color:#666">다른 주: ${REPORT.other_reports.map(o => o.run_date === run_date ? `<b>${esc(o.run_date)}</b>` : `<a href="${esc(o.url)}">${esc(o.run_date)}</a>`).join(' · ')}</p>` : ''}
<script>window.REPORT = ${JSON.stringify(REPORT).replace(/</g, '\\u003c')};</script>`;
return page(`얼리버드 리포트 ${run_date}`, body);
