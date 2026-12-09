// ⑥ 월요일 메일 만들기 (SPEC 6장): 제목 + 브랜드마다 한 줄 + 리포트 링크 하나. 카드·버튼은 리포트에서 들어간다.
// 받는 사람은 settings 탭 mail_to (저장소는 공개라 주소를 코드에 적지 않음). 보내는 건 메일 중계(Apps Script, n8n/dev/mail_relay.gs)가
// 배포한 사람의 Gmail로 한다. Railway Hobby는 SMTP 포트가 막혀 있어서. 중계 주소는 WF-B 상수 노드 mail_relay_url.
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
let rows = [];
try { rows = $('판정 검사').all().map(i => i.json).filter(r => r.brand).sort((a, b) => a.rank - b.rank); } catch (e) { rows = []; } // 후보가 0개면 판정 단계를 건너뜀
if (!S.mail_to) throw new Error('settings 탭에 mail_to(받는 사람, 쉼표로 구분)를 넣어 주세요');
const relay_url = String($('상수').first().json.mail_relay_url || '').trim();
if (!/^https:\/\//.test(relay_url)) throw new Error('WF-B 상수 노드에 mail_relay_url(메일 중계 웹 앱 주소)을 넣어 주세요');

// 올영 신규 진입 (최근 8주, b_big.js oy_new): 메일엔 한 줄만, 자세한 건 리포트
let oyNew = [];
try { oyNew = $('이미 큰 브랜드').first().json.oy_new || []; } catch (e) { oyNew = []; }
const oyLine = oyNew.length ? `올영 Top100 새로 들어온 브랜드 (최근 8주): ${oyNew.slice(0, 5).map(o => `${o.brand} ${o.first_rank}위${o.top30 ? '·바로 상위권' : ''}${o.sale_entry ? '·세일 주 진입' : ''}`).join(', ')}${oyNew.length > 5 ? ` 외 ${oyNew.length - 5}` : ''}` : '';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const x = v => (v == null || v === '') ? '-' : `×${Number(v).toFixed(1)}`;
const base = S.webhook_base_url;
const reportUrl = base ? `${base}/report?run_date=${ctx.run_date}` : '';
const period = `${ctx.period.last_week_start} ~ ${ctx.period.last_week_end}`;
const title = `이번 주 ${S.category_name} 뜨는 브랜드 ${rows.length}`;
const subject = `[얼리버드] ${title} (${ctx.run_date})`;

const items = rows.map((r, i) => ({
  head: `${i + 1}. ${r.brand} · ${r.verdict || '판정 없음(숫자만)'}`,
  one: r.one_line || '',
  nums: `언급 ${x(r.G)} · 검색 ${x(r.S)} · 최근 4주 영상 ${r.mentions_4w ?? '-'}개`,
  risk: r.risks ? `⚠️ ${r.risks}` : '',
}));

// 텍스트 버전 (HTML을 못 여는 메일 앱용)
const text = [`${title}  (${period} 기준)`, '']
  .concat(items.length ? items.map(t => [t.head, t.one, t.nums, t.risk].filter(Boolean).join('\n   ')) : ['이번 주에는 조건을 넘은 브랜드가 없어요.'])
  .concat(oyLine ? [oyLine] : [])
  .concat(reportUrl ? [`리포트 보기 (최근 5주 · 카드 · 관심/보류/제외): ${reportUrl}`] : [])
  .join('\n\n');

// HTML 버전: 메일 앱은 <style>을 지우는 경우가 많아 인라인 스타일만 쓴다.
const li = t => `<tr><td style="padding:14px 0;border-bottom:1px solid #eee">
  <div style="font-size:16px;font-weight:600">${esc(t.head)}</div>
  ${t.one ? `<div style="margin-top:4px;color:#333">${esc(t.one)}</div>` : ''}
  <div style="margin-top:4px;color:#666;font-size:13px">${esc(t.nums)}</div>
  ${t.risk ? `<div style="margin-top:4px;color:#b45309;font-size:13px">${esc(t.risk)}</div>` : ''}
</td></tr>`;
const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:600px;color:#111">
  <h2 style="margin:0 0 4px">${esc(title)}</h2>
  <div style="color:#666;font-size:13px;margin-bottom:8px">${esc(period)} 기준</div>
  ${reportUrl ? `<p><a href="${esc(reportUrl)}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none">주간 리포트 열기</a></p>` : ''}
  <table style="width:100%;border-collapse:collapse">${items.length ? items.map(li).join('') : '<tr><td style="padding:14px 0">이번 주에는 조건을 넘은 브랜드가 없어요.</td></tr>'}</table>
  ${oyLine ? `<div style="margin-top:12px;color:#333;font-size:14px">🆕 ${esc(oyLine)}</div>` : ''}
  <div style="margin-top:12px;color:#555;font-size:13px">리포트에서 최근 5주 흐름을 보고, 브랜드 카드에서 관심 / 보류 / 제외를 눌러 주세요.</div>
  <div style="margin-top:16px;color:#999;font-size:12px">얼리버드 Early Bud · 매주 월요일 자동 발송</div>
</div>`;

return [{ json: { relay_url, name: '얼리버드 Early Bud', to: S.mail_to, subject, text, html } }];
