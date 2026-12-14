// n8n 없이 ①·③을 돌리는 작은 엔진 (담당: 여은)
// collect/build.py가 n8n 노드에 넣는 것과 **같은 코드**(_helpers.js + _collect.js + 노드 파일)를
// 같은 순서로 실행하고, HTTP Request 노드가 하는 일(페이지 넘기기, 실패를 { error }로 넘기기, pairedItem)을 흉내 낸다.
// http는 바꿔 끼울 수 있다: 실제 API(realHttp) 또는 테스트용 가짜(test_collect.js).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const TEAM_SRC = path.join(ROOT, 'n8n', 'dev', 'src');
const MY_SRC = path.join(ROOT, 'collect', 'src');
const HELP = fs.readFileSync(path.join(TEAM_SRC, '_helpers.js'), 'utf8');
const COLLECT = fs.readFileSync(path.join(MY_SRC, '_collect.js'), 'utf8');
const { COLLECT: COLLECT_SETTINGS } = new Function(HELP + '\n' + COLLECT + '\nreturn { COLLECT };')();
const srcOf = f => fs.readFileSync(fs.existsSync(path.join(MY_SRC, f)) ? path.join(MY_SRC, f) : path.join(TEAM_SRC, f), 'utf8');

// item = { json, pairedItem? }
const wrap = items => ({ all: () => items, first: () => items[0] });
function runCode(file, nodes, input = [], { collect = true } = {}) {
  const $ = name => { if (!(name in nodes)) throw new Error(`실행 안 된 노드: ${name}`); return wrap(nodes[name]); };
  const fn = new Function('$', '$input', HELP + '\n' + (collect ? COLLECT + '\n' : '') + srcOf(file));
  const out = fn($, wrap(input));
  if (!Array.isArray(out)) throw new Error(`${file}: 배열을 돌려줘야 함`);
  return out.map((o, i) => ({ json: o.json, pairedItem: o.pairedItem ?? { item: i } }));
}
const J = items => items.map(i => i.json);
const asItems = arr => arr.map((json, i) => ({ json, pairedItem: { item: i } }));

// HTTP Request 노드 흉내: 요청 item마다 call(json) → 응답 body. 실패는 { error } (onError: continueRegularOutput)
// pages: 숫자 또는 (요청 json) => 숫자 — n8n 쪽은 completeExpression의 $json.pages
async function httpNode(reqItems, call, { pages = 1, stop = null } = {}) {
  const out = [];
  for (let i = 0; i < reqItems.length; i++) {
    const max = typeof pages === 'function' ? pages(reqItems[i].json) : pages;
    let token = null, n = 0;
    do {
      let body;
      try { body = await call(reqItems[i].json, token); }
      catch (e) { out.push({ json: { error: { message: e.message } }, pairedItem: { item: i } }); break; }
      out.push({ json: body, pairedItem: { item: i } });
      token = body && body.nextPageToken;
      n++;
    } while (token && n < max && !(stop && stop(reqItems[i].json, out[out.length - 1].json)));
  }
  return out;
}

// ── 실제 API ──
function loadEnv() {
  for (const f of [path.join(ROOT, 'collect', '.env'), path.join(ROOT, '.env')]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
// sources: 이번에 부를 소스 ('youtube', 'naver'). 빠진 소스는 부르지 않고 실패로 넘긴다 → 그 소스 행만 안 씀.
// 예: 네이버 키가 아직 없을 때 YouTube만 먼저 받고, 나중에 naver만 받아 같은 CSV에 합친다 (key로 덮어쓰기)
function realHttp(sources = ['youtube', 'naver']) {
  loadEnv();
  const { YOUTUBE_API_KEY: yt, NAVER_CLIENT_ID: nid, NAVER_CLIENT_SECRET: nsec } = process.env;
  const on = new Set(sources);
  const need = [];
  if (on.has('youtube') && !yt) need.push('YOUTUBE_API_KEY');
  if (on.has('naver') && (!nid || !nsec)) need.push('NAVER_CLIENT_ID, NAVER_CLIENT_SECRET');
  if (need.length) throw new Error(`collect/.env에 ${need.join(', ')}가 없어요 (collect/env.example 참고)`);
  const usage = { youtube_units: 0, naver_search: 0, datalab: 0 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function get(url, headers, tries = 3) {
    for (let t = 1; ; t++) {
      const res = await fetch(url, { headers });
      const text = await res.text();
      let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 200) }; }
      if (res.ok) return body;
      const msg = (body.error && (body.error.message || body.error)) || body.errorMessage || body.errMsg || body.raw || res.statusText;
      // 할당량·권한 오류는 다시 해도 안 됨
      if (t >= tries || res.status === 403 || res.status === 400 || res.status === 401) throw new Error(`${res.status} ${msg}`);
      await sleep(5000);
    }
  }
  // NAVER API HUB(네이버 클라우드) 키. 개발자센터 신규 발급은 2026-07-31 종료
  const naverHeaders = { 'X-NCP-APIGW-API-KEY-ID': nid, 'X-NCP-APIGW-API-KEY': nsec };
  const HUB = 'https://naverapihub.apigw.ntruss.com';
  const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();
  const skip = s => { if (!on.has(s)) throw new Error(`이번 실행에서 ${s}는 건너뜀 (--sources)`); };
  return {
    usage, partial: on.size < 2,
    async ytSearch(r, pageToken) {
      skip('youtube');
      usage.youtube_units += 100;
      return get('https://www.googleapis.com/youtube/v3/search?' + qs({ part: 'snippet', q: r.q, type: 'video', order: 'date',
        publishedAfter: r.publishedAfter, publishedBefore: r.publishedBefore, regionCode: 'KR', relevanceLanguage: 'ko',
        maxResults: 50, pageToken, key: yt }));
    },
    async ytVideos(r) {
      skip('youtube');
      usage.youtube_units += 1;
      return get('https://www.googleapis.com/youtube/v3/videos?' + qs({ part: 'snippet,statistics', id: r.ids, maxResults: 50, key: yt }));
    },
    async naverSearch(r, display, start) {
      skip('naver');
      usage.naver_search += 1;
      await sleep(120);
      return get(`${HUB}/search/v1/${r.endpoint}?` + qs({ query: r.q, display, start, sort: r.sort || 'date', format: 'json' }), naverHeaders);
    },
    // 올영 랭킹 페이지 (뷰틱스랩). 키 필요 없음. 사이트 부담을 줄이려고 요청 사이 2.5초, 받은 주는 cacheDir에 저장해 다시 안 받음
    async page(r, { cacheDir } = {}) {
      const f = cacheDir && path.join(cacheDir, `${r.week_start}.html`);
      if (f && fs.existsSync(f)) return { data: fs.readFileSync(f, 'utf8'), cached: true };
      usage.oy_pages = (usage.oy_pages || 0) + 1;
      await sleep(2500);
      const res = await fetch(r.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; earlybud-class-project)' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = await res.text();
      if (f) { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(f, data); }
      return { data };
    },
    async datalab(r) {
      skip('naver');
      usage.datalab += 1;
      const res = await fetch(`${HUB}/search-trend/v1/search`, {
        method: 'POST', headers: { ...naverHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify(r.body) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${res.status} ${body.errMsg || body.errorMessage || (body.error && body.error.message) || res.statusText}`);
      return body;
    },
  };
}

// ── ③ 브랜드별 재수집 (SUB-3과 같은 순서) ──
// input: n8n/README.md "③ 재수집" 형식. 돌려줌: { results, weekly, links } (weekly·links는 시트에 쓸 행)
async function collectBrands(input, http) {
  const nodes = { '받기': [{ json: input }] };
  nodes['weekly 읽기 (지난 수집)'] = asItems(input._prev_weekly || []); // 시트 weekly 탭 (테스트·로컬은 넘겨준 행)
  nodes['③ 준비'] = runCode('s3_prepare.js', nodes);
  nodes['③ YouTube 1쪽'] = await httpNode(nodes['③ 준비'], r => http.ytSearch(r, null));
  nodes['③ 다음 쪽 계획'] = runCode('s3_more_pages.js', nodes);
  const more = nodes['③ 다음 쪽 계획'].filter(i => i.json.fetch);  // IF 다음 쪽 받나
  if (more.length) nodes['③ YouTube 다음 쪽'] = await httpNode(more, (r, tok) => http.ytSearch(r, tok || r.pageToken), { pages: r => r.pages,
    // n8n '③ YouTube 다음 쪽'의 멈춤 조건과 같게: 최근 3주만 세는 검색은 3주 전보다 옛 영상 5개 이상이면 멈춤
    stop: (r, body) => !!r.count_from && ((body && body.items) || []).filter(v => String((v.snippet || {}).publishedAt || '') < r.count_from).length >= 5 });
  nodes['③ 이어 받기 계획'] = runCode('s3_continue.js', nodes);
  const cont = nodes['③ 이어 받기 계획'].filter(i => i.json.fetch);  // IF 이어 받기 받나
  if (cont.length) nodes['③ YouTube 이어 받기'] = await httpNode(cont, (r, tok) => http.ytSearch(r, tok || r.pageToken), { pages: r => r.pages,
    stop: (r, body) => !!r.count_from && ((body && body.items) || []).filter(v => String((v.snippet || {}).publishedAt || '') < r.count_from).length >= 5 });
  nodes['③ 영상 ID 묶기'] = runCode('s3_video_ids.js', nodes);
  nodes['③ 영상 정보'] = await httpNode(nodes['③ 영상 ID 묶기'], r => http.ytVideos(r));
  nodes['③ 데이터랩 요청'] = runCode('s3_datalab_requests.js', nodes);
  nodes['③ 데이터랩'] = await httpNode(nodes['③ 데이터랩 요청'], r => http.datalab(r));
  nodes['카페 날짜 읽기'] = asItems(input._cafe_posts || []); // 시트 cafe_posts 탭 (테스트·로컬은 넘겨준 행)
  nodes['③ 근거 요청'] = runCode('s3_naver_requests.js', nodes);
  const ev = nodes['③ 근거 요청'].filter(i => i.json.q);  // IF 근거 받나
  if (ev.length) nodes['③ 네이버 근거'] = await httpNode(ev, r => http.naverSearch(r, 100, 1));
  nodes['③ 브랜드 행 만들기'] = runCode('s3_brand_rows.js', nodes);
  const weekly = J(runCode('s3_weekly_rows.js', nodes)).filter(r => r.key);
  const links = J(runCode('s3_link_rows.js', nodes)).filter(r => r.url);
  let results;
  try { results = J(runCode('s3_result.js', nodes)); }
  catch (e) {  // 소스 하나만 받는 실행에서는 'YouTube 전부 실패'로 멈추지 않는다
    if (!http.partial) throw e;
    results = J(nodes['③ 브랜드 행 만들기']).map(({ _weekly, _links, ...r }) => r);
  }
  return { results, weekly, links, nodes };
}

// ── ① 카테고리 수집 (WF-A와 같은 순서) ── ctx = 설정 정리 결과
async function collectCategory(ctx, http) {
  const nodes = { '설정 정리': [{ json: ctx }] };
  nodes['① YouTube 요청'] = runCode('c1_yt_requests.js', nodes);
  nodes['① YouTube 검색'] = await httpNode(nodes['① YouTube 요청'], (r, tok) => http.ytSearch(r, tok), { pages: 4 });
  nodes['① posts 행 만들기'] = runCode('c1_posts.js', nodes, nodes['① YouTube 검색']);  // 블로그·카페는 n8n WF-F·WF-G
  const posts = J(nodes['① posts 행 만들기']).filter(r => r.url);
  const summary = J(runCode('c1_summary.js', nodes))[0];
  return { posts, summary, nodes };
}

// ── 올영 랭킹 (뷰틱스랩 주간 TOP 100) ── ctx = 설정 정리 결과 (+ oy_weeks: 과거 주를 한꺼번에 받을 때)
const OY_COLS = ['key', 'week_start', 'rank', 'rank_change', 'brand', 'product', 'product_id', 'price', 'rating',
  'reviews', 'reviews_added', 'url', 'collected_at'];
async function collectOy(ctx, http, opts = {}) {
  const nodes = { '설정 정리': [{ json: ctx }] };
  nodes['올영 랭킹 요청'] = runCode('oy_requests.js', nodes);
  nodes['올영 랭킹 페이지'] = await httpNode(nodes['올영 랭킹 요청'], r => http.page(r, opts));
  const rows = J(runCode('oy_rows.js', nodes, nodes['올영 랭킹 페이지']));
  const missing = J(nodes['올영 랭킹 요청']).filter(r => !rows.some(x => x.week_start === r.week_start)).map(r => r.week_start);
  return { rows, missing, nodes };
}

// ── 팀 코드 실행 (settings.js, d_targets.js, s4_score.js 등) ──
const runTeam = (file, nodes, input = []) => J(runCode(file, Object.fromEntries(
  Object.entries(nodes).map(([k, v]) => [k, asItems(v)])), asItems(input), { collect: false }));

// ── CSV ──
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
  return h ? body.map(r => Object.fromEntries(h.map((k, i) => [k.trim(), (r[i] ?? '').trim()]))) : [];
}
const toCSV = (rows, cols) => [cols.join(','), ...rows.map(r => cols.map(c => {
  const v = r[c] == null ? '' : String(r[c]); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}).join(','))].join('\n') + '\n';

const WEEKLY_COLS = ['brand', 'week_start', 'source', 'metric', 'value', 'query', 'collected_at', 'key'];
const LINK_COLS = ['link_id', 'brand', 'source', 'url', 'title', 'description', 'published_at', 'views', 'comments', 'has_utm'];
const POST_COLS = ['source', 'query', 'url', 'title', 'description', 'published_at'];

// 기존 CSV에 덮어쓰기 (시트의 appendOrUpdate와 같은 기준 키)
function upsertCSV(file, rows, cols, keyCol) {
  const old = fs.existsSync(file) ? parseCSV(fs.readFileSync(file, 'utf8')) : [];
  const m = new Map(old.map(r => [r[keyCol], r]));
  for (const r of rows) m.set(r[keyCol], r);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, toCSV([...m.values()], cols));
  return m.size;
}

module.exports = { ROOT, COLLECT: COLLECT_SETTINGS, runCode, runTeam, httpNode, realHttp, collectBrands, collectCategory, collectOy,
  parseCSV, toCSV, upsertCSV, WEEKLY_COLS, LINK_COLS, POST_COLS, OY_COLS };
