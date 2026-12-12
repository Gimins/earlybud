// WF-F 블로그 매일 수집 3/3 — blog_posts 탭 행 만들기: 묶음별 LLM 결과를 글마다 펼친다.
// - 브랜드가 없는 글도 저장한다 (brands_json = []) → 다음 날 다시 읽지 않음
// - LLM이 실패한 묶음은 저장하지 않는다 → 다음 날 최신 1,000개 안에 있으면 다시 읽음
// 칸: url · published_at · query · title · brands(사람이 보는 이름 목록) · brands_json([{brand, as_written, product}]) · collected_at
const batches = $('새 글 고르기').all().map(i => i.json);
const res = $input.all();
const now = kstNow();
const rows = [];
let failed = 0;
batches.forEach((b, i) => {
  const r = (res[i] || {}).json || {};
  const o = r.output;
  if (!o || r.error || !Array.isArray(o.items)) { failed++; return; }
  const byPost = new Map();
  for (const row of o.items) {
    const pid = String(row.post_id ?? '').trim();
    const list = (row.brands || []).map(x => ({ brand: String(x.brand ?? '').normalize('NFKC').trim(), as_written: String(x.as_written ?? '').normalize('NFKC').trim(), product: String(x.product ?? '').normalize('NFKC').trim() })).filter(x => x.brand);
    byPost.set(pid, (byPost.get(pid) || []).concat(list));
  }
  for (const p of b.posts) {
    const list = byPost.get(p.post_id) || [];
    rows.push({ url: p.url, published_at: p.date, query: p.query, title: p.title,
                brands: [...new Set(list.map(x => x.brand))].join(', '), brands_json: JSON.stringify(list), collected_at: now });
  }
});
if (batches.length && failed === batches.length) throw new Error(`브랜드 추출이 모든 묶음에서 실패 (${failed}개): LLM 키·한도 확인`);
return rows.map(json => ({ json }));
