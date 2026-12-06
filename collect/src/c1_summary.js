// ① 카테고리 수집 4/4 — 요약. 전부 실패해서 글이 0개면 워크플로를 멈춘다 (WF-E가 Slack에 [오류]를 보냄)
const rows = $('① posts 행 만들기').all().map(i => i.json).filter(r => !r._none);
const errs = [...$('① YouTube 검색').all(), ...$('① 네이버 검색').all()].filter(i => isErr(i.json)).map(i => errText(i.json));
if (!rows.length && errs.length) throw new Error(`① 카테고리 수집 실패: ${errs[0]}`);
const by = {};
for (const r of rows) by[r.source] = (by[r.source] || 0) + 1;
// 카페: 검색으로 받은 글 수 → 거르고 남은 글 수 (중고·게임 카페 제외, 카페당 상한, 같은 URL)
const nvReq = $('① 네이버 요청').all().map(i => i.json);
const cafeRaw = $('① 네이버 검색').all().filter(i => !isErr(i.json) && (nvReq[pairedIndex(i)] || {}).source === 'naver_cafe')
  .reduce((s, i) => s + (i.json.items || []).length, 0);
return [{ json: { step: '① 카테고리 수집', status: errs.length ? 'partial' : 'ok', posts: rows.length, by_source: by,
                  cafe_filter: `${cafeRaw} → ${by.naver_cafe || 0}`,
                  errors: errs.slice(0, 5), period: `${$('설정 정리').first().json.period.posts_from} ~ ${$('설정 정리').first().json.period.posts_to}` } }];
