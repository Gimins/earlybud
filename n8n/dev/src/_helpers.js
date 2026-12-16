// ── 공통 도구 (여러 Code 노드에 같은 내용이 들어 있음. 고치면 build로 한꺼번에 반영) ──
const _d = s => new Date(s + 'T00:00:00Z');
const _fmt = x => x.toISOString().slice(0, 10);
const addDays = (s, n) => _fmt(new Date(_d(s).getTime() + n * 864e5));
// run_date 기준 기간. "지난주" = run_date 직전의 월~일, 16주 = 지난주를 포함해 거슬러 올라간 월요일 16개
function periodFor(runDate) {
  const dow = _d(runDate).getUTCDay();
  const thisMonday = addDays(runDate, -((dow + 6) % 7));
  const last_week_start = addDays(thisMonday, -7);
  const last_week_end = addDays(thisMonday, -1);
  const weeks = [];
  for (let k = 15; k >= 0; k--) weeks.push(addDays(last_week_start, -7 * k));
  return {
    run_date: runDate, last_week_start, last_week_end, weeks,
    recent4: weeks.slice(12), prior12: weeks.slice(0, 12),
    start_date: weeks[0], end_date: last_week_end,
    posts_from: weeks[12], posts_to: last_week_end,
  };
}
// 브랜드 비교용 키: 대소문자·공백·기호 무시
const keyOf = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-_.·・'’"(){}\[\]!?,&+™®/]/g, '');
// 날짜 정리: 20261120 / 2026-11-20 / ISO(UTC) → YYYY-MM-DD (한국 날짜)
const toDate = v => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  return isNaN(t) ? '' : _fmt(new Date(t + 9 * 3600e3));
};
// 웹에서 온 글 정리: 태그·엔티티 제거, 꺾쇠·백틱 제거(구분자 탈출 방지), 공백 정리
const clean = s => String(s ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;|&gt;/g, ' ').replace(/&amp;/g, '&')
  .replace(/[<>`]/g, ' ')
  .replace(/\s+/g, ' ').trim();
const truthy = v => v === true || /^(true|1|yes|y|o)$/i.test(String(v ?? '').trim());
const num = (v, d = null) => {
  if (v === '' || v == null) return d;
  const n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? d : n;
};
const list = v => String(v ?? '').split(/[,\n]/).map(s => s.trim()).filter(Boolean);
const kstNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace('Z', '+09:00');
// MD 결정 이름 (12/13 지민 SPEC 6장): 승인 / 보류 / 탈락. 예전 기록은 화면에서 관심 → 승인, 제외 → 탈락으로 보임(card/report.html LEGACY와 같음).
//   점수(④)는 예전 '제외' 기록만 다음 주에서 뺌. 탈락은 기록만 (s4_score.js는 원래 값 '제외'를 봄)
const DECISIONS = ['승인', '보류', '탈락'];
const normDecision = d => ({ 관심: '승인', 제외: '탈락' })[String(d ?? '').trim()] || String(d ?? '').trim();
const round2 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 100) / 100;
// 카드 데이터 (n8n/README.md "카드 데이터"): 카드 화면(c_card.js)과 리포트(r_report.js, Top5에 미리 넣음)가 같이 씀.
//   v = 그 브랜드·run_date의 verdicts 행, weekly·approvals·cands = 탭 전체 행(json), S = 설정
function cardData(v, run_date, weekly, approvals, cands, S) {
  const bk = keyOf(v.brand);
  const P = periodFor(run_date);
  const series = { youtube: P.weeks.map(() => 0), datalab: P.weeks.map(() => null) };
  for (const r of weekly) {
    if (!r.brand || keyOf(r.brand) !== bk) continue;
    const wi = P.weeks.indexOf(toDate(r.week_start));
    if (wi < 0) continue;
    const val = num(r.value, 0);
    if (r.source === 'youtube' && r.metric === 'mentions') series.youtube[wi] += val;
    if (r.source === 'naver_datalab' && r.metric === 'search_index') series.datalab[wi] = (series.datalab[wi] || 0) + val;
  }
  const appr = approvals.filter(r => r.brand && keyOf(r.brand) === bk)
    .map(r => ({ run_date: toDate(r.run_date), decision: normDecision(r.decision), memo: r.memo, who: r.who, decided_at: r.decided_at }))
    .sort((a, b) => a.run_date.localeCompare(b.run_date) || String(a.decided_at).localeCompare(String(b.decided_at)));
  const decisions = appr.filter(r => r.run_date === run_date).map(({ run_date: _, ...r }) => r); // 이번 주
  const past_decisions = appr.filter(r => r.run_date && r.run_date < run_date);                 // 지난주까지
  // 상품 링크 (SPEC 6장): 네이버 통합검색(메인, 가격비교·스마트스토어가 보임) · 올리브영 검색(보조, 결과가 있으면 이미 입점)
  const cand = cands.filter(r => r.brand && keyOf(r.brand) === bk && toDate(r.run_date) && toDate(r.run_date) <= run_date)
    .sort((a, b) => toDate(a.run_date).localeCompare(toDate(b.run_date))).pop();
  const product = cand ? String(cand.product || '').trim().slice(0, 60) : '';
  let reasons = [];
  try { reasons = JSON.parse(v.reasons_json || '[]'); } catch (e) { reasons = []; }
  return {
    brand: v.brand, run_date, verdict: v.verdict || '', one_line: v.one_line || '',
    numbers: { G: num(v.G), S: num(v.S), mentions_4w: num(v.mentions_4w) },
    weeks: P.weeks, series,
    reasons, risks: String(v.risks || '').split(',').map(s => s.trim()).filter(Boolean),
    past_pattern: S.past_pattern_line || '',
    status: v.status || '',
    product,
    product_links: {
      naver: `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent([v.brand, product].filter(Boolean).join(' '))}`,
      oliveyoung: `https://www.oliveyoung.co.kr/store/search/getSearchMain.do?query=${encodeURIComponent(v.brand)}`,
    },
    decisions, past_decisions,
    approve_url: `${S.webhook_base_url}/approve`,
    report_url: `${S.webhook_base_url}/report?run_date=${run_date}`,
  };
}
// ── 공통 도구 끝 ──
