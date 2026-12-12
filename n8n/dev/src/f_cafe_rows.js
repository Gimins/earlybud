// WF-G 카페 매일 수집 3/3 — cafe_posts 탭 행 만들기: 묶음별 LLM 결과를 글마다 펼친다.
// - 브랜드가 없는 글도 저장한다 (brands_json = []) → 다시 읽지 않음
// - LLM이 실패한 묶음도 status = llm_failed로 저장한다 → 다음 수집에서 그 글만 다시 LLM에 (최대 3번).
//   저장하지 않으면 '저장된 글 아래는 받지 않는' 규칙 때문에 다음 수집에서 영영 빠짐 (12/12)
// 칸: url · first_seen(처음 본 날) · date_known(첫날 받은 옛 글은 false → 세지 않음) · query · cafe_id · cafename · title · brands · brands_json · status(ok / llm_failed) · tries · collected_at
// cafe_posts 쓰기는 url 기준 덮어쓰기라 다시 읽은 글은 같은 줄이 고쳐짐
const batches = $('새 글 고르기').all().map(i => i.json);
const res = $input.all();
const now = kstNow();
const rows = [];
let failed = 0;
batches.forEach((b, i) => {
  const r = (res[i] || {}).json || {};
  const o = r.output;
  const base = p => ({ url: p.url, first_seen: p.first_seen, date_known: p.date_known, query: p.query, cafe_id: p.cafe_id, cafename: p.cafename, title: p.title });
  if (!o || r.error || !Array.isArray(o.items)) {
    failed++;
    for (const p of b.posts) rows.push({ ...base(p), brands: '', brands_json: '', status: 'llm_failed', tries: (Number(p.tries) || 0) + 1, collected_at: now });
    return;
  }
  const byPost = new Map();
  for (const row of o.items) {
    const pid = String(row.post_id ?? '').trim();
    const list = (row.brands || []).map(x => ({ brand: String(x.brand ?? '').normalize('NFKC').trim(), as_written: String(x.as_written ?? '').normalize('NFKC').trim(), product: String(x.product ?? '').normalize('NFKC').trim() })).filter(x => x.brand);
    byPost.set(pid, (byPost.get(pid) || []).concat(list));
  }
  for (const p of b.posts) {
    const list = byPost.get(p.post_id) || [];
    rows.push({ ...base(p), brands: [...new Set(list.map(x => x.brand))].join(', '), brands_json: JSON.stringify(list), status: 'ok', tries: (Number(p.tries) || 0) + 1, collected_at: now });
  }
});
if (batches.length && failed === batches.length) throw new Error(`브랜드 추출이 모든 묶음에서 실패 (${failed}개): LLM 키·한도 확인`); // 저장 안 함 → 다음 수집에서 맨 위 새 글로 다시
return rows.map(json => ({ json }));
