// ① 카테고리 수집 3/3 — 요약 (YouTube만. 블로그·카페는 WF-F·WF-G). 전부 실패해서 글이 0개면 워크플로를 멈춘다 (WF-E가 Slack에 [오류]를 보냄)
const rows = $('① posts 행 만들기').all().map(i => i.json).filter(r => !r._none);
const errs = $('① YouTube 검색').all().filter(i => isErr(i.json)).map(i => errText(i.json));
if (!rows.length && errs.length) throw new Error(`① 카테고리 수집 실패: ${errs[0]}`);
const by = {};
for (const r of rows) by[r.source] = (by[r.source] || 0) + 1;
return [{ json: { step: '① 카테고리 수집', status: errs.length ? 'partial' : 'ok', posts: rows.length, by_source: by,
                  errors: errs.slice(0, 5), period: `${$('설정 정리').first().json.period.posts_from} ~ ${$('설정 정리').first().json.period.posts_to}` } }];
