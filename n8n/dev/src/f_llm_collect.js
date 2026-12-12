// AI 결과 모으기 — 처음 묻기(50개) + 다시 1(10개씩) + 다시 2(5개씩) 결과를 [{ posts, output | error }] 하나로 (ORIG는 build.py가 앞에 넣음)
// 성공한 묶음은 그대로, 실패한 묶음은 다시 묻기 결과로 바꾼다. 끝까지 실패한 묶음은 error로 남김 → 뒤 단계가 실패로 처리 (카페는 llm_failed 저장, 블로그는 다음 수집에서 다시)
const safe = n => { try { return $(n).all().map(i => i.json); } catch (e) { return null; } };
const failedOf = j => !j || j.error || !j.output || !Array.isArray(j.output.items);
const rounds = [[ORIG, '브랜드 추출'], ['다시 물을 묶음 1', '브랜드 추출 (다시 1)'], ['다시 물을 묶음 2', '브랜드 추출 (다시 2)']];
const out = [];
const stats = { first_batches: 0, first_failed: 0, retry1: 0, retry1_failed: 0, retry2: 0, final_failed: 0 };
rounds.forEach(([bn, ln], r) => {
  const bs = safe(bn), rs = safe(ln);
  if (!bs || !rs) return;
  const last = r === rounds.length - 1 || !safe(rounds[r + 1][1]);
  bs.forEach((b, i) => {
    if (!b || !Array.isArray(b.posts) || !b.posts.length) return;
    const j = rs[i];
    const bad = failedOf(j);
    if (r === 0) { stats.first_batches++; if (bad) stats.first_failed++; }
    if (r === 1) { stats.retry1++; if (bad) stats.retry1_failed++; }
    if (r === 2) stats.retry2++;
    if (!bad) out.push({ posts: b.posts, output: j.output, batch_no: b.batch_no });
    else if (last) { out.push({ posts: b.posts, error: String((j && j.error && (j.error.message || j.error)) || '형식 오류'), batch_no: b.batch_no }); stats.final_failed++; }
  });
});
// 글이 하나도 없으면(월요일 YouTube 0개 등) 빈 결과 하나: 다음 단계(후보 합치기)가 멈추지 않게 (12/12 서버 시험)
if (!out.length) out.push({ posts: [], output: { items: [] }, batch_no: 0 });
return out.map(x => ({ json: { ...x, llm_stats: stats } }));
