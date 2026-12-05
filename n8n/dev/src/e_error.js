// 오류 알림 메일 (SPEC 9장): 제목 [얼리버드 오류] 워크플로 이름, 본문 노드 · 메시지.
// 시트가 고장 나도 보내야 해서 주소는 settings 탭이 아니라 이 워크플로의 상수 노드에 둔다.
const c = $('상수').first().json;
const to = String(c.mail_to || '').trim(), from = String(c.mail_from || '').trim();
if (!to || to.includes('여기에') || !from || from.includes('여기에')) throw new Error('WF-E 상수 노드에 mail_to·mail_from을 넣어 주세요');
const e = $input.first().json;
const wf = e.workflow?.name || '(이름 없음)';
const node = e.execution?.lastNodeExecuted || e.trigger?.error?.node?.name || '-';
const msg = String(e.execution?.error?.message || e.trigger?.error?.message || '알 수 없는 오류').slice(0, 300);
const url = e.execution?.url ? `\n\n실행 기록: ${e.execution.url}` : '';
return [{ json: { from: `얼리버드 Early Bud <${from}>`, to, subject: `[얼리버드 오류] ${wf}`, text: `${node} · ${msg}${url}` } }];
