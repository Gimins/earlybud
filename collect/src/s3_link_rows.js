// ③ 브랜드별 재수집 6/7 — links 탭에 쓸 행 펼치기 (기준 키: url). 같은 URL은 처음 것 하나만
const seen = new Set();
const rows = $('③ 브랜드 행 만들기').all().flatMap(i => i.json._links || [])
  .filter(r => r.url && !seen.has(r.url) && seen.add(r.url));
return rows.length ? rows.map(r => ({ json: r })) : [{ json: { _none: true } }];
