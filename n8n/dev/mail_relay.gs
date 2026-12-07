/**
 * 얼리버드 메일 중계 (Google Apps Script 웹 앱)
 *
 * 왜: n8n 서버(Railway Hobby)는 메일 발송 포트(SMTP 465/587)가 막혀 있다. 그래서 n8n은 이 웹 앱에
 *     HTTPS로 "이 내용으로 보내 줘"라고 부탁하고, 웹 앱이 배포한 사람의 Gmail로 보낸다.
 *
 * 설정 (스크립트 편집기 → 프로젝트 설정 → 스크립트 속성). 이 파일에는 비밀값을 적지 않는다.
 *   RELAY_SECRET : 긴 무작위 문자열. n8n credential `mail_relay`(Query Auth, 이름 secret)와 같은 값
 *   ALLOWED_TO   : 받을 수 있는 주소 목록(쉼표로). 비밀값이 새도 이 밖으로는 못 보낸다
 *
 * 배포: 배포 → 새 배포 → 유형 "웹 앱", 다음 사용자 인증 정보로 실행 "나", 액세스 권한 "모든 사용자".
 * 호출: POST {웹 앱 URL}?secret=... , 본문 JSON { to, subject, text, html?, name? } 또는 { ping: true }
 * 응답: { ok: true, remaining } 또는 { ok: false, error }
 * 한도: 개인 Gmail은 하루 받는 사람 100명 (주 2통 × 4명이면 충분)
 */
function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('RELAY_SECRET');
  if (!secret || !e || !e.parameter || e.parameter.secret !== secret) return out_({ ok: false, error: 'unauthorized' });

  let body;
  try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: 'bad json' }); }
  if (body.ping) return out_({ ok: true, pong: true, remaining: MailApp.getRemainingDailyQuota() });

  const addr = s => String(s).replace(/^.*<|>.*$/g, '').trim().toLowerCase();
  const allowed = String(props.getProperty('ALLOWED_TO') || '').split(',').map(addr).filter(Boolean);
  const to = String(body.to || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!to.length) return out_({ ok: false, error: 'no recipient' });
  const bad = to.filter(t => !allowed.includes(addr(t)));
  if (bad.length) return out_({ ok: false, error: 'recipient not allowed: ' + bad.join(', ') });

  const msg = {
    to: to.join(','),
    subject: String(body.subject || '(제목 없음)').slice(0, 250),
    body: String(body.text || ''),
    name: String(body.name || '얼리버드 Early Bud').slice(0, 60),
  };
  if (body.html) msg.htmlBody = String(body.html);
  try {
    MailApp.sendEmail(msg);
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err).slice(0, 300) });
  }
  return out_({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
