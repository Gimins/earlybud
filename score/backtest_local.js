#!/usr/bin/env node
// 얼리버드 백테스트 — n8n 없이 로컬에서 돌리기 (담당: 은지)
//
// n8n WF-D와 "같은 코드"로 계산합니다. n8n/dev/src 의 settings.js · d_targets.js · s4_score.js · d_lead.js를
// 그대로 불러와 실행하므로, 여기서 나온 숫자와 n8n에서 나온 숫자가 다를 수 없습니다.
//
// 사용법
//   node score/backtest_local.js --weekly weekly.csv              # weekly 탭을 CSV로 내려받은 파일
//   node score/backtest_local.js --weekly weekly.csv --brands 메노킨
//   node score/backtest_local.js --demo                            # 가짜 데이터로 동작만 확인
//   옵션: --out score/results  --min 5  --g 2
//
// 입력 CSV: SPEC [3] 형식 (brand, week_start, source, metric, value, ...). 헤더 이름으로 읽습니다.
// 출력 (--out 폴더): backtest_summary.csv, backtest_series.csv, backtest_report.md, backtest_chart.html

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'n8n', 'dev', 'src');
const J = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const HELP = J('_helpers.js');
const { addDays, keyOf } = new Function(HELP + '\nreturn { addDays, keyOf };')();

// ── n8n Code 노드 실행 흉내 ($input / $('노드')) — n8n/dev/test.js와 같은 방식
function run(file, nodes, input) {
  const wrap = items => ({ all: () => items.map(j => ({ json: j })), first: () => ({ json: items[0] }) });
  const $ = name => { if (!(name in nodes)) throw new Error(`없는 노드: ${name}`); return wrap(nodes[name]); };
  const fn = new Function('$', '$input', HELP + '\n' + J(file));
  return fn($, wrap(input || [])).map(o => o.json);
}

// ── 인자
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const flag = k => args.includes(k);
const OUT = path.resolve(opt('--out') || path.join(__dirname, 'results'));
const settingsRows = [{ key: 'run_date', value: '2026-12-07' }];
if (opt('--min')) settingsRows.push({ key: 'min_mentions_4w', value: opt('--min') });
if (opt('--g')) settingsRows.push({ key: 'backtest_g', value: opt('--g') });
if (opt('--brands')) settingsRows.push({ key: 'backtest_brands', value: opt('--brands') });

// ── CSV
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const [h, ...body] = rows.filter(r => r.some(x => x !== ''));
  return body.map(r => Object.fromEntries(h.map((k, i) => [k.trim(), (r[i] ?? '').trim()])));
}
const toCSV = (rows, cols) => [cols.join(','), ...rows.map(r => cols.map(c => {
  const v = r[c] == null ? '' : String(r[c]); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}).join(','))].join('\n') + '\n';

// ── 설정과 대상
const ctx = run('settings.js', { '상수': [{ sheet_id: 'LOCAL' }] }, settingsRows)[0];
const targets = run('d_targets.js', { '설정 정리': [ctx] }, []);
if (!targets.length) { console.error('대상 브랜드가 없습니다. --brands 이름을 SPEC 7장 표와 같게 쓰세요.'); process.exit(1); }

// ── weekly 데이터
let weekly;
if (flag('--demo')) {
  // 가짜 데이터: 결과 시점 10주 전부터 언급·검색이 오름 (샤르드는 언급만 튀고 검색은 그대로)
  weekly = [];
  for (const t of targets) {
    const boomFrom = t.outcome_week ? addDays(t.outcome_week, -70) : addDays(t.end_date, -60);
    for (const w of t.weeks) {
      const boom = w >= boomFrom;
      weekly.push({ brand: t.brand, week_start: w, source: 'youtube', metric: 'mentions', value: boom ? 9 : 2 });
      weekly.push({ brand: t.brand, week_start: w, source: 'naver_datalab', metric: 'search_index', value: boom && t.outcome_week ? 55 : 12 });
    }
  }
  console.log('※ --demo: 가짜 데이터로 계산합니다. 결과를 발표에 쓰지 마세요.\n');
} else {
  const f = opt('--weekly');
  if (!f) { console.error('사용법: node score/backtest_local.js --weekly weekly.csv  (또는 --demo)'); process.exit(1); }
  weekly = parseCSV(fs.readFileSync(f, 'utf8'));
}

// ── 쇼핑 클릭 상승 주 (보조 기준, score/data)
const shop = {};
const shopFile = path.join(__dirname, 'data', 'shopping_click_rise.csv');
if (fs.existsSync(shopFile)) for (const r of parseCSV(fs.readFileSync(shopFile, 'utf8'))) shop[keyOf(r.brand)] = r;
const wkDiff = (a, b) => (a && b) ? Math.round((Date.parse(a) - Date.parse(b)) / (7 * 864e5)) : null;

// ── 계산: 브랜드마다 s4_score(백테스트 모드) → d_lead
const allScores = [];
for (const t of targets) {
  const rows = weekly.filter(r => keyOf(r.brand) === keyOf(t.brand));
  if (!rows.length) { console.warn(`! ${t.brand}: weekly 데이터 없음 — 건너뜀`); continue; }
  const sc = run('s4_score.js', { '받기': [t], 'weekly 읽기': rows, 'approvals 읽기': [] }, []);
  allScores.push(...sc);
}
const leads = run('d_lead.js', { '백테스트 대상': targets }, allScores)
  .filter(l => l.weeks_scored > 0)
  .map(l => {
    const s = shop[keyOf(l.brand)] || {};
    return { ...l, shopping_rise_week: s.shopping_rise_week || '', weeks_vs_shopping: wkDiff(s.shopping_rise_week, l.capture_week) };
  });

// ── 출력
fs.mkdirSync(OUT, { recursive: true });
const sumCols = ['brand', 'kind', 'outcome_week', 'capture_week', 'weeks_ahead', 'censored', 'capture_week_2w', 'weeks_ahead_2w', 'shopping_rise_week', 'weeks_vs_shopping', 'verdict', 'weeks_scored', 'flash_weeks'];
fs.writeFileSync(path.join(OUT, 'backtest_summary.csv'), toCSV(leads, sumCols));
const ser = leads.flatMap(l => l.series.map(s => ({ brand: l.brand, ...s })));
fs.writeFileSync(path.join(OUT, 'backtest_series.csv'), toCSV(ser, ['brand', 'week', 'G', 'S', 'mentions_4w', 'search_spike', 'search_vs_peak', 'flash_suspect', 'capture']));

const S = ctx.settings;
const md = [
  `# 얼리버드 백테스트 결과${flag('--demo') ? ' (가짜 데이터 — 발표용 아님)' : ''}`, '',
  `포착 기준: 최근 4주 YouTube 언급 ${S.min_mentions_4w}건 이상 · G ≥ ${S.backtest_g} · S > 1 · 반짝 의심 아님(검색 급등 ${S.flash_spike_s}배 미만, 16주 정점 대비 ${S.flash_peak_ratio} 이상) 인 첫 주 (SPEC 7장)`, '',
  '| 브랜드 | 구분 | 올리브영 Top3 | 포착 주 | N주 먼저 | 2주 연속 기준 | 쇼핑 클릭 상승 | 쇼핑 클릭 대비 | 판정 |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ...leads.map(l => `| ${l.brand} | ${l.kind} | ${l.outcome_week || '—'} | ${l.capture_week || '—'} | ${l.weeks_ahead ?? '—'}${l.censored ? ' 이상' : ''} | ${l.weeks_ahead_2w ?? '—'} | ${l.shopping_rise_week || '—'} | ${l.weeks_vs_shopping == null ? '—' : (l.weeks_vs_shopping >= 0 ? `${l.weeks_vs_shopping}주 먼저` : `${-l.weeks_vs_shopping}주 늦게`)} | ${l.verdict} |`),
  '', '읽는 법',
  '- N주 먼저 = 올리브영 페이셜팩 Top3 첫 진입 주 − 포착 주. "이상"은 첫 평가 주에 이미 포착돼 실제로는 더 일찍 잡혔을 수 있다는 뜻.',
  '- 2주 연속 기준 = 포착 조건을 2주 연속 넘은 첫 주로 다시 잰 값 (한 주만 튄 신호에 흔들리는지 확인).',
  '- 쇼핑 클릭 대비 = 네이버 쇼핑인사이트 클릭이 본격적으로 오른 주(score/data) − 포착 주. 보조 기준.',
  '- 반짝 브랜드는 결과 시점이 없으므로 "포착 조건에 걸리지 않았는가"로 평가.',
  '- 반짝 의심 = 최근 8주 안 어느 4주 평균 검색이 앞 8주 평균의 flash_spike_s배 이상(급등) 또는 지난주 검색이 16주 최고치의 flash_peak_ratio 미만(정점 지남). 라이브에선 경고로만 표시하고, 백테스트에선 포착으로 세지 않음. flash_weeks = 반짝 의심이 붙은 평가 주 수.', '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'backtest_report.md'), md);

// HTML 차트: 브랜드별 G·S 선 + 포착/Top3/쇼핑 클릭 상승 세로선
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function chart(l) {
  const W = 760, H = 230, P = { l: 40, r: 16, t: 26, b: 34 };
  const pts = l.series; if (!pts.length) return '';
  const weeks = pts.map(p => p.week);
  const all = pts.flatMap(p => [p.G, p.S]).filter(v => v != null);
  const ymax = Math.max(S.backtest_g * 1.3, ...all) * 1.05;
  const x = w => { const i = weeks.indexOf(w); return i < 0 ? null : P.l + i * (W - P.l - P.r) / Math.max(1, weeks.length - 1); };
  const xAny = w => { if (!w) return null; const d = Date.parse(w); const a = Date.parse(weeks[0]), b = Date.parse(weeks[weeks.length - 1]); if (d < a || d > b) return null; return P.l + (d - a) / (b - a || 1) * (W - P.l - P.r); };
  const y = v => P.t + (H - P.t - P.b) * (1 - v / ymax);
  const line = (k, c, dash) => `<path d="${pts.map((p, i) => p[k] == null ? '' : `${i && pts[i - 1][k] != null ? 'L' : 'M'}${x(p.week).toFixed(1)} ${y(p[k]).toFixed(1)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.2" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const vline = (w, c, label, dy) => { const xx = xAny(w); return xx == null ? '' : `<line x1="${xx}" x2="${xx}" y1="${P.t}" y2="${H - P.b}" stroke="${c}" stroke-width="1.5"/><text x="${xx + 4}" y="${P.t + 12 + dy}" font-size="11" fill="${c}" font-weight="700">${esc(label)}</text>`; };
  const ticks = weeks.filter((_, i) => i % Math.ceil(weeks.length / 8) === 0).map(w => `<text x="${x(w)}" y="${H - 12}" font-size="10.5" fill="#8f8889" text-anchor="middle">${w.slice(2, 7)}</text>`).join('');
  return `<section><h2>${esc(l.brand)} <small>${esc(l.kind)} · ${esc(l.verdict)}</small></h2>
<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(l.brand)} 주간 G·S">
<line x1="${P.l}" x2="${W - P.r}" y1="${y(S.backtest_g)}" y2="${y(S.backtest_g)}" stroke="#c2305f" stroke-dasharray="2 4"/><text x="${P.l + 2}" y="${y(S.backtest_g) - 4}" font-size="10.5" fill="#c2305f">G = ${S.backtest_g}</text>
<line x1="${P.l}" x2="${W - P.r}" y1="${y(1)}" y2="${y(1)}" stroke="#bbb" stroke-dasharray="2 4"/><text x="${P.l + 2}" y="${y(1) - 4}" font-size="10.5" fill="#999">1</text>
${line('G', '#c2305f')}${line('S', '#1f6e72', true)}
${vline(l.capture_week, '#2e7a4f', '포착', 0)}${vline(l.outcome_week, '#1d1b1c', '올리브영 Top3', 14)}${vline(l.shopping_rise_week, '#a8711a', '쇼핑 클릭 상승', 28)}
${ticks}</svg></section>`;
}
const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>얼리버드 백테스트</title>
<style>body{font-family:-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;max-width:820px;margin:30px auto;padding:0 16px;color:#1d1b1c}h1{font-size:22px}h2{font-size:16px;margin:26px 0 4px}h2 small{color:#8f8889;font-weight:500;margin-left:6px}.lg span{margin-right:14px;font-size:13px;font-weight:600}.warn{background:#f8ecd6;padding:8px 12px;border-radius:8px}</style></head><body>
<h1>얼리버드 백테스트 — 주간 G·S와 포착 시점</h1>
${flag('--demo') ? '<p class="warn">가짜 데이터(--demo) 결과입니다. 발표에 쓰지 마세요.</p>' : ''}
<p class="lg"><span style="color:#c2305f">━ G (YouTube 언급 성장)</span><span style="color:#1f6e72">┅ S (검색 성장)</span><span style="color:#2e7a4f">│ 포착</span><span>│ 올리브영 Top3</span><span style="color:#a8711a">│ 쇼핑 클릭 상승</span></p>
<p style="font-size:13px;color:#55504f">포착 기준: 최근 4주 언급 ${S.min_mentions_4w}건 이상 · G ≥ ${S.backtest_g} · S &gt; 1 · 반짝 의심 아님 인 첫 주</p>
${leads.map(chart).join('\n')}</body></html>`;
fs.writeFileSync(path.join(OUT, 'backtest_chart.html'), html);

console.log(md);
console.log(`결과 파일: ${path.relative(process.cwd(), OUT)}/ (summary·series CSV, report.md, chart.html)`);
