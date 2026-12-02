// ③ 브랜드별 재수집 6/7 — weekly 탭에 쓸 행 펼치기. key = brand|week_start|source|metric (SPEC 9장 "시트 쓰기")
// n8n 시트 노드는 기준 칼럼을 하나만 받아서 key 칼럼을 둔다. 행이 없으면 { _none } → 다음 IF가 쓰기를 건너뜀
const rows = $('③ 브랜드 행 만들기').all().flatMap(i => i.json._weekly || []);
return rows.length
  ? rows.map(r => ({ json: { ...r, key: `${r.brand}|${r.week_start}|${r.source}|${r.metric}` } }))
  : [{ json: { _none: true } }];
