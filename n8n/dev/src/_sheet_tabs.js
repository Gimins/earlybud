// ── WF-C 전용 도구 (리포트 만들기·카드 만들기·settings 행에만 들어감. 다른 워크플로 코드는 안 바뀌게 _helpers.js와 따로 둠) ──
// 시트 탭 행 (12/16, WF-C): 탭 여러 개를 HTTP 노드 하나(Sheets values:batchGet)로 한꺼번에 읽은 결과에서 꺼냄.
//   탭마다 시트 노드로 따로 읽으면 한 번에 1~2.6초씩 차례로 걸려 리포트가 ~12초 늦었고, 시트 읽기 한도(분당 60번)도 7번씩 씀.
//   batch 노드가 없으면(로컬 테스트·예전 구조) '<탭> 읽기' 시트 노드를 씀. 첫 줄 = 열 이름, 빈 칸은 '', 빈 줄은 뺌 (n8n 시트 읽기와 같게)
function tabRows(tab, batchNode, fallbackNode = tab + ' 읽기') {
  let res = null;
  try { res = $(batchNode).first().json; } catch (e) { res = null; }
  if (res && Array.isArray(res.valueRanges)) {
    const vr = res.valueRanges.find(r => String(r.range || '').split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'") === tab);
    const values = (vr && vr.values) || [];
    const head = (values[0] || []).map(h => String(h ?? '').trim());
    return values.slice(1).filter(r => r.some(c => c !== '' && c != null))
      .map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']).filter(([h]) => h)));
  }
  return $(fallbackNode).all().map(i => i.json);
}
// ── WF-C 전용 도구 끝 ──
