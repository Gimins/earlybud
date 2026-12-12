// WF-F 블로그 매일 수집 3/3 — blog_posts 탭 행 만들기: 묶음별 LLM 결과를 글마다 펼친다.
// - 브랜드가 없는 글도 저장한다 (brands_json = []) → 다음 날 다시 읽지 않음
// - 끝까지 AI가 실패한 글은 status = llm_failed로 저장 → 다음 수집에서 그 글만 다시 (최대 3번, 12/12 세 채널 같은 규칙)
// 칸: url · published_at · query · title · brands(사람이 보는 이름 목록) · brands_json([{brand, as_written, product}]) · status · tries · collected_at (url 기준 덮어쓰기)
// 입력($input): AI 결과 모으기 [{ posts, output | error }] (실패 묶음은 그 자리에서 10개·5개씩 쪼개 다시 물은 뒤의 결과)
const pairs = $input.all().map(i => i.json).filter(p => Array.isArray(p.posts));
const now = kstNow();
const rows = [];
let failed = 0;
pairs.forEach(b => {
  const o = b.output;
  if (!o || b.error || !Array.isArray(o.items)) {
    failed++;
    for (const p of b.posts) rows.push({ url: p.url, published_at: p.date, query: p.query, title: p.title, brands: '', brands_json: '', status: 'llm_failed', tries: (Number(p.tries) || 0) + 1, collected_at: now });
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
    rows.push({ url: p.url, published_at: p.date, query: p.query, title: p.title,
                brands: [...new Set(list.map(x => x.brand))].join(', '), brands_json: JSON.stringify(list), status: 'ok', tries: (Number(p.tries) || 0) + 1, collected_at: now });
  }
});
if (pairs.length && failed === pairs.length && pairs.some(p => p.posts.length)) throw new Error(`브랜드 추출이 모든 묶음에서 실패 (${failed}개): LLM 키·한도 확인`);
return rows.map(json => ({ json }));
