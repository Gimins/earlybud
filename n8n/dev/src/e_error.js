// 오류 알림 (SPEC 9장): [오류] 워크플로 이름 · 노드 · 메시지
const e = $input.first().json;
const wf = e.workflow?.name || '(이름 없음)';
const node = e.execution?.lastNodeExecuted || e.trigger?.error?.node?.name || '-';
const msg = String(e.execution?.error?.message || e.trigger?.error?.message || '알 수 없는 오류').slice(0, 300);
const url = e.execution?.url ? `\n<${e.execution.url}|실행 기록 보기>` : '';
return [{ json: { channel: $('상수').first().json.slack_channel, text: `[오류] ${wf} · ${node} · ${msg}${url}` } }];
