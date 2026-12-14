// ③ 브랜드별 재수집 3/8 — 검색 결과(첫 페이지 + 다음 페이지)의 영상 ID를 50개씩 묶어 videos.list 요청으로 (설명란 전체·조회수·댓글 수)
// 검색 결과 설명은 앞부분만 잘려 있어서 브랜드명·utm·한글 여부를 놓친다 (SPEC 3장 4)
const pages = [...$('③ YouTube 1쪽').all(), ...safeAll('③ YouTube 다음 쪽'), ...safeAll('③ YouTube 이어 받기')];
const ids = [...new Set(pages.filter(i => !isErr(i.json))
  .flatMap(i => (i.json.items || []).map(v => v.id && v.id.videoId).filter(Boolean)))];
const out = [];
for (let i = 0; i < ids.length; i += 50) out.push({ json: { ids: ids.slice(i, i + 50).join(',') } });
// 영상이 하나도 없으면 없는 ID로 한 번 불러 빈 결과를 받는다 (노드 사슬이 끊기지 않게, 1유닛)
return out.length ? out : [{ json: { ids: '_none_' } }];
