// AI 다시 묻기 — 실패한 묶음 쪼개기 (BATCHES·SIZE는 build.py가 이 파일 앞에 넣음)
// 입력($input): 바로 앞 AI(브랜드 추출) 결과. BATCHES 노드의 묶음과 순서가 같다.
// 형식 오류 등으로 실패한 묶음만 SIZE개씩 쪼개 그 자리에서 다시 묻는다 (12/12: 50개 묶음 2개가 형식 오류 → 10개씩 쪼개니 10묶음 모두 성공).
// 글 번호(p12 등)는 그대로 둔다 → 결과 모으기·브랜드 합치기가 원래 글과 맞춘다. 다시 물을 게 없으면 빈 item 하나(posts_text 없음 → IF가 건너뜀)
const batches = $(BATCHES).all().map(i => i.json);
const res = $input.all();
const failedOf = j => !j || j.error || !j.output || !Array.isArray(j.output.items);
const out = [];
batches.forEach((b, i) => {
  if (!b || !Array.isArray(b.posts) || !b.posts.length) return;
  if (!failedOf((res[i] || {}).json)) return;
  const lines = new Map();
  for (const line of String(b.posts_text || '').split('\n')) {
    const m = line.match(/^\[([^\]]+)\]/);
    if (m) lines.set(m[1], line);
  }
  for (let k = 0; k < b.posts.length; k += SIZE) {
    const posts = b.posts.slice(k, k + SIZE);
    out.push({ json: { ...b, batch_no: `${b.batch_no}-${k / SIZE + 1}`, posts, posts_text: posts.map(p => lines.get(p.post_id) || '').filter(Boolean).join('\n') } });
  }
});
return out.length ? out : [{ json: { retry: 0 } }];
