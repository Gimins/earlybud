// ⑥ Slack 알림 만들기 (SPEC 6장): 제목 + 브랜드마다 한 줄 + 카드 링크. 버튼은 카드 화면에만 둔다.
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
let rows = [];
try { rows = $('판정 검사').all().map(i => i.json).filter(r => r.brand).sort((a, b) => a.rank - b.rank); } catch (e) { rows = []; } // 후보가 0개면 판정 단계를 건너뜀
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const x = v => (v == null || v === '') ? '-' : `×${Number(v).toFixed(1)}`;
const base = S.webhook_base_url;

const lines = rows.map((r, i) => {
  const url = base ? `${base}/card?brand=${encodeURIComponent(r.brand)}&run_date=${r.run_date}` : '';
  const head = `${i + 1}. *${esc(r.brand)}* · ${r.verdict ? esc(r.verdict) : '판정 없음(숫자만)'}${r.one_line ? ` · ${esc(r.one_line)}` : ''}`;
  const nums = `언급 ${x(r.G)} · 검색 ${x(r.S)} · 최근 4주 영상 ${r.mentions_4w ?? '-'}개`;
  const link = url ? ` · <${url}|카드 열기>` : '';
  const risk = r.risks ? `  ⚠️ ${esc(r.risks)}` : '';
  return `${head}\n      ${nums}${link}${risk}`;
});
const title = `*이번 주 ${esc(S.category_name)} 뜨는 브랜드 ${rows.length}*  (${ctx.period.last_week_start} ~ ${ctx.period.last_week_end} 기준)`;
const text = rows.length ? `${title}\n\n${lines.join('\n')}` : `${title}\n\n이번 주에는 조건을 넘은 브랜드가 없어요.`;
if (!S.slack_channel) throw new Error('settings 탭에 slack_channel(채널 ID)을 넣어 주세요');
return [{ json: { channel: S.slack_channel, text } }];
