// 블로그·카페 매일 수집 — 빈틈 확인 (마지막): 새 글을 저장한 뒤, 지난번과 이어지지 않은 검색어가 있으면 오류를 내서 WF-E가 메일로 알린다.
// 저장은 이미 끝났으므로 받은 글은 남는다. 오류가 자주 나면 수집 횟수를 늘린다 (지금 하루 2번: 06:00·18:00)
const st = ($('새 글 고르기').first().json || {}).stats || {};
const gaps = st.gaps || [];
const label = st.source || '블로그';
if (gaps.length) {
  throw new Error(`${label} 빈틈: ${gaps.map(g => `${g.q}(이번에 받은 가장 오래된 글 ${g.oldest})`).join(', ')} — 최신 1,000개가 지난번 저장분과 이어지지 않아 그 사이 글을 못 받았어요`);
}
return [{ json: { ok: true, source: label, new_posts: st.new_posts || 0, received: st.received || 0 } }];
