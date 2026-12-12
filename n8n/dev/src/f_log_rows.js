// 수집 기록 만들기: 새 글 고르기의 키워드별 결과(stats.by_query) → collect_log 탭에 한 줄씩 (검색 직후, AI 추출 전)
// status: ok = 검색 성공 · failed = 검색 일부라도 실패 · gap = 지난번과 이어지지 않음(블로그·카페) 또는 500개 넘어 잘림(YouTube)
// 다음 수집과 월요일 WF-A가 이 기록으로 '오늘 성공했나', 'YouTube는 어디까지 받았나'를 본다. 나중에 실패 알림·메일 수집 현황에도 씀
const st = (($('새 글 고르기').first() || {}).json || {}).stats || {};
let trigger = 'schedule';
try { if ($('WF-A가 부름').first()) trigger = 'WF-A'; } catch (e) {}
try { if ($('수동 실행').first()) trigger = 'manual'; } catch (e) {}
const run_at = kstNow();
const run_date = run_at.slice(0, 10);
const gapQ = new Set((st.gaps || []).map(g => g.q));
return (st.by_query || []).map(b => ({ json: {
  key: `${run_at}|${st.source}|${b.q}`, run_at, run_date, source: st.source, query: b.q, trigger,
  window_from: b.window_from || '', window_to: b.window_to || '',
  requests: b.requests, searches: b.searches ?? b.requests, errors: b.errors, received: b.received, new_posts: b.new_posts,
  status: b.errors ? 'failed' : gapQ.has(b.q) ? 'gap' : 'ok',
} }));
