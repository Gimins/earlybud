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
// ── 공통 도구 끝 ──
