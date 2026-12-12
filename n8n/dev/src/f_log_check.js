// 수집 기록 확인 (블로그·카페·YouTube 요청 앞에 붙음, SOURCE는 build.py가 넣음)
// - collect_log 탭에서 이 채널의 키워드별 기록을 읽는다
// - 월요일 WF-A가 부른 경우: 오늘 이미 성공한 키워드는 건너뛴다 (같은 기간을 다시 받느라 한도를 쓰지 않게. 12/12 승재 결정: 세 채널 같은 규칙)
const _logRows = (() => { try { return $('collect_log 읽기').all().map(i => i.json).filter(r => String(r.source ?? '') === SOURCE); } catch (e) { return []; } })();
let _byWFA = false;
try { _byWFA = !!$('WF-A가 부름').first(); } catch (e) { _byWFA = false; }
const _todayK = kstNow().slice(0, 10);
const okToday = q => _logRows.some(r => r.query === q && String(r.run_date) === _todayK && String(r.status) === 'ok');
const lastOkTo = q => _logRows.filter(r => r.query === q && String(r.status) === 'ok' && r.window_to).map(r => String(r.window_to)).sort().pop() || '';
const queriesToRun = qs => _byWFA ? qs.filter(q => !okToday(q)) : qs;
