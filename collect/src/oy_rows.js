// 올영 랭킹 2/2 — 페이지 HTML에서 oy_ranking 행 만들기 (TOP 100)
// 입력: HTTP Request 노드(응답 형식 Text → json.data에 HTML). 아직 안 올라온 주(404)는 건너뜀.
// 칸: key(week_start|rank) · week_start · rank · rank_change(+오름/−내림/0 그대로/빈칸 새로 들어옴) · brand · product ·
//     product_id(올리브영 상품번호) · price · rating · reviews · reviews_added · url · collected_at
const reqs = $('올영 랭킹 요청').all().map(i => i.json);
const now = kstNow();
const strip = h => clean(String(h).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const n = v => { const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : ''; };
const out = [];
$input.all().forEach((it, k) => {
  const req = reqs[pairedIndex(it) ?? k] || {};
  const j = it.json || {};
  if (isErr(j)) return;                                  // 404 등: 아직 없는 주
  const html = String(j.data ?? j.body ?? '');
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  if (!html || /404/.test(title)) return;
  // 제목의 첫 날짜가 그 주 월요일: "페이셜팩 2026.6.8 ~ 14 TOP 100"
  const t = title.match(/(\d{4})\.(\d{1,2})\.(\d{1,2})/);
  const week_start = t ? `${t[1]}-${t[2].padStart(2, '0')}-${t[3].padStart(2, '0')}` : req.week_start;
  const body = (html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/) || [])[1] || '';
  for (const tr of body.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || []) {
    const td = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/g) || []).map(strip);
    if (td.length < 7) continue;
    const head = td[0].match(/^(\d+)\s*(.*)$/);
    if (!head) continue;
    const rank = Number(head[1]);
    const mark = head[2].trim();
    const rank_change = /^▲/.test(mark) ? n(mark) : /^▼/.test(mark) ? -n(mark) : /^-$/.test(mark) ? 0 : '';
    const [reviews, added] = td[6].split('+').map(x => n(x));
    const img = (tr.match(/src="([^"]+)"/) || [])[1] || '';
    out.push({ json: {
      key: `${week_start}|${rank}`, week_start, rank, rank_change,
      brand: td[3], product: td[2], product_id: (img.match(/(A\d{12})/) || [])[1] || '',
      price: n(td[4]), rating: n(td[5]), reviews, reviews_added: added ?? '',
      url: req.url || '', collected_at: now,
    } });
  }
});
return out;
