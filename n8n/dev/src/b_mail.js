// ⑥ 월요일 메일 만들기 (SPEC 6장): 지민님 card/mail.html 디자인. 비교표 + 브랜드별 판정·한 줄·확인할 점 + 리포트 링크. 결정 버튼은 리포트에서.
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
const oyLine = oyNew.length ? `올영 Top100 새로 들어온 브랜드 (최근 8주): ${oyNew.slice(0, 5).map(o => `${o.brand} ${o.first_rank}위${o.top30 ? '·바로 상위권' : ''}${o.sale_entry ? '·세일 주 진입' : o.sale_entry == null ? '·세일 여부 확인 중' : ''}`).join(', ')}${oyNew.length > 5 ? ` 외 ${oyNew.length - 5}` : ''}` : '';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const x = v => (v == null || v === '') ? '-' : `×${Number(v).toFixed(1)}`;
// 검색이 거의 없다가 생긴 브랜드는 S가 상한값(5)이라 배수 대신 '새로 생김' (12/15 은지 요청, 리포트와 같음)
const newSearch = r => String(r.risks || '').includes('검색 막 생김');
const base = S.webhook_base_url;
const reportUrl = base ? `${base}/report?run_date=${ctx.run_date}` : '';
const period = `${ctx.period.last_week_start} ~ ${ctx.period.last_week_end}`;
const title = `이번 주 ${S.category_name} 뜨는 브랜드 ${rows.length}`;
const subject = `[얼리버드] ${title} (${ctx.run_date})`;

const items = rows.map((r, i) => ({
  head: `${i + 1}. ${r.brand} · ${r.verdict || '판정 없음(숫자만)'}`,
  one: r.one_line || '',
  nums: `언급 ${x(r.G)} · 검색 ${newSearch(r) ? '새로 생김' : x(r.S)} · 최근 4주 영상 ${r.mentions_4w ?? '-'}개`,
  risk: r.risks ? `⚠️ ${r.risks}` : '',
}));

// 텍스트 버전 (HTML을 못 여는 메일 앱용)
const text = [`${title}  (${period} 기준)`, '']
  .concat(items.length ? items.map(t => [t.head, t.one, t.nums, t.risk].filter(Boolean).join('\n   ')) : ['이번 주에는 조건을 넘은 브랜드가 없어요.'])
  .concat(oyLine ? [oyLine] : [])
  .concat(reportUrl ? [`리포트 보기 (최근 5주 · 카드 · 승인/보류/탈락): ${reportUrl}`] : [])
  .join('\n\n');

// HTML 버전: 지민님 card/mail.html 디자인 (12/14). 메일 앱이 <style>·스크립트·웹 글꼴을 지우므로 표 + 인라인 스타일만 쓴다.
//   순서: 발행일·기간 → 판정 요약 → 비교표 → 전체 리포트 보기 → 브랜드별 설명 → 올영 신규 → 리포트 보고 결정하기
const md = d => { const [, m, dd] = String(d).split('-'); return `${+m}/${+dd}`; };
const bx = v => (v == null || v === '') ? '-' : `${Number(v).toFixed(1)}배`;
const FONT = "-apple-system,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
const VCOLOR = { 주목: '#08785e', '지켜볼 것': '#925409' };
const cnt = { 주목: 0, '지켜볼 것': 0, '판정 없음': 0 };
for (const r of rows) cnt[r.verdict === '주목' || r.verdict === '지켜볼 것' ? r.verdict : '판정 없음']++;
const summary = rows.length ? [`추천 ${rows.length}개`, ...Object.entries(cnt).filter(([, n]) => n).map(([k, n]) => `${k} ${n}개`)].join(' · ') : '이번 주에는 조건을 넘은 브랜드가 없어요';
const cell = 'padding:13px 4px;border-bottom:1px solid #e2e8ee;';
const tableRows = rows.map(r => `<tr><th scope="row" align="left" style="${cell}">${esc(r.brand)}</th>`
  + `<td align="right" style="${cell}color:#08785e;font-weight:bold;">${bx(r.G)}</td>`
  + `<td align="right" style="${cell}color:#275fa9;font-weight:bold;">${newSearch(r) ? '새로 생김' : bx(r.S)}</td>`
  + `<td align="right" style="${cell}color:#142033;font-weight:bold;">${r.mentions_4w ?? '-'}개</td></tr>`).join('');
const btn = (label, big) => reportUrl ? `<a href="${esc(reportUrl)}" style="display:inline-block;background:#08785e;color:#ffffff;text-decoration:none;font-weight:700;border-radius:${big ? 8 : 7}px;${big ? 'font-size:17px;line-height:24px;padding:16px 36px;' : 'font-size:15px;padding:12px 16px;'}">${label}</a>` : '';
const brandCard = (r, i) => {
  const v = r.verdict === '주목' || r.verdict === '지켜볼 것' ? r.verdict : '판정 없음';
  const body = r.verdict ? (r.one_line ? `<div style="font-size:18px;line-height:27px;font-weight:700;color:#142033;margin-top:8px;">${esc(r.one_line)}</div>` : '')
    : '<div style="font-size:16px;line-height:24px;color:#566660;margin-top:8px;">AI 판정이 이번 주에는 나오지 않았어요. 근거는 리포트에서 확인해 주세요.</div>';
  return `<tr><td style="padding-top:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-top:1px solid #e0e7e4;"><tr><td style="padding:20px 22px 22px;">
<div style="font-size:13px;line-height:18px;color:#566660;">${i + 1} &nbsp;·&nbsp; <span style="color:${VCOLOR[v] || '#566660'};font-weight:700;">${esc(v)}</span></div>
<div style="font-size:21px;letter-spacing:-0.8px;line-height:34px;font-weight:700;color:#142033;margin-top:4px;">${esc(r.brand)}</div>
${body}
${r.risks ? `<div style="font-size:14px;line-height:20px;color:#925409;margin-top:10px;"><b>확인할 점</b> ${esc(String(r.risks).split(',').map(x => x.trim()).filter(Boolean).join(' · '))}</div>` : ''}
</td></tr></table></td></tr>`;
};
const oyBox = oyNew.length ? `<tr><td style="padding-top:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eaf5f0;border-top:2px solid #08785e;"><tr><td style="padding:18px 22px;">
<div style="font-size:13px;line-height:18px;color:#153c31;">올영 Top100에 새로 들어온 브랜드 · 최근 8주</div>
${oyNew.slice(0, 5).map(o => `<div style="font-size:17px;line-height:25px;color:#153c31;margin-top:4px;"><b>${esc(o.brand)}</b> ${o.first_rank}위로 진입${o.top30 ? ' · 바로 상위권' : ''}${o.sale_entry ? ' · 세일 주 진입' : o.sale_entry == null ? ' · 세일 여부 확인 중' : ''}</div>`).join('')}
${oyNew.length > 5 ? `<div style="font-size:13px;color:#153c31;margin-top:4px;">외 ${oyNew.length - 5}개는 리포트에서</div>` : ''}
</td></tr></table></td></tr>` : '';
const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f8fa;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;word-break:keep-all;overflow-wrap:anywhere;background:#ffffff;font-family:${FONT};color:#142033;">
<tr><td style="border-top:4px solid #08785e;padding:28px 22px 8px;color:#142033;">
<div style="font-size:13px;line-height:18px;color:#566660;"><b style="font-size:20px;color:#08785e;letter-spacing:-1px;">Early Bud</b><br>얼리버드 · ${md(ctx.run_date)} 주간 · ${md(ctx.period.last_week_start)}~${md(ctx.period.last_week_end)} 데이터</div>
<div style="font-size:31px;letter-spacing:-1.2px;line-height:39px;font-weight:700;margin-top:8px;">${esc(S.category_name)} 트렌드</div>
<div style="font-size:15px;line-height:22px;margin-top:10px;color:#08785e;font-weight:700;">${esc(summary)}</div>
</td></tr>
${rows.length ? `<tr><td style="padding:12px 22px 18px;font-size:13px;line-height:18px;color:#566660;">YouTube 언급·네이버 검색은 직전 12주 대비 성장 배수, 영상은 최근 4주 합계입니다.</td></tr>
<tr><td style="padding:0 16px 22px;">
<table width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;line-height:20px;">
<tr style="background:#f6f8fa;color:#526175;font-size:12px;"><th scope="col" align="left" style="padding:9px 4px;">브랜드</th><th scope="col" align="right" style="padding:9px 4px;">언급</th><th scope="col" align="right" style="padding:9px 4px;">검색</th><th scope="col" align="right" style="padding:9px 4px;">4주 영상</th></tr>
${tableRows}
</table>
${reportUrl ? `<div style="margin-top:18px;">${btn('전체 리포트 보기 →')}</div>` : ''}
</td></tr>
${rows.map(brandCard).join('')}` : ''}
${oyBox}
${reportUrl ? `<tr><td align="center" style="padding:28px 8px 8px;">${btn('리포트 보고 결정하기', true)}
<div style="font-size:13px;line-height:20px;color:#566660;margin-top:12px;">브랜드마다 승인 · 보류 · 탈락을 눌러 주세요</div></td></tr>` : ''}
<tr><td align="center" style="padding:20px 8px 24px;font-size:12px;line-height:18px;color:#566660;">얼리버드 Early Bud · 매주 월요일 9시</td></tr>
</table></td></tr></table>`;

return [{ json: { relay_url, name: '얼리버드 Early Bud', to: S.mail_to, subject, text, html } }];
