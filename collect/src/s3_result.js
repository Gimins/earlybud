// ③ 브랜드별 재수집 7/7 — 돌려줄 것: 브랜드마다 { brand, status, weekly_rows, link_rows } (n8n/README.md "③ 재수집")
// 모든 브랜드의 YouTube가 실패했으면(할당량 소진 등) 워크플로를 멈춘다 → WF-E가 Slack에 [오류]
const res = $('③ 브랜드 행 만들기').all().map(i => {
  const { _weekly, _links, ...r } = i.json;
  return r;
});
if (res.length && res.every(r => r.failed_sources.includes('youtube'))) {
  throw new Error(`③ 재수집: 모든 브랜드 YouTube 실패 — ${res[0].errors[0] || ''}`);
}
return res.map(r => ({ json: r }));
