// 승인 검사: POST /approve (리포트 화면·카드 화면) → 값을 검사하고 approvals 탭 행을 만든다.
// 결정은 승인 / 보류 / 탈락 (12/14: 예전 관심 / 보류 / 제외만 받아서 card/report.html 버튼이 400으로 실패했음)
const b = $('승인 요청').first().json.body || {};
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const brand = String(b.brand || '').trim().slice(0, 60);
const run_date = toDate(b.run_date);
const decision = String(b.decision || '').trim();
const who = clean(b.who).slice(0, 40);
const memo = clean(b.memo).slice(0, 500);
const wrap = (msg, back) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>얼리버드</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px"><p>${msg}</p>${back}</body></html>`;

const ok = !!brand && /^\d{4}-\d{2}-\d{2}$/.test(run_date) && DECISIONS.includes(decision) && !!who;
if (!ok) return [{ json: { ok: false, html: wrap('입력이 올바르지 않습니다. 이름과 결정을 확인해 주세요.', '<p><a href="javascript:history.back()">돌아가기</a></p>') } }];
// 시트 수식으로 해석되지 않게 맨 앞 =,+,-,@ 를 막는다
const safe = s => /^[=+\-@]/.test(s) ? `'${s}` : s;
const back = `<p><a href="javascript:history.back()">카드로 돌아가기</a></p>`;
return [{ json: {
  ok: true,
  row: { run_date, brand: safe(brand), decision, memo: safe(memo), who: safe(who), decided_at: kstNow() },
  html: wrap(`기록했습니다: <b>${esc(brand)}</b> → ${esc(decision)}`, back),
} }];
