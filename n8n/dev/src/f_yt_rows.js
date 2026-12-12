// WF-H YouTube 매일 수집 3/3 — youtube_posts 탭 행 만들기 (입력: AI 결과 모으기 [{ posts, output | error }])
// - 브랜드가 없는 영상도 저장 (brands_json = []) → 다시 읽지 않음
// - 끝까지 LLM이 실패한 영상은 status = llm_failed로 저장 → 다음 수집에서 그 영상만 다시 (최대 3번)
// 칸: url · published_at · query · channel · title · brands · brands_json · status(ok / llm_failed) · tries · collected_at  (url 기준 덮어쓰기)
const pairs = $input.all().map(i => i.json).filter(p => Array.isArray(p.posts));
const now = kstNow();
const rows = [];
let failed = 0;
pairs.forEach(b => {
  const o = b.output;
  const base = p => ({ url: p.url, published_at: p.date, query: p.query, channel: p.channel, title: p.title });
  if (!o || b.error || !Array.isArray(o.items)) {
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
if (pairs.length && failed === pairs.length && pairs.some(p => p.posts.length)) throw new Error(`브랜드 추출이 모든 묶음에서 실패 (${failed}개): LLM 키·한도 확인`);
return rows.map(json => ({ json }));
