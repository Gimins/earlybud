#!/usr/bin/env node
// 로컬 수집기 (담당: 여은) — n8n 없이 ①·③을 실제 API로 돌려 CSV로 저장한다. n8n 노드와 같은 코드를 쓴다.
//
//   node collect/run_local.js backtest --brands 메노킨          # SPEC 7장 백테스트 weekly → collect/out/weekly_backtest.csv
//   node collect/run_local.js brands --brands "메노킨,리터니티" --run-date 2026-12-07   # 라이브 16주 weekly·links
//   node collect/run_local.js category --run-date 2026-12-07   # ① 카테고리 4주 posts
//   node collect/run_local.js oy --run-date 2026-12-07          # 올영 페이셜팩 주간 랭킹 (지난주·그 전 주) → collect/out/oy_ranking.csv
//   node collect/run_local.js oy --from 2026-03-09 --to 2026-11-23   # 지난 주들 한꺼번에 (받은 주는 out/oy_cache에 저장해 다시 안 받음)
//   --dry : API를 부르지 않고 요청 수·YouTube 할당량 추정만
//   --sources youtube | naver : 그 소스만 부름 (네이버 키가 없을 때 YouTube 먼저, 나중에 naver만 → 같은 CSV에 합쳐짐)
//
// 키: collect/.env (collect/env.example 복사해서 채우기). 결과: collect/out/ (git에 안 올라감)
// 백테스트 점수: node score/backtest_local.js --weekly collect/out/weekly_backtest.csv --brands 메노킨
const fs = require('fs');
const path = require('path');
const E = require('./lib/engine');

const args = process.argv.slice(2);
const cmd = args[0];
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const flag = k => args.includes(k);
const SOURCES = (opt('--sources') || 'youtube,naver').split(',').map(x => x.trim()).filter(Boolean);
const OUT = path.resolve(opt('--out') || path.join(__dirname, 'out'));

if (!['backtest', 'brands', 'category', 'oy'].includes(cmd)) {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 14).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(1);
}

// settings: n8n/samples/settings.csv 값 + 명령줄로 바꾼 값 (n8n에서는 시트의 settings 탭)
const settingsRows = E.parseCSV(fs.readFileSync(path.join(E.ROOT, 'n8n', 'samples', 'settings.csv'), 'utf8'))
  .filter(r => r.key !== 'run_date' && r.key !== 'backtest_brands');
settingsRows.push({ key: 'run_date', value: opt('--run-date') || '' });
if (opt('--brands')) settingsRows.push({ key: 'backtest_brands', value: opt('--brands') });
if (opt('--queries')) settingsRows.push({ key: 'category_queries', value: opt('--queries') });
const ctx = E.runTeam('settings.js', { '상수': [{ sheet_id: 'LOCAL' }] }, settingsRows)[0];

const { COLLECT } = E;
function estimate(inputs) {
  let windows = 0, brands = 0;
  for (const inp of inputs) {
    brands += inp.brands.length;
    // 검색어 변형마다 따로 검색 (브랜드명 + search_terms, 중복 제외)
    for (const b of inp.brands) {
      const n = new Set([b.brand, ...(b.search_terms || [])].map(s => String(s).trim()).filter(Boolean)).size;
      windows += n * Math.ceil(inp.weeks.length / COLLECT.yt_window_weeks);
    }
  }
  if (inputs.some(i => i.mode !== 'backtest')) windows = Math.min(windows, Math.floor(COLLECT.yt_live_budget_units / 100));
  return `브랜드 ${brands}개 · YouTube 검색 ${windows}번(기간 조각 × 검색어) × 최대 10페이지 → 적어도 ${windows * 100}유닛, 최대 ${windows * 1000 + 50}유닛 (하루 10,000) · 데이터랩 ${brands}번`;
}

function report(results, http) {
  for (const r of results) {
    console.log(`  ${r.status === 'ok' ? '✓' : '✗'} ${r.brand}: weekly ${r.weekly_rows}행, links ${r.link_rows}행, ` +
      `YouTube 찾은 영상 ${r.yt_found} → 브랜드 일치 ${r.yt_matched}` + (r.failed_sources ? `  [실패: ${r.failed_sources}]` : ''));
    for (const e of r.errors || []) console.log(`      - ${e}`);
  }
  if (http.usage) console.log(`  사용량: YouTube ${http.usage.youtube_units}유닛 · 네이버 검색 ${http.usage.naver_search}회 · 데이터랩 ${http.usage.datalab}회`);
}

(async () => {
  if (cmd === 'backtest') {
    const targets = E.runTeam('d_targets.js', { '설정 정리': [ctx] });
    if (!targets.length) throw new Error('대상 브랜드가 없어요. --brands 이름을 SPEC 7장 표와 같게 (바이오던스, 메노킨, 리터니티, 샤르드)');
    console.log(`백테스트 수집: ${targets.map(t => `${t.brand}(${t.weeks[0]}~${t.end_date}, ${t.weeks.length}주)`).join(', ')}`);
    console.log('  ' + estimate(targets));
    if (flag('--dry')) return;
    const http = E.realHttp(SOURCES);
    const file = path.join(OUT, 'weekly_backtest.csv');
    for (const t of targets) {
      const { results, weekly } = await E.collectBrands(t, http);
      report(results, {});
      const n = E.upsertCSV(file, weekly, E.WEEKLY_COLS, 'key');
      console.log(`  → ${path.relative(E.ROOT, file)} (${n}행)`);
    }
    report([], http);
    console.log(`\n다음: node score/backtest_local.js --weekly ${path.relative(E.ROOT, file)} --brands ${targets.map(t => t.brand).join(',')}`);
  }

  if (cmd === 'brands') {
    const names = (opt('--brands') || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!names.length) throw new Error('--brands "메노킨,리터니티" 처럼 브랜드를 주세요 (검색어 변형은 "메노킨=MENOKIN|메노킨 버블팩")');
    const brands = names.map(s => { const [b, t] = s.split('='); return { brand: b.trim(), search_terms: (t || '').split('|').map(x => x.trim()).filter(Boolean) }; });
    const inp = { sheet_id: 'LOCAL', mode: 'live', run_date: ctx.run_date, start_date: ctx.period.start_date,
      end_date: ctx.period.end_date, weeks: ctx.period.weeks, brands };
    console.log(`라이브 재수집 (run_date ${ctx.run_date}, ${inp.start_date}~${inp.end_date})`);
    console.log('  ' + estimate([inp]));
    if (flag('--dry')) return;
    const http = E.realHttp(SOURCES);
    const { results, weekly, links } = await E.collectBrands(inp, http);
    report(results, http);
    console.log(`  → collect/out/weekly_live.csv (${E.upsertCSV(path.join(OUT, 'weekly_live.csv'), weekly, E.WEEKLY_COLS, 'key')}행)`);
    console.log(`  → collect/out/links.csv (${E.upsertCSV(path.join(OUT, 'links.csv'), links, E.LINK_COLS, 'url')}행)`);
  }

  if (cmd === 'oy') {
    const weeks = [];
    if (opt('--from')) for (let d = opt('--from'); d <= (opt('--to') || opt('--from')); d = new Date(Date.parse(d + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10)) weeks.push(d);
    const c = { ...ctx, oy_weeks: weeks };
    console.log(`올영 랭킹 (${weeks.length ? `${weeks[0]}~${weeks[weeks.length - 1]}, ${weeks.length}주` : `run_date ${ctx.run_date}의 지난 ${COLLECT.oy_weeks_back}주`})`);
    if (flag('--dry')) return;
    const http = E.realHttp([]);
    const { rows, missing } = await E.collectOy(c, http, { cacheDir: path.join(OUT, 'oy_cache') });
    const n = E.upsertCSV(path.join(OUT, 'oy_ranking.csv'), rows, E.OY_COLS, 'key');
    const got = [...new Set(rows.map(r => r.week_start))];
    console.log(`  받은 주 ${got.length}개 (${got.length ? got[0] + '~' + got[got.length - 1] : '-'}), 행 ${rows.length}개 · 새로 요청한 페이지 ${http.usage.oy_pages || 0}개`);
    if (missing.length) console.log(`  아직 없거나 못 받은 주: ${missing.join(', ')}`);
    console.log(`  → collect/out/oy_ranking.csv (${n}행)`);
  }

  if (cmd === 'category') {
    const q = ctx.settings.category_queries;
    console.log(`카테고리 수집 (${ctx.period.posts_from}~${ctx.period.posts_to}): ${q.join(', ')}`);
    console.log(`  YouTube 검색 ${q.length}번 × 최대 4페이지 → 최대 ${q.length * 400}유닛 · 네이버 검색 ${q.length * 6}회`);
    if (flag('--dry')) return;
    const http = E.realHttp(SOURCES);
    const { posts, summary } = await E.collectCategory(ctx, http);
    console.log(`  ${summary.status}: 글 ${summary.posts}개`, summary.by_source, summary.errors.length ? summary.errors : '');
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'posts.csv'), E.toCSV(posts, E.POST_COLS));
    console.log(`  → collect/out/posts.csv`);
    report([], http);
  }
})().catch(e => { console.error('✗ ' + e.message); process.exit(1); });
