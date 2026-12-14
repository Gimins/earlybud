// ①·③ 가짜 API 테스트 (담당: 여은) — 키 없이 돌아감: node collect/test_collect.js
// n8n 노드와 같은 코드를 가짜 응답으로 돌리고, 결과 weekly를 은지님 점수 코드(s4_score.js)·
// 승재님 근거 코드(b_evidence.js)에 그대로 넣어 형식이 맞는지 확인한다.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('./lib/engine');

const ok = m => console.log('  ✓', m);
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ── 가짜 API ──
// videos: { id, brandText, date(YYYY-MM-DD 한국), title, desc, snippetDesc? }
function fakeHttp({ videos = [], datalab = {}, naver = {}, fail = {} } = {}) {
  const usage = { youtube_units: 0, naver_search: 0, datalab: 0 };
  const byId = new Map(videos.map(v => [v.id, v]));
  const iso = d => `${addDays(d, -1)}T16:00:00Z`; // 한국 날짜 d 01:00
  return {
    usage,
    async ytSearch(r, tok) {
      usage.youtube_units += 100;
      if (fail.yt != null && r.q.includes(fail.yt)) throw new Error('403 quotaExceeded');
      const terms = r.q.split('|');
      const after = r.publishedAfter, before = r.publishedBefore;
      // YouTube처럼 검색어와 상관없는 영상도 섞여 나온다 (brandText로 검색어에 걸리는 것만 + noise)
      const hits = videos.filter(v => (terms.some(t => v.brandText === t || (v.alsoFor || []).includes(t)) || v.noiseFor === terms[0])
        && iso(v.date) >= after && iso(v.date) < before)
        .sort((a, b) => b.date.localeCompare(a.date));
      const page = tok ? Number(tok) : 0;
      const items = hits.slice(page * 50, page * 50 + 50).map(v => ({ id: { kind: 'youtube#video', videoId: v.id },
        snippet: { publishedAt: iso(v.date), title: v.title, description: v.snippetDesc ?? v.desc.slice(0, 100) } }));
      return { items, pageInfo: { totalResults: hits.length, resultsPerPage: 50 }, ...(hits.length > (page + 1) * 50 ? { nextPageToken: String(page + 1) } : {}) };
    },
    async ytVideos(r) {
      usage.youtube_units += 1;
      if (fail.videos) throw new Error('500 backendError');
      return { items: r.ids.split(',').filter(id => byId.has(id)).map(id => {
        const v = byId.get(id);
        return { id, snippet: { publishedAt: iso(v.date), title: v.title, description: v.desc },
                 statistics: { viewCount: '1234', commentCount: '5' } };
      }) };
    },
    async datalab(r) {
      usage.datalab += 1;
      const g = r.body.keywordGroups[0];
      if (fail.datalab === g.groupName) throw new Error('429 rate limit');
      const d = datalab[g.groupName] || {};
      const shift = d._sunday ? -1 : 0; // 일요일 시작으로 주는 경우도 맞춰지는지
      return { startDate: r.body.startDate, endDate: r.body.endDate, timeUnit: 'week',
        results: [{ title: g.groupName, keywords: g.keywords,
          data: Object.entries(d).filter(([k]) => k[0] !== '_').map(([w, ratio]) => ({ period: addDays(w, shift), ratio })) }] };
    },
    async naverSearch(r, display, start) {
      usage.naver_search += 1;
      if (fail.naver === r.source) throw new Error('401 auth');
      const items = (naver[`${r.source}|${r.q}`] || []).slice(start - 1, start - 1 + display);
      return { total: items.length, start, display, items };
    },
  };
}

// 메노킨 백테스트용 가짜 영상: 앞 기간은 주 1~2개, 2025-03부터 주 8개 (+ 브랜드명 없는 잡음 영상)
const target = E.runTeam('d_targets.js', { '설정 정리': [E.runTeam('settings.js', { '상수': [{ sheet_id: 'S' }] },
  [{ key: 'backtest_brands', value: '메노킨' }])[0]] })[0];
const vids = [];
const expect = new Map();
let n = 0;
for (const w of target.weeks) {
  const k = w >= '2025-03-03' ? 8 : (w === target.weeks[20] ? 0 : 1 + (n % 2));
  expect.set(w, k);
  for (let i = 0; i < k; i++) {
    const d = addDays(w, i % 7);
    vids.push({ id: `m${n++}`, brandText: '메노킨', date: d, title: i % 3 ? `메노킨 버블팩 후기 ${i}` : `모공 클렌징 루틴 ${i}`,
      // 제목에 없고 설명란 뒤쪽에만 브랜드명이 있는 영상: 검색 결과 설명(앞 100자)으로는 못 찾고 videos.list로만 찾음
      desc: (i % 3 ? '' : 'x'.repeat(150) + ' 메노킨 버블팩 사용') + (i === 1 ? ' 구매 https://brand.kr/?utm_source=yt' : '') });
  }
  vids.push({ id: `noise${w}`, noiseFor: '메노킨', date: addDays(w, 2), title: '그냥 마스크팩 하울', desc: '브랜드 없음' });
}
const dl = {};
target.weeks.forEach((w, i) => { if (i % 10 !== 3) dl[w] = w >= '2025-03-03' ? 60 + i % 5 : 10 + i % 3; });

(async () => {
  console.log('③ 백테스트 (메노킨, 가짜 API)');
  const http = fakeHttp({ videos: vids, datalab: { '메노킨': dl } });
  const r = await E.collectBrands(target, http);
  const res = r.results[0];
  assert.equal(res.status, 'ok', JSON.stringify(res.errors));
  assert.equal(r.weekly.length, target.weeks.length * 2);
  const yt = r.weekly.filter(x => x.source === 'youtube');
  for (const w of target.weeks) assert.equal(yt.find(x => x.week_start === w).value, expect.get(w), w);
  ok(`${target.weeks.length}주 × 2소스 = ${r.weekly.length}행, 영상 없는 주도 0으로, 주별 개수 정확`);
  assert(yt.every(x => x.query === '메노킨 | 메노킨 버블팩'));
  assert.equal(yt[0].key, `메노킨|${target.weeks[0]}|youtube|mentions`);
  ok('잡음 영상(브랜드명 없음) 제외, 설명란 뒤쪽에만 있는 브랜드명도 videos.list로 찾음, key 형식');
  const dlRows = r.weekly.filter(x => x.source === 'naver_datalab');
  assert.equal(dlRows.find(x => x.week_start === target.weeks[3]).value, 0);
  assert.equal(dlRows.find(x => x.week_start === target.weeks[0]).value, dl[target.weeks[0]]);
  ok('데이터랩 응답에 없는 주는 0');
  assert.equal(r.links.length, 0);
  ok('백테스트는 links를 쓰지 않음');
  const nWin = Math.ceil(target.weeks.length / E.COLLECT.yt_window_weeks);
  assert.equal(r.nodes['③ 준비'].length, nWin * target.search_terms.length);
  assert(r.nodes['③ 준비'].every(x => !x.json.q.includes('|')));
  ok(`긴 기간은 ${E.COLLECT.yt_window_weeks}주씩 ${nWin}번 × 검색어 ${target.search_terms.length}개를 따로 검색 (| 로 묶지 않음)`);

  console.log('③ 검색어별 검색·단어 단위 일치');
  const wIn = { sheet_id: 'S', mode: 'live', run_date: '2026-12-07', weeks: ['2026-11-23', '2026-11-30'],
    brands: [{ brand: '메노킨', search_terms: ['메노킨', '메노킨 버블팩'], product: '버블팩' }, { brand: '포들', search_terms: ['포들'] }] };
  const wv = [
    { id: 'both', brandText: '메노킨', alsoFor: ['메노킨 버블팩'], date: '2026-11-24', title: '메노킨 버블팩 후기', desc: '' },
    { id: 'only2', brandText: '메노킨 버블팩', date: '2026-11-25', title: '#메노킨버블팩 써봄', desc: '' },
    { id: 'josa', brandText: '메노킨', date: '2026-12-01', title: '메노킨을 한 달 써봤어요', desc: '' },
    { id: 'p1', brandText: '포들', date: '2026-11-24', title: '포들 마스크팩 리뷰', desc: '' },
    { id: 'p2', brandText: '포들', date: '2026-11-25', title: '포들러스 운동화 언박싱', desc: '포들러스 신발' },
  ];
  const W = await E.collectBrands(wIn, fakeHttp({ videos: wv, datalab: { '메노킨': {}, '포들': {} } }));
  const wc = (b, w, m = 'mentions_full') => W.weekly.find(x => x.brand === b && x.source === 'youtube' && x.metric === m && x.week_start === w).value;
  assert.equal(wc('메노킨', '2026-11-23'), 2); assert.equal(wc('메노킨', '2026-11-30'), 1);
  ok('② 브랜드명 + 대표 제품: 두 검색어에 다 나온 영상은 영상 ID로 한 번만, 대표 제품 검색으로만 나온 영상도 셈, 조사 붙은 브랜드명(메노킨을)도 셈');
  assert.equal(wc('메노킨', '2026-11-23', 'mentions'), 1); assert.equal(wc('메노킨', '2026-11-30', 'mentions'), 1);
  ok('① 브랜드명 검색만: 대표 제품 검색으로만 나온 영상(#메노킨버블팩)은 세지 않음 (12/14 두 숫자)');
  assert.equal(wc('포들', '2026-11-23'), 1); assert.equal(wc('포들', '2026-11-23', 'mentions'), 1);
  const L3 = await E.collectBrands({ ...wIn, brands: [{ brand: '메노킨', search_terms: ['메노킨', 'MENOKIN', '메노킨 버블팩', '메노킨 마스크'], product: '버블팩' }] },
    fakeHttp({ videos: wv, datalab: { '메노킨': {} } }));
  assert.equal(L3.nodes['③ 준비'].length, 1);
  const fr3 = L3.nodes['③ 이어 받기 계획'].filter(x => x.json.first);
  assert.deepEqual(fr3.map(x => x.json.q), ['메노킨 버블팩']);
  ok('라이브 YouTube 검색어는 브랜드명 + "브랜드 대표 제품" 둘뿐 (다른 표기 MENOKIN 등은 검색하지 않고 일치 판정에만, 12/14)');
  const thirty = Array.from({ length: 30 }, (_, i) => ({ brand: `브랜드${i}`, search_terms: [`브랜드${i}`, `B${i}x`, `브랜드${i} 팩`, `브랜드${i} 마스크`, `브랜드${i} 크림`] }));
  const P = E.runCode('s3_prepare.js', { '받기': [{ json: { ...wIn, weeks: Array.from({ length: 16 }, (_, i) => addDays('2026-08-17', i * 7)), brands: thirty } }] });
  const budget = E.COLLECT.yt_live_budget_units / 100;
  assert.equal(P.length, 30);
  assert(thirty.every(b => P.some(x => x.json.brand === b.brand && x.json.term_rank === 0)) && P.every(x => x.json.term_rank === 0));
  ok('라이브 ③ 준비는 브랜드명 검색 첫 페이지만 (후보 30개 × 검색어 5개 → 30번, 12/14)');
  ok("'포들'은 '포들러스'(다른 브랜드) 영상에 걸리지 않음");

  // ── ③ 다음 쪽 예산 (12/9 은지: 할당량이 남았는데 브랜드명 검색이 '예산 부족'으로 버려짐) ──
  {
    const wk = Array.from({ length: 16 }, (_, i) => addDays('2026-08-17', i * 7));
    const t0 = Date.parse('2026-08-17T00:00:00+09:00'), span = 16 * 7 * 864e5;
    // 브랜드마다 n개 영상. old: 옛날에 몰림(첫 페이지 날짜로 본 추정이 작게 나옴)
    const pageHttp = (sizes, old) => {
      const V = sizes.map((n, i) => Array.from({ length: n }, (_, k) => ({ id: { videoId: `p${i}_${k}` },
        snippet: { title: `브랜드${i} 마스크팩`, description: '좋아요', publishedAt: new Date(t0 + span - Math.pow((k + 0.5) / n, old ? 0.4 : 1) * span).toISOString() } })));
      const h = { calls: 0, partial: true,
        async ytSearch(r, tok) { h.calls++; const i = +r.q.match(/\d+/)[0], a = Date.parse(r.publishedAfter), z = Date.parse(r.publishedBefore);
          const all = V[i].filter(v => { const t = Date.parse(v.snippet.publishedAt); return t >= a && t < z; }); const s = tok ? +tok : 0;
          return { items: all.slice(s, s + 50), nextPageToken: s + 50 < all.length ? String(s + 50) : undefined }; },
        async ytVideos() { return { items: [] }; }, async datalab() { return { results: [] }; }, async naverSearch() { return { items: [] }; } };
      return h;
    };
    const br = n => Array.from({ length: n }, (_, i) => ({ brand: `브랜드${i}`, search_terms: [`브랜드${i} 팩`, `브랜드${i} 마스크`], product: '팩' }));
    const ytFail = res => res.results.filter(r => /youtube/.test(r.failed_sources)).length;
    // 1) 새 후보 30개(모두 16주), 브랜드마다 영상 60개: 전에는 첫 페이지가 70번을 다 써서 30개 모두 실패
    const h1 = pageHttp(Array(30).fill(60));
    const R1 = await E.collectBrands({ mode: 'live', weeks: wk, brands: br(30) }, h1);
    assert.equal(ytFail(R1), 0); assert(h1.calls * 100 <= E.COLLECT.yt_live_budget_units, h1.calls);
    ok(`새 후보 30개(영상 60개씩)도 브랜드명 검색을 끝까지 받음 (검색 ${h1.calls}번, 예산 안)`);
    // 2) 추정이 작게 나오는 브랜드(옛날에 몰린 180개): 추정 2페이지만 받고 버려지던 것 → 여유 페이지로 끝까지
    const h2 = pageHttp([180], true);
    const R2 = await E.collectBrands({ mode: 'live', weeks: wk, brands: br(1) }, h2);
    assert.equal(ytFail(R2), 0);
    assert(R2.nodes['③ 이어 받기 계획'].some(i => i.json.cont && i.json.term_rank === 0), '1차에서 추정만큼 받고도 남은 페이지는 이어 받기로');
    ok('첫 페이지 추정이 실제보다 작아도 여유·남는 예산 페이지로 끝까지 받음 (넘버즈인 경우)');
    // 3) 12/14 순서: 브랜드명 검색 다음 페이지를 먼저 다 배정하고 남은 예산으로 제품명 검색.
    //    후보 30개 중 10개가 영상 200개(첫 페이지 뒤 3장, 추정으로는 4장), 18개는 30개. 예전엔 제품명 첫 페이지가 먼저 예산을 써서 중간 브랜드가 빠졌음
    const mid = [...Array(10).fill(200), ...Array(20).fill(30)];
    const h3 = pageHttp(mid);
    const R3 = await E.collectBrands({ mode: 'live', weeks: wk, brands: br(30) }, h3);
    assert.equal(ytFail(R3), 0, R3.results.filter(r => /youtube/.test(r.failed_sources)).map(r => r.brand).join());
    assert(h3.calls <= budget, h3.calls);
    const fr = R3.nodes['③ 이어 받기 계획'].filter(i => i.json.first);
    assert(fr.length > 0 && fr.every(i => i.json.term_rank > 0));
    ok(`브랜드명 검색 다음 페이지가 먼저: 중간 브랜드 10개(영상 200개)도 여유 1장까지 끝까지, 남은 예산으로 제품명 검색 첫 페이지 ${fr.length}번 (검색 ${h3.calls}번)`);
    // 12/14 저녁 실제 모양: 추정이 많게 나온 브랜드(영상이 최근에 몰림)와 적게 나온 브랜드(옛날에 몰림)가 섞임.
    //   예전엔 받기 전에 한 번 나눠서 많이 추정한 쪽 페이지가 남고(15번) 적게 추정한 4개가 실패. 이제 남은 만큼 이어 받기
    {
      const shape = [...Array(6).fill([150, 2.5]), ...Array(6).fill([200, 0.45]), ...Array(18).fill([30, 1])]; // [영상 수, 몰림(>1 최근, <1 옛날)]
      const VV = shape.map(([n, g], i) => Array.from({ length: n }, (_, k) => ({ id: { videoId: `s${i}_${k}` },
        snippet: { title: `브랜드${i} 마스크팩`, description: '좋아요', publishedAt: new Date(t0 + span - Math.pow((k + 0.5) / n, g) * span).toISOString() } })));
      const hs = { calls: 0,
        async ytSearch(r, tok) { hs.calls++; const i = +r.q.match(/\d+/)[0], a = Date.parse(r.publishedAfter), z = Date.parse(r.publishedBefore);
          const all = VV[i].filter(v => { const t = Date.parse(v.snippet.publishedAt); return t >= a && t < z; }); const st = tok ? +tok : 0;
          return { items: all.slice(st, st + 50), nextPageToken: st + 50 < all.length ? String(st + 50) : undefined }; },
        async ytVideos() { return { items: [] }; }, async datalab() { return { results: [] }; }, async naverSearch() { return { items: [] }; } };
      const RS = await E.collectBrands({ mode: 'live', weeks: wk, brands: br(30) }, hs);
      const p1 = RS.nodes['③ 다음 쪽 계획'].filter(i => i.json.fetch), c2 = RS.nodes['③ 이어 받기 계획'].filter(i => i.json.cont);
      assert(c2.length > 0, '1차 추정이 모자란 검색은 이어 받기');
      assert.equal(ytFail(RS), 0, RS.results.filter(r => /youtube/.test(r.failed_sources)).map(r => `${r.brand} ${r.errors}`).join(' | '));
      assert(hs.calls <= budget, hs.calls);
      ok(`추정이 많은 브랜드·적은 브랜드가 섞여도 1차(${p1.length}개 검색) 뒤 남은 예산으로 ${c2.length}개를 이어 받아 실패 0 (검색 ${hs.calls}번)`);
    }
    // 큰 브랜드(바로 판정)는 제품명 검색을 하지 않음
    const h3b = pageHttp([3000, 20]);
    const R3b = await E.collectBrands({ mode: 'live', weeks: wk, brands: br(2) }, h3b);
    assert(!R3b.nodes['③ 이어 받기 계획'].some(i => i.json.first && i.json.brand === '브랜드0'));
    assert(R3b.nodes['③ 이어 받기 계획'].some(i => i.json.first && i.json.brand === '브랜드1'));
    ok('바로 큰 브랜드로 판정된 브랜드는 제품명 검색에 예산을 쓰지 않음');
    // 4) ③ 예산 = min(8,500, 하루 한도 − 오늘 이미 쓴 유닛 − 여유 300) (12/13 은지 제안, 12/14 7,000·1,400 → 8,500·300)
    const P4 = used => E.runCode('s3_prepare.js', { '받기': [{ json: { mode: 'live', weeks: wk, yt_used_units: used, brands: br(30) } }] }).length;
    assert.equal(E.COLLECT.yt_live_budget_units, 8500);
    assert.equal(P4(undefined), 30); assert.equal(P4(1200), 30); // 평소 월요일(WF-H 12번): 예산 85번, 브랜드명 첫 페이지 30번
    assert.equal(P4(8000), 17);   // 한도를 많이 쓴 날: 10,000 − 8,000 − 300 = 1,700 → 17번뿐이라 브랜드명 첫 페이지도 17개만
    assert.equal(P4(9800), 0);                                               // 한도를 거의 다 쓴 날: 검색 안 함(브랜드 YouTube 실패로 처리)
    ok('③ 예산: 오늘 이미 쓴 YouTube(collect_log)만큼 줄임 — 평소 월요일 85번, 80번 쓴 날 17번, 한도 근처면 0');
  }

  // 은지님 점수 코드에 그대로 넣기
  const ctx = E.runTeam('settings.js', { '상수': [{ sheet_id: 'S' }] }, [{ key: 'run_date', value: '2026-12-07' }])[0];
  const sc = E.runTeam('s4_score.js', { '받기': [{ ...target, settings: ctx.settings }], 'weekly 읽기': r.weekly, 'approvals 읽기': [] });
  assert.equal(sc.length, target.eval_dates.length);
  const cap = sc.find(x => x.capture);
  assert(cap && cap.capture_week >= '2025-03-03', JSON.stringify(cap));
  ok(`s4_score.js가 그대로 읽음: 평가 ${sc.length}주, 첫 포착 ${cap.capture_week} (G ${cap.G}, S ${cap.S})`);

  // backtest_local.js (은지) 에 CSV로 넣기
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'earlybud-'));
  const csv = path.join(tmp, 'weekly.csv');
  E.upsertCSV(csv, r.weekly, E.WEEKLY_COLS, 'key');
  E.upsertCSV(csv, r.weekly, E.WEEKLY_COLS, 'key');  // 두 번 써도 행이 늘지 않음
  assert.equal(E.parseCSV(fs.readFileSync(csv, 'utf8')).length, r.weekly.length);
  const outp = execFileSync('node', [path.join(E.ROOT, 'score', 'backtest_local.js'), '--weekly', csv, '--brands', '메노킨', '--out', tmp], { encoding: 'utf8' });
  assert(fs.existsSync(path.join(tmp, 'backtest_summary.csv')), outp);
  ok('같은 key로 다시 써도 행 중복 없음, score/backtest_local.js가 CSV를 읽어 결과를 만듦');
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log('③ 실패 처리');
  const many = Array.from({ length: 520 }, (_, i) => ({ id: `t${i}`, brandText: '트렌디', date: addDays('2026-08-17', Math.floor(i * 111 / 520)), title: '트렌디 팩', desc: '' }));
  const live = { sheet_id: 'S', mode: 'live', run_date: ctx.run_date, weeks: ctx.period.weeks,
    start_date: ctx.period.start_date, end_date: ctx.period.end_date,
    brands: [{ brand: '트렌디', search_terms: ['트렌디'] }, { brand: '메노킨', search_terms: ['메노킨'] }] };
  const f1 = await E.collectBrands(live, fakeHttp({ videos: many, datalab: { '트렌디': {}, '메노킨': {} }, fail: { datalab: '메노킨' } }));
  const tr = f1.results.find(x => x.brand === '트렌디'), me = f1.results.find(x => x.brand === '메노킨');
  assert.equal(tr.status, 'ok'); assert(tr.yt_big >= 500);
  assert(!f1.weekly.some(x => x.brand === '트렌디' && x.metric === 'mentions'));
  assert.deepEqual(f1.weekly.filter(x => x.brand === '트렌디' && x.source === 'youtube').map(x => [x.metric, x.week_start]), [['over_cap', ctx.period.weeks[15]]]);
  assert.equal(f1.weekly.filter(x => x.brand === '트렌디' && x.source === 'naver_datalab').length, 16);
  ok('Y4 라이브: 16주 500개 넘으면 실패 대신 큰 브랜드(over_cap 행 하나, mentions 행 없음 → 점수에서 빠짐), 데이터랩은 씀');
  const fb = await E.collectBrands({ ...live, mode: 'backtest' }, fakeHttp({ videos: many, datalab: { '트렌디': {}, '메노킨': {} } }));
  const fbt = fb.results.find(x => x.brand === '트렌디');
  assert.equal(fbt.status, 'failed'); assert(fbt.errors[0].includes('500개를 넘어')); assert.equal(fbt.yt_big, 0);
  ok('백테스트는 예전처럼 500개 넘으면 실패 (잘린 숫자로 계산하지 않게)');
  const huge = Array.from({ length: 2000 }, (_, i) => ({ id: `h${i}`, brandText: '대형', date: addDays('2026-08-17', Math.floor(i * 111 / 2000)), title: '대형 팩', desc: '' }));
  const hb = fakeHttp({ videos: huge, datalab: { '대형': {}, '메노킨': {} } });
  const fh = await E.collectBrands({ ...live, brands: [{ brand: '대형', search_terms: ['대형', '대형 팩'] }, live.brands[1]] }, hb);
  const hr = fh.results.find(x => x.brand === '대형');
  assert(hr.yt_big > 1000); assert(![...fh.nodes['③ 다음 쪽 계획'], ...fh.nodes['③ 이어 받기 계획']].some(i => i.json.fetch && i.json.brand === '대형'));
  assert.equal(hb.usage.youtube_units, 200 + 1, '첫 페이지 2번(대형·메노킨) + videos.list 1번만. 다음 페이지도, 큰 브랜드의 제품명 검색(대형 팩)도 안 받음 (12/14)');
  ok('Y4: 첫 페이지 날짜로 본 추정이 기준을 크게 넘으면 더 받지 않고 바로 큰 브랜드 (한도 절약)');
  // 12/14: 제품명 검색 오류(한도 초과)는 그 검색만 빼고 경고. 브랜드명 검색 오류는 그대로 실패
  {
    const pv = [{ id: 'q1', brandText: '메노킨', date: '2026-11-20', title: '메노킨 마스크', desc: '' }];
    const fq = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨', '메노킨 쌀 팩'] }] }, fakeHttp({ videos: pv, datalab: { '메노킨': {} }, fail: { yt: '쌀 팩' } }));
    const rq = fq.results[0];
    assert.equal(rq.status, 'ok', rq.errors); assert(!/youtube/.test(rq.failed_sources)); assert(fq.weekly.some(x => x.metric === 'mentions'));
    const pv2 = [...pv, { id: 'q2', brandText: '리터니티', date: '2026-11-20', title: '리터니티 팩', desc: '' }];
    const fb = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }, { brand: '리터니티', search_terms: ['리터니티'] }] },
      fakeHttp({ videos: pv2, datalab: { '메노킨': {}, '리터니티': {} }, fail: { yt: '메노킨' } }));
    assert(/youtube/.test(fb.results.find(x => x.brand === '메노킨').failed_sources)); assert.equal(fb.results.find(x => x.brand === '리터니티').status, 'ok');
    ok('제품명 검색이 오류(한도 초과)여도 그 검색만 빼고 브랜드는 셈, 브랜드명 검색 오류는 실패 (12/14 케아나 나데시코)');
  }
  // 12/12 S2: 추정이 기준(16주 500개)만 넘어도 바로 큰 브랜드 (예전 2배 기준이면 500~1,000개 브랜드에 9페이지씩 쓰느라 다른 브랜드가 실패)
  const mid = Array.from({ length: 700 }, (_, i) => ({ id: `m${i}`, brandText: '중대형', date: addDays('2026-08-17', Math.floor(i * 111 / 700)), title: '중대형 팩', desc: '' }));
  const mb = fakeHttp({ videos: mid, datalab: { '중대형': {}, '메노킨': {} } });
  const fm = await E.collectBrands({ ...live, brands: [{ brand: '중대형', search_terms: ['중대형'] }, live.brands[1]] }, mb);
  const mr = fm.results.find(x => x.brand === '중대형');
  assert.equal(mr.status, 'ok'); assert(mr.yt_big > 500 && mr.yt_big < 1000, mr.yt_big);
  assert(![...fm.nodes['③ 다음 쪽 계획'], ...fm.nodes['③ 이어 받기 계획']].some(i => i.json.fetch && i.json.brand === '중대형'));
  assert.equal(mb.usage.youtube_units, 200 + 1, '첫 페이지 2번(중대형·메노킨) + videos.list 1번만');
  ok('S2 (12/12): 추정이 16주 500개를 넘으면(1,000 미만이어도) 다음 페이지 없이 바로 큰 브랜드');
  // 12/14 여은: 최근 3주만 받는 검색은 2배 기준 — 막 뜨는 브랜드는 영상이 최근에 몰려 추정이 부풀어서
  {
    const tools = new Function(fs.readFileSync(path.join(E.ROOT, 'n8n', 'dev', 'src', '_helpers.js'), 'utf8') + '\n'
      + fs.readFileSync(path.join(__dirname, 'src', '_collect.js'), 'utf8') + '\nreturn { ytEstimate, ytBigEarly };')();
    const req = { term_rank: 0, win_weeks: 3, publishedAfter: '2026-11-15T15:00:00Z', publishedBefore: '2026-12-06T15:00:00Z' };
    // 메노킨 2025-03-31 주 모양: 3주에 75개인데 최근 10일에 50개가 몰림 → 추정 약 100 (3주 기준 약 94)
    const page = { nextPageToken: 'x', items: Array.from({ length: 50 }, (_, k) => ({ snippet: { publishedAt: new Date(Date.parse(req.publishedBefore) - (k + 0.5) * 10 * 864e5 / 50).toISOString() } })) };
    const est = tools.ytEstimate(req, page);
    assert(est > 94 && est < 188, est);
    assert.equal(tools.ytBigEarly(req, page), false, '3주 검색은 추정 188개(기준 2배)까지는 끝까지 받아 확인');
    const req16 = { ...req, win_weeks: 16, publishedAfter: '2026-08-16T15:00:00Z' }; // 같은 첫 페이지를 16주 검색으로 보면 추정 약 560 (500 초과, 1,000 미만)
    assert(tools.ytEstimate(req16, page) > 500 && tools.ytEstimate(req16, page) < 1000);
    assert.equal(tools.ytBigEarly(req16, page), true, '16주 검색은 S2대로 500 초과면 바로');
    ok(`최근 3주 검색은 2배 기준 (12/14): 급상승 브랜드 추정 ${est}개 > 3주 기준 94개여도 끝까지 받아 확인 (메노킨 2025-03-31 주 오판 막기)`);
  }
  // 12/12 추정 수정: YouTube가 최신순 첫 페이지에 옛 영상을 몇 개 섞어 줘도 추정이 작아지지 않게 (5번째로 오래된 날짜)
  {
    const tools = new Function(fs.readFileSync(path.join(E.ROOT, 'n8n', 'dev', 'src', '_helpers.js'), 'utf8') + '\n'
      + fs.readFileSync(path.join(__dirname, 'src', '_collect.js'), 'utf8') + '\nreturn { ytEstimate };')();
    const req = { publishedAfter: '2026-08-16T15:00:00Z', publishedBefore: '2026-12-06T15:00:00Z' };
    const day = d => ({ snippet: { publishedAt: `${d}T03:00:00Z` } });
    // 최근 4주(11/8~12/6)에 46개 + 섞여 온 옛 영상 4개 (린제이 12/12 실측과 비슷한 모양)
    const recent = Array.from({ length: 46 }, (_, k) => day(addDays('2026-11-08', Math.floor(k * 28 / 46))));
    const page = { nextPageToken: 'x', items: [...recent.slice(0, 24), ...['2026-08-21', '2026-08-30', '2026-10-16', '2026-10-20'].map(day), ...recent.slice(24)] };
    const est = tools.ytEstimate(req, page);
    assert(est >= 180, `옛 영상 4개를 무시하면 4주 46개 속도 → 16주 약 200개 (가장 오래된 날짜로 보면 약 50): ${est}`);
    assert.equal(tools.ytEstimate(req, { items: page.items.slice(0, 30) }), 30, '다음 페이지가 없으면 받은 개수 그대로');
    ok(`추정 수정 (12/12): 첫 페이지에 섞인 옛 영상 4개는 무시하고 추정 (${est}개, 예전 방식이면 약 50개)`);
  }

  console.log('③ 품질·한도 (12/9 승인 Y2·Y5·Y7)');
  const kr = [
    { id: 'k1', brandText: '에가', date: '2026-11-25', title: '에가 겔마스크팩 후기', desc: '촉촉해요' },
    { id: 'k2', brandText: '에가', date: '2026-11-26', title: 'Veda Ega Pratama finish P2', desc: 'Moto3 Malaysia' },
    { id: 'k3', brandText: '에가', date: '2026-11-27', title: 'EGA mask review', desc: '에가 마스크팩 추천' },
  ];
  const y2 = await E.collectBrands({ ...live, brands: [{ brand: '에가', search_terms: ['에가'] }] }, fakeHttp({ videos: kr, datalab: { '에가': {} } }));
  assert.equal(y2.results[0].yt_matched, 2);
  assert.equal(y2.weekly.filter(x => x.metric === 'mentions').reduce((a, x) => a + x.value, 0), 2);
  assert(y2.weekly.filter(x => x.metric === 'mentions').every(x => x.count_method === E.COLLECT.yt_count_method));
  assert(!y2.links.some(l => l.url.includes('k2')));
  ok('Y2: 한글이 없는 영상(해외 동명이인)은 세지 않음, 설명에만 한글이 있어도 셈, 근거 링크도 한국어만');

  // Y7: 지난 v2 기록이 13주 다 있으면 최근 3주만 검색하고 그 전 주는 기록을 씀
  const WK = ctx.period.weeks;
  const prev = WK.slice(0, 13).map((w, i) => ({ brand: '메노킨', week_start: w, source: 'youtube', metric: 'mentions', value: 7, count_method: E.COLLECT.yt_count_method }));
  const recentVids = WK.slice(13).map((w, i) => ({ id: `r${i}`, brandText: '메노킨', date: addDays(w, 1), title: '메노킨 버블팩', desc: '' }));
  const y7 = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prev }, fakeHttp({ videos: recentVids, datalab: { '메노킨': {} } }));
  assert.equal(y7.nodes['③ 준비'].length, 1); assert.equal(y7.nodes['③ 준비'][0].json.win_weeks, 3);
  assert.equal(y7.results[0].yt_mode, 'recent');
  const mv = y7.weekly.filter(x => x.metric === 'mentions').sort((a, b) => a.week_start.localeCompare(b.week_start)).map(x => x.value);
  assert.deepEqual(mv, [...Array(13).fill(7), 1, 1, 1]);
  const y7old = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prev.map(r => ({ ...r, count_method: '' })) }, fakeHttp({ videos: recentVids, datalab: { '메노킨': {} } }));
  assert.equal(y7old.nodes['③ 준비'][0].json.win_weeks, 16); assert.equal(y7old.results[0].yt_mode, 'full');
  const y7gap = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prev.slice(1) }, fakeHttp({ videos: recentVids, datalab: { '메노킨': {} } }));
  assert.equal(y7gap.nodes['③ 준비'][0].json.win_weeks, 16);
  ok('Y7: 지난 기록(같은 count_method)이 다 있으면 최근 3주만 세고 그 전 13주는 기록으로, 옛 방식 기록뿐이거나 빈 주가 있으면 16주 전체');
  // 12/14 v3: 최근 3주만 셀 때도 검색 기간은 16주 (3주 기간 검색은 같은 주가 19% 더 나와 G가 부풂)
  const q7 = y7.nodes['③ 준비'][0].json;
  assert.equal(q7.publishedAfter, `${addDays(WK[0], -1)}T15:00:00Z`); assert.equal(q7.count_from, `${addDays(WK[13], -1)}T15:00:00Z`);
  assert.equal(E.COLLECT.yt_count_method, 'v3');
  // 최근 3주에 영상 80개(2쪽 분량, 3주 기준 94개 미만) + 그 전 13주에 매주 40개(520개): 3주 전을 지나면 멈추고, 3주 영상만 셈. 옛 영상 수로 큰 브랜드가 되지 않음
  const r120 = Array.from({ length: 80 }, (_, k) => ({ id: `n${k}`, brandText: '메노킨', date: addDays(WK[13], k % 21), title: '메노킨 버블팩', desc: '' }));
  const o520 = WK.slice(0, 13).flatMap((w, i) => Array.from({ length: 40 }, (_, k) => ({ id: `o${i}_${k}`, brandText: '메노킨', date: addDays(w, k % 7), title: '메노킨 팩', desc: '' })));
  const h7 = fakeHttp({ videos: [...r120, ...o520], datalab: { '메노킨': {} } });
  const y7b = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prev }, h7);
  const mv7 = y7b.weekly.filter(x => x.metric === 'mentions').sort((a, b) => a.week_start.localeCompare(b.week_start)).map(x => x.value);
  assert.equal(y7b.results[0].status, 'ok'); assert.equal(y7b.results[0].yt_big, 0);
  assert.deepEqual(mv7.slice(0, 13), Array(13).fill(7)); assert.equal(mv7.slice(13).reduce((a, x) => a + x, 0), 80);
  assert(h7.usage.youtube_units <= 3 * 100 + 10, h7.usage.youtube_units); // 첫 페이지 + 다음 1~2쪽에서 멈춤 (16주 전체면 10쪽)
  ok(`v3 (12/14): 최근 3주만 셀 때도 16주 기간으로 검색하고 3주 전을 지나면 멈춤, 3주 영상만 셈 (검색 ${Math.floor(h7.usage.youtube_units / 100)}번, 옛 영상 520개는 큰 브랜드 판정에 안 씀)`);
  // 12/14 승재: 최근 3주만 세는 브랜드도 큰 브랜드는 16주 합계(저장된 13주 + 센 3주)로 500개
  //   막 뜨는 브랜드 A: 앞 13주 130개(주 10개) + 최근 3주 120개 = 250개 → 큰 브랜드 아님 (예전엔 3주 120 > 94로 빠짐)
  const prevA = WK.slice(0, 13).map(w => ({ brand: '메노킨', week_start: w, source: 'youtube', metric: 'mentions', value: 10, count_method: E.COLLECT.yt_count_method }));
  const rA = Array.from({ length: 120 }, (_, k) => ({ id: `a${k}`, brandText: '메노킨', date: addDays(WK[13], k % 21), title: '메노킨 버블팩', desc: '' }));
  const oA = WK.slice(0, 13).flatMap((w, i) => Array.from({ length: 10 }, (_, k) => ({ id: `ao${i}_${k}`, brandText: '메노킨', date: addDays(w, k % 7), title: '메노킨 팩', desc: '' })));
  const yA = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prevA }, fakeHttp({ videos: [...rA, ...oA], datalab: { '메노킨': {} } }));
  assert.equal(yA.nodes['③ 준비'][0].json.prev_count, 130);
  assert.equal(yA.results[0].status, 'ok'); assert.equal(yA.results[0].yt_big, 0);
  assert.equal(yA.weekly.filter(x => x.metric === 'mentions').reduce((t, x) => t + x.value, 0), 250);
  // 같은 최근 3주 120개라도 앞 13주가 400개면 16주 520개 → 큰 브랜드
  const prevB = prevA.map(r => ({ ...r, value: 31 }));
  const yB = await E.collectBrands({ ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }], _prev_weekly: prevB }, fakeHttp({ videos: [...rA, ...oA], datalab: { '메노킨': {} } }));
  assert(yB.results[0].yt_big > 500, yB.results[0].yt_big);
  ok('최근 3주만 세는 브랜드도 큰 브랜드는 16주 합계로: 13주 130 + 3주 120 = 250은 점수에 넣고, 13주 403 + 3주 120 = 523은 큰 브랜드');
  // 12/14 두 숫자: ① mentions(브랜드명 검색만) ② mentions_full(브랜드명 + 대표 제품)
  {
    const mk = (n, d0, txt) => Array.from({ length: n }, (_, k) => ({ id: `${txt}${k}`, brandText: txt, date: addDays(d0, k % 20), title: txt === '메노킨' ? '메노킨 팩' : '#메노킨버블팩 리뷰', desc: '' }));
    const vids2 = [...mk(9, WK[13], '메노킨'), ...mk(6, WK[13], '메노킨 버블팩')];
    const mb = { brand: '메노킨', search_terms: ['메노킨', '메노킨 버블팩'], product: '버블팩' };
    const sum = (r, m) => r.weekly.filter(x => x.metric === m).slice(13).reduce((t, x) => t + x.value, 0);
    // (가) 최근 3주 브랜드인데 ② 앞 13주 기록이 없으면: 대표 제품 검색을 하지 않고 ①만 씀
    const g1 = fakeHttp({ videos: vids2, datalab: { '메노킨': {} } });
    const z1 = await E.collectBrands({ ...live, brands: [mb], _prev_weekly: prev }, g1);
    assert(!z1.nodes['③ 이어 받기 계획'].some(i => i.json.first)); assert(!z1.weekly.some(x => x.metric === 'mentions_full'));
    assert.equal(sum(z1, 'mentions'), 9); assert.equal(z1.results[0].yt_full, false);
    // (나) ② 앞 13주 기록도 있으면: 대표 제품까지 받아 ②를 이어 씀 (앞 13주는 ② 기록, 최근 3주는 ① 9 + 대표 제품으로만 나온 6)
    const prevF = prev.map(r => ({ ...r, metric: 'mentions_full', value: 9 }));
    const z2 = await E.collectBrands({ ...live, brands: [mb], _prev_weekly: [...prev, ...prevF] }, fakeHttp({ videos: vids2, datalab: { '메노킨': {} } }));
    assert.deepEqual(z2.nodes['③ 이어 받기 계획'].filter(i => i.json.first).map(i => i.json.q), ['메노킨 버블팩']);
    const f16 = z2.weekly.filter(x => x.metric === 'mentions_full');
    assert.equal(f16.length, 16); assert.deepEqual(f16.slice(0, 13).map(x => x.value), Array(13).fill(9)); assert.equal(sum(z2, 'mentions_full'), 15);
    assert.equal(sum(z2, 'mentions'), 9);
    // (다) 16주 브랜드인데 대표 제품 검색을 끝까지 못 받으면(예산): ②는 안 씀
    const z3 = await E.collectBrands({ ...live, brands: [mb], yt_used_units: 10000 - 300 - 100 }, fakeHttp({ videos: vids2, datalab: { '메노킨': {} } }));
    assert.equal(z3.nodes['③ 준비'].length, 1); assert(!z3.weekly.some(x => x.metric === 'mentions_full')); assert(z3.weekly.some(x => x.metric === 'mentions'));
    ok('두 숫자 (12/14): ①은 언제나, ②는 대표 제품 검색을 끝까지 받았고 최근 3주만 셌다면 ② 앞 13주 기록도 있을 때만 (없으면 대표 제품 검색도 안 함)');
  }

  // Y5: 예산(85번)을 첫 페이지가 다 쓰면 다음 페이지가 필요한 검색은 버림, 브랜드명 검색을 못 하면 실패
  const YB = E.COLLECT.yt_live_budget_units / 100;
  const B = Array.from({ length: YB + 1 }, (_, i) => ({ brand: `브랜드${String(i).padStart(2, '0')}`, search_terms: [`브랜드${String(i).padStart(2, '0')}`] }));
  const vb = [...Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, brandText: '브랜드00', date: '2026-11-20', title: '브랜드00 마스크', desc: '' })),
              { id: 'z1', brandText: '브랜드01', date: '2026-11-20', title: '브랜드01 마스크', desc: '' }];
  const y5 = await E.collectBrands({ ...live, brands: B }, fakeHttp({ videos: vb, datalab: Object.fromEntries(B.map(b => [b.brand, {}])) }));
  const r00 = y5.results.find(x => x.brand === '브랜드00'), r01 = y5.results.find(x => x.brand === '브랜드01'), r70 = y5.results.find(x => x.brand === `브랜드${String(YB).padStart(2, '0')}`);
  assert.equal(y5.nodes['③ 준비'].length, YB);
  assert.equal(r00.status, 'failed'); assert(r00.errors[0].includes('끝까지 못 받음'));
  assert.equal(r01.status, 'ok');
  assert.equal(r70.status, 'failed'); assert(r70.errors[0].includes('못 함'));
  assert(y5.usage == null || true);
  ok('Y5: 첫 페이지로 예산을 다 쓰면 다음 페이지가 필요한 검색은 버리고(반만 센 숫자 안 씀), 브랜드명 검색을 못 한 브랜드는 실패');
  assert.equal(me.failed_sources, 'naver_datalab');
  assert(!f1.weekly.some(x => x.brand === '메노킨' && x.source === 'naver_datalab'));
  assert.equal(f1.weekly.filter(x => x.brand === '메노킨' && x.source === 'youtube' && x.metric === 'mentions').length, 16);
  assert.equal(f1.weekly.filter(x => x.brand === '메노킨' && x.source === 'youtube' && x.metric === 'mentions_full').length, 16, '대표 제품이 없으면 ② = ①');
  ok('데이터랩 실패 → 그 브랜드 데이터랩 행 안 씀, status failed');
  await assert.rejects(E.collectBrands(live, fakeHttp({ fail: { yt: '' } })), /모든 브랜드 YouTube 실패/);
  ok('모든 브랜드 YouTube 실패(할당량 소진 등)면 멈춤 → WF-E 알림');
  const f2 = await E.collectBrands({ ...live, brands: [live.brands[1]] }, fakeHttp({ videos: vids.filter(v => v.date >= '2026-08-17'), datalab: { '메노킨': {} }, fail: { videos: true } }));
  assert.equal(f2.results[0].status, 'ok');
  assert(f2.results[0].errors.some(e => e.includes('videos.list')));
  ok('videos.list 실패 시 검색 결과 설명으로 판정하고 경고만 남김');

  console.log('③ 라이브 근거 링크');
  const lv = [];
  for (let i = 0; i < 24; i++) lv.push({ id: `L${i}`, brandText: '메노킨', date: addDays('2026-11-30', -i * 3), title: `메노킨 버블팩 ${i}`,
    desc: i < 7 ? '협찬 https://x.kr/p?utm_source=youtube&utm_medium=video' : '내돈내산' });
  lv.push({ id: 'future', brandText: '메노킨', date: '2026-12-09', title: '메노킨 미래 영상', desc: '' });
  const shard = [
    { id: 's1', brandText: '샤르드', date: '2026-11-20', title: '샤르드 멜라필 마스크 후기', desc: '' },
    { id: 's2', brandText: '샤르드', date: '2026-11-21', title: '샤르드 그 의미', desc: '단어 이야기' },
  ];
  const naver = {
    'naver_blog|메노킨': [
      { title: '<b>메노킨</b> 버블팩 써봄', link: 'https://blog.naver.com/a/1', description: '모공 <b>메노킨</b>', postdate: '20261201' },
      { title: '다른 글', link: 'https://blog.naver.com/a/2', description: '상관없음', postdate: '20261130' },
      { title: '메노킨 미래 글', link: 'https://blog.naver.com/a/3', description: '', postdate: '20261210' },
    ],
    'naver_cafe|메노킨': [{ title: '메노킨 어디서 사요', link: 'https://cafe.naver.com/x/9', description: '', cafename: '파우더룸' }],
  };
  const lvIn = { ...live, brands: [{ brand: '메노킨', search_terms: ['메노킨'] }, { brand: '샤르드', search_terms: ['샤르드'] }] };
  const L = await E.collectBrands(lvIn, fakeHttp({ videos: [...lv, ...shard], datalab: { '메노킨': { _sunday: 1, '2026-11-30': 77 }, '샤르드': {} }, naver }));
  const yl = L.links.filter(x => x.brand === '메노킨' && x.source === 'youtube');
  assert.equal(yl.length, 20);
  assert.equal(yl[0].url, 'https://www.youtube.com/watch?v=L0');
  assert(!L.links.some(x => x.url.includes('future') || x.url.endsWith('/a/3')));
  ok('YouTube 근거 최신 20개, 기간 밖(미래) 글 제외');
  assert.equal(yl[0].has_utm, true); assert.equal(yl.find(x => x.url.endsWith('L8')).has_utm, false);
  assert.equal(yl[0].views, '1234');
  assert(/^L[0-9a-f]{8}$/.test(yl[0].link_id));
  const again = await E.collectBrands(lvIn, fakeHttp({ videos: [...lv, ...shard], datalab: { '메노킨': {}, '샤르드': {} }, naver }));
  assert.equal(again.links.find(x => x.url === yl[0].url).link_id, yl[0].link_id);
  ok('has_utm·조회수, link_id는 URL로 정해져 다시 돌려도 같음');
  assert.deepEqual(L.links.filter(x => x.source !== 'youtube').map(x => [x.source, x.published_at]), [['naver_blog', '2026-12-01'], ['naver_cafe', '']]);
  assert.equal(L.links.find(x => x.source === 'naver_blog').title, '메노킨 버블팩 써봄');
  ok('블로그·카페 근거: 브랜드명 없는 글 제외, 태그 제거, 카페는 날짜 비움');
  assert.equal(L.weekly.find(x => x.brand === '메노킨' && x.source === 'naver_datalab' && x.week_start === '2026-11-30').value, 77);
  ok('데이터랩이 일요일 시작 주로 줘도 가까운 월요일에 맞춤');
  const sh = L.weekly.filter(x => x.brand === '샤르드' && x.source === 'youtube' && x.metric === 'mentions').reduce((s, x) => s + x.value, 0);
  assert.equal(sh, 1);
  ok('샤르드는 멜라필·마스크가 같이 있는 영상만 셈 (SPEC 7장)');

  // 승재님 근거 고르기에 그대로 넣기
  const ctxL = E.runTeam('settings.js', { '상수': [{ sheet_id: 'S' }] }, [{ key: 'run_date', value: live.run_date }])[0];
  const ev = E.runTeam('b_evidence.js', { '설정 정리': [ctxL], '④ 점수': [{ brand: '메노킨', rank: 1, G: 3, S: 2, mentions_4w: 9 }] }, L.links);
  // 최근 4주(11/09~)만: YouTube 11/30~11/09 8개 + 블로그 1 + 이번 실행에 받은 날짜 모름 카페 1
  assert.equal(ev[0].evidence_count, 10);
  assert(ev[0].risks.includes('광고 비중 높음'));
  const oldCafe = L.links.map(x => x.source === 'naver_cafe' ? { ...x, run_date: '2026-11-30' } : x);
  assert.equal(E.runTeam('b_evidence.js', { '설정 정리': [ctxL], '④ 점수': [{ brand: '메노킨', rank: 1, G: 3, S: 2, mentions_4w: 9 }] }, oldCafe)[0].evidence_count, 9,
    '날짜 모르는 카페 근거는 이번 실행에 받은 것만');
  ok(`b_evidence.js가 그대로 읽음: 근거 ${ev[0].evidence_count}개, 리스크 ${ev[0].risks.join(', ')}`);
  const fn = await E.collectBrands(lvIn, fakeHttp({ videos: lv, datalab: { '메노킨': {}, '샤르드': {} }, naver, fail: { naver: 'naver_cafe' } }));
  assert.equal(fn.results[0].status, 'ok');
  assert(fn.results[0].errors.some(e => e.startsWith('naver_cafe 근거')));
  ok('근거 검색 실패는 경고만 (점수용 weekly는 그대로)');

  // 12/14 승재: 100개 받고 → 거르고(브랜드명·4주·거래 카페) → 블로그(카페)마다 나눠 20개, 검색어 2개(브랜드, 브랜드 + 카테고리)
  {
    const pd = d => d.replace(/-/g, '');
    const blog = [];
    // 실행일(12/07) 새벽 글 30개: 예전엔 10개만 받아 이것만 보고 전부 버렸던 경우 → 이제 근거로 씀 (위쪽은 실행일까지)
    for (let i = 0; i < 30; i++) blog.push({ title: `달바 새벽 ${i}`, link: `https://blog.naver.com/hot${i % 3}/${i}`, bloggerlink: `blog.naver.com/hot${i % 3}`, description: '달바 마스크', postdate: '20261207' });
    for (let i = 0; i < 20; i++) blog.push({ title: `달바 지난주 ${i}`, link: `https://blog.naver.com/w${i}/1`, bloggerlink: `blog.naver.com/w${i}`, description: '', postdate: pd(addDays('2026-12-06', -i)) });
    blog.push({ title: '달바 미래', link: 'https://blog.naver.com/f/1', bloggerlink: 'blog.naver.com/f', description: '', postdate: '20261208' });
    blog.push({ title: '달바 옛날', link: 'https://blog.naver.com/o/1', bloggerlink: 'blog.naver.com/o', description: '', postdate: '20261001' });
    const cafe = [
      { title: '달바 팔아요', link: 'https://cafe.naver.com/joonggonara/1', cafeurl: 'https://cafe.naver.com/joonggonara', cafename: '중고나라', description: '' },
      { title: '달바 득템', link: 'https://cafe.naver.com/fish/1', cafeurl: 'https://cafe.naver.com/fish', cafename: '붕어중고마켓', description: '' },
      { title: '달바 후기', link: 'https://cafe.naver.com/pr/1', cafeurl: 'https://cafe.naver.com/pr', cafename: '파우더룸', description: '' },
      { title: '달바 옛 후기', link: 'https://cafe.naver.com/pr/0', cafeurl: 'https://cafe.naver.com/pr', cafename: '파우더룸', description: '' },
      { title: '달바 질문', link: 'https://cafe.naver.com/mom/1', cafeurl: 'https://cafe.naver.com/mom', cafename: '맘카페', description: '' },
    ];
    const naver2 = { 'naver_blog|달바': blog, 'naver_cafe|달바': cafe,
      // 이름이 흔한 단어인 브랜드: 브랜드명만 검색하면 철새 글, '브랜드 + 카테고리'에서 화장품 글
      'naver_blog|랩고니': [{ title: '큰고니 철새', link: 'https://blog.naver.com/bird/1', description: '고니', postdate: '20261205' }],
      'naver_blog|랩고니 마스크팩': [{ title: '랩고니 마스크팩 후기', link: 'https://blog.naver.com/lg/1', bloggerlink: 'blog.naver.com/lg', description: '', postdate: '20261204' }],
      'naver_blog|달바 마스크팩': [blog[0], { title: '달바 마스크팩 추가', link: 'https://blog.naver.com/x9/1', bloggerlink: 'blog.naver.com/x9', description: '', postdate: '20261203' }] };
    const cafePosts = [
      { url: 'https://cafe.naver.com/pr/1', first_seen: '2026-12-05', date_known: 'true' },
      { url: 'https://cafe.naver.com/pr/0', first_seen: '2026-10-02', date_known: 'true' },
      { url: 'https://cafe.naver.com/mom/1', first_seen: '2026-12-12', date_known: 'false' },
    ];
    const inp2 = { ...live, category_name: '마스크팩', _cafe_posts: cafePosts,
      brands: [{ brand: '달바', search_terms: ['달바'] }, { brand: '랩고니', search_terms: ['랩고니'] }] };
    const R2 = await E.collectBrands(inp2, fakeHttp({ datalab: { '달바': {}, '랩고니': {} }, naver: naver2 }));
    const db = R2.links.filter(x => x.brand === '달바' && x.source === 'naver_blog');
    assert.equal(db.length, 20, '블로그 20개');
    assert(db.some(x => x.published_at === '2026-12-07'), '실행일 새벽 글도 근거로 씀');
    assert(!db.some(x => x.url.endsWith('/f/1') || x.url.endsWith('/o/1')), '실행일 뒤·4주 전 글은 뺌');
    const owners = new Set(db.slice(0, 20).map(x => x.url.split('/')[3]));
    assert(owners.size >= 15, `한 블로그에 몰리지 않게: 서로 다른 블로그 ${owners.size}곳`);
    assert(db.some(x => x.url.endsWith('/x9/1')), "'브랜드 + 카테고리' 검색 결과도 합침");
    assert.equal(new Set(db.map(x => x.url)).size, db.length, '두 검색어에 같은 글은 하나만');
    const dc = R2.links.filter(x => x.brand === '달바' && x.source === 'naver_cafe');
    assert.deepEqual(dc.map(x => [x.url.split('/')[3], x.published_at]), [['pr', '2026-12-05'], ['mom', '']], '거래 카페(중고나라·이름에 중고) 빼고, 카페 탭 날짜를 붙이고, 4주 전 글은 뺌');
    assert(dc.every(x => x.run_date === live.run_date));
    const lg = R2.links.filter(x => x.brand === '랩고니');
    assert.deepEqual(lg.map(x => x.title), ['랩고니 마스크팩 후기'], '흔한 이름은 브랜드 + 카테고리 검색으로 근거가 생김');
    assert(/블로그 20·카페 2/.test(R2.results.find(x => x.brand === '달바').nv_links));
    ok('근거: 100개 받고 거른 뒤 20개(실행일 새벽 글 포함, 4주 전·거래 카페 제외, 블로그마다 나눠서), 카페 날짜는 카페 탭, 브랜드 + 카테고리 검색 합침');
  }

  console.log('① 카테고리 수집');
  const cv = [
    { id: 'c1', brandText: '마스크팩', date: '2026-11-20', title: '이번 달 <b>마스크팩</b> &amp; 추천', desc: '메노킨, 리터니티' },
    { id: 'c2', brandText: '시트마스크', date: '2026-11-20', title: '시트 추천', desc: '' },
    { id: 'c3', brandText: '시트마스크', date: '2026-11-21', title: '중복될 영상', desc: '' },
    { id: 'c3', brandText: '마스크팩', date: '2026-11-21', title: '중복될 영상', desc: '' },
  ];
  const C = await E.collectCategory(ctx, fakeHttp({ videos: cv }));
  assert.deepEqual(C.posts.map(p => p.url).sort(), ['c1', 'c2', 'c3'].map(i => `https://www.youtube.com/watch?v=${i}`).sort()); // 블로그·카페는 ①에서 안 받음 (WF-F·WF-G)
  assert(C.posts.every(p => p.source === 'youtube'));
  assert.equal(C.posts.find(p => p.url.endsWith('c1')).title, '이번 달 마스크팩 & 추천');
  assert.equal(C.summary.status, 'ok');
  ok(`posts ${C.posts.length}개: YouTube만, 4주 밖 글 제외, 같은 URL 하나만, 태그 제거 (블로그·카페는 WF-F·WF-G가 매일)`);
  const batches = E.runTeam('a_pick_posts.js', { '설정 정리': [ctx] }, C.posts);
  assert.equal(batches[0].posts.length, C.posts.length);
  ok('승재님 a_pick_posts.js가 posts 행을 그대로 읽음');
  const ytReq = C.nodes['① YouTube 요청'][0].json;
  assert.equal(ytReq.publishedAfter, `${addDays(ctx.period.posts_from, -1)}T15:00:00Z`);
  ok(`YouTube 기간 = 한국 시간 ${ctx.period.posts_from} 0시 ~ ${ctx.period.posts_to} 24시`);
  const Cp = await E.collectCategory(ctx, fakeHttp({ videos: cv, fail: { yt: '시트' } }));
  assert.equal(Cp.summary.status, 'partial');
  ok('검색어 일부 실패는 partial로 진행');
  await assert.rejects(E.collectCategory(ctx, fakeHttp({ fail: { yt: '마스크', naver: 'naver_blog' } })).then(async () => {
    // 모든 소스 실패
    const h = fakeHttp(); h.ytSearch = h.naverSearch = async () => { throw new Error('500'); };
    return E.collectCategory(ctx, h);
  }), /① 카테고리 수집 실패/);
  ok('전부 실패해 글이 0개면 멈춤 → WF-E 알림');

  console.log('올영 랭킹 (뷰틱스랩 페이지 파싱)');
  // 실제 페이지와 같은 표 구조 (td: 순위·변동 / 이미지 / 상품명 / 브랜드 / 가격 / 평점 / 리뷰수 + 증가)
  const row = (r, mark, prod, brand, price, rating, rev, add, id) => `<tr class="hover:bg-gray-50"><td><div><span>${r}</span>${mark}</div></td>`
    + `<td><img src="https://image.oliveyoung.co.kr/x/${id}47ko.jpg" alt="${prod}"/></td><td><span>${prod}</span></td><td>${brand}</td>`
    + `<td><div><div>₩<!-- -->${price}</div></div></td><td><span>⭐</span> <!-- -->${rating}</td><td>${rev}<span> + ${add}</span></td></tr>`;
  const page = (title, rows) => `<html><head><title>${title}</title></head><body><table><tbody class="divide-y">${rows.join('')}</tbody></table></body></html>`;
  const pages = {
    '2026-11-23': page('페이셜팩 2026.11.23 ~ 29 TOP 100 | 뷰틱스랩', [
      row(1, '<span>▲ <!-- -->4</span>', '[1위 원조 버블팩] 메노킨 30초 퀵 버블 마스크 &amp; 증정', '메노킨', '25,300', '4.8', '27,932', '183', 'A000000234422'),
      row(2, '<span>▼ <!-- -->2</span>', '토르홉 솔트마스크', '토르홉', '23,500', '4.7', '7,902', '146', 'A000000267258'),
      row(3, '<span>-</span>', '넘버즈인 프렙 버블팩', '넘버즈인', '18,900', '4.8', '4,958', '0', 'A000000257072')]),
  };
  const oyHttp = { async page(r) { if (!pages[r.week_start]) throw new Error('404 Not Found'); return { data: pages[r.week_start] }; } };
  const oy = await E.collectOy({ run_date: '2026-12-07' }, oyHttp);
  assert.deepEqual(oy.nodes['올영 랭킹 요청'].map(x => x.json.url), [
    'https://beauticslab.com/marketing/weekly-rankings/2026/49/facial-pack', 'https://beauticslab.com/marketing/weekly-rankings/2026/48/facial-pack']);
  ok('실행일(월) 기준 지난주·그 전 주를 ISO 주차 주소로 요청 (2026-11-30 → 2026/49)');
  assert.deepEqual(oy.missing, ['2026-11-30']);
  assert.equal(oy.rows.length, 3);
  assert.deepEqual(oy.rows.map(r => [r.key, r.rank, r.rank_change, r.brand]), [
    ['2026-11-23|1', 1, 4, '메노킨'], ['2026-11-23|2', 2, -2, '토르홉'], ['2026-11-23|3', 3, 0, '넘버즈인']]);
  const r1 = oy.rows[0];
  assert.equal(r1.product, '[1위 원조 버블팩] 메노킨 30초 퀵 버블 마스크 & 증정');
  assert.deepEqual([r1.product_id, r1.price, r1.rating, r1.reviews, r1.reviews_added], ['A000000234422', 25300, 4.8, 27932, 183]);
  ok('순위·변동(▲+/▼−/-0)·브랜드·상품명·상품번호·가격·평점·리뷰 수, 아직 안 올라온 주(404)는 건너뜀');
  const back = await E.collectOy({ run_date: '2026-12-07', oy_weeks: ['2026-11-16', '2026-11-23'] }, oyHttp);
  assert.deepEqual(back.missing, ['2026-11-16']); assert.equal(back.rows.length, 3);
  ok('지난 주들을 한꺼번에 받을 때(oy_weeks)도 같은 코드');

  console.log('\n모두 통과');
})().catch(e => { console.error('✗', e); process.exit(1); });
