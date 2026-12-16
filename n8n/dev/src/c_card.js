// 카드 만들기: GET /card?brand=&run_date= → verdicts·weekly·approvals·candidates 탭을 읽어 카드 HTML을 만든다.
// 화면 디자인은 지민님 card/ 폴더 HTML로 바꿀 자리. 데이터는 window.CARD 하나로 넘긴다 (형식은 n8n/README.md "카드 데이터").
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const q = $('카드 요청').first().json.query || {};
const brand = String(q.brand || '').trim().slice(0, 60);
let run_date = toDate(q.run_date);

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const page = (title, body, status = 200, head = '') => [{ json: { status, html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}<title>${esc(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px">${body}</body></html>` } }];

if (!brand) return page('카드 없음', '<p>브랜드가 지정되지 않았습니다.</p>', 400);
const bk = keyOf(brand);
// 시트 탭은 '시트 한꺼번에 읽기'(batchGet 1번)에서 꺼냄 (_helpers.js tabRows, 12/16)
const tab = (t, fb) => tabRows(t, '시트 한꺼번에 읽기', fb);
const verdicts = tab('verdicts').filter(r => r.brand && keyOf(r.brand) === bk);
if (!run_date) run_date = verdicts.map(r => toDate(r.run_date)).sort().pop() || '';
const v = verdicts.find(r => toDate(r.run_date) === run_date);
if (!v) return page('카드 없음', `<p>${esc(brand)} · ${esc(run_date)} 판정 기록이 없습니다.</p>`, 404);

let cands = [];
try { cands = tab('candidates'); } catch (e) { cands = []; }
const CARD = cardData(v, run_date, tab('weekly'), tab('approvals'), cands, S); // _helpers.js (리포트도 같은 함수)
const { series, product, product_links, reasons, decisions, past_decisions } = CARD;
// ── 임시 템플릿 (지민님 HTML로 교체) ──
const spark = (arr, color) => {
  const vals = arr.map(x => x ?? 0), max = Math.max(1, ...vals), w = 300, h = 60;
  const pts = vals.map((x, i) => `${(i * w / (vals.length - 1)).toFixed(1)},${(h - x / max * (h - 4) - 2).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img"><polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}"/></svg>`;
};
const fx = x => x == null ? '-' : `×${Number(x).toFixed(1)}`;
const body = `
<p style="color:#666;margin:0">${esc(S.category_name)} · ${esc(run_date)} 기준</p>
<h1 style="margin:4px 0">${esc(CARD.brand)} <small style="font-size:16px;padding:2px 8px;border-radius:12px;background:${CARD.verdict === '주목' ? '#e6f4ea' : '#f1f3f4'}">${esc(CARD.verdict || '판정 없음')}</small></h1>
<p style="font-size:18px">${esc(CARD.one_line)}</p>
<p><b>언급 ${fx(CARD.numbers.G)}</b> · <b>검색 ${fx(CARD.numbers.S)}</b> · 최근 4주 영상 ${CARD.numbers.mentions_4w ?? '-'}개</p>
<div><small>YouTube 언급 (16주)</small>${spark(series.youtube, '#c5221f')}<small>네이버 검색 지수 (16주)</small>${spark(series.datalab, '#1a73e8')}</div>
<h2>뜨는 이유</h2><ol>${reasons.map(r => `<li>${esc(r.text)}<br>${(r.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a> <small>(${esc(l.source)} · ${esc(l.date || '')})</small>`).join('<br>')}</li>`).join('')}</ol>
${CARD.risks.length ? `<p>⚠️ ${CARD.risks.map(esc).join(' · ')}</p>` : ''}
${CARD.past_pattern ? `<p style="color:#555">📈 ${esc(CARD.past_pattern)}</p>` : ''}
<h2>상품</h2>
<p>${product ? `${esc(product)} · ` : ''}<a href="${esc(product_links.naver)}" target="_blank" rel="noopener">네이버에서 보기</a> · <a href="${esc(product_links.oliveyoung)}" target="_blank" rel="noopener">올리브영 검색</a> <small style="color:#888">(올리브영에 나오면 이미 입점)</small></p>
<h2>MD 결정</h2>
${past_decisions.length ? `<p><small>지난 결정: ${past_decisions.map(d => `${esc(d.run_date)} ${esc(d.decision)}${d.memo ? ` "${esc(d.memo)}"` : ''}`).join(' · ')}</small></p>` : ''}
${decisions.length ? `<p><small>기록: ${decisions.map(d => `${esc(d.who)} ${esc(d.decision)} (${esc(String(d.decided_at).slice(0, 16))})`).join(', ')}</small></p>` : ''}
<form method="POST" action="${esc(CARD.approve_url)}">
<input type="hidden" name="brand" value="${esc(CARD.brand)}"><input type="hidden" name="run_date" value="${esc(run_date)}">
<label><input type="radio" name="decision" value="승인" required> 승인</label>
<label><input type="radio" name="decision" value="보류"> 보류</label>
<label><input type="radio" name="decision" value="탈락"> 탈락</label><br><br>
<input name="who" placeholder="이름" maxlength="40" required> <br><br>
<textarea name="memo" placeholder="메모 (선택)" maxlength="500" rows="3" style="width:100%"></textarea><br><br>
<button type="submit">기록하기</button>
</form>
<p style="margin-top:24px"><a href="${esc(CARD.report_url)}">← 주간 리포트로</a></p>
<script>window.CARD = ${JSON.stringify(CARD).replace(/</g, '\\u003c')};</script>`;
// 카드 전용 디자인이 없어서(지민 card/는 리포트·메일만) 브라우저로 열면 그 주 리포트에서 이 브랜드를 선택한 화면으로 넘김 (12/16)
const go = `${CARD.report_url}&brand=${encodeURIComponent(CARD.brand)}`;
return page(`${CARD.brand} · 얼리버드`, `<p><a href="${esc(go)}">리포트에서 보기 →</a></p>` + body, 200, `<meta http-equiv="refresh" content="0;url=${esc(go)}">`);
