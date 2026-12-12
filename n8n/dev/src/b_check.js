// ⑤ 판정 3/3 — 판정 검사: LLM 결과를 형식·근거 번호로 검사하고 verdicts 행을 만든다.
// - verdict는 "주목" / "지켜볼 것"만 허용
// - link_id는 이 브랜드에 준 번호만 남기고, URL은 코드가 links 탭에서 붙인다 (LLM이 쓴 URL은 쓰지 않음)
// - 근거가 하나도 남지 않은 이유는 버린다. 이유가 3개가 안 되면 status = incomplete
// - "근거 부족" 플래그가 있으면 verdict를 "지켜볼 것"으로 고정 (settings: force_watch_on_thin_evidence)
// - LLM이 실패하면 판정 없이 숫자만 담은 행 (status = llm_failed)
// 글자 단위로 자르기: .slice는 이모지를 반으로 잘라 반쪽 글자를 남기고, 그게 LLM 요청에 들어가면 400으로 거절됨 (12/12)
const cut = (s, n) => Array.from(clean(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')).slice(0, n).join('');
const ctx = $('설정 정리').first().json;
const S = ctx.settings;
const ev = $('근거 고르기').all().map(i => i.json);
const res = $input.all().map(i => i.json);
const now = kstNow();

return ev.map((e, i) => {
  const r = res[i] || {};
  const o = (r.output && typeof r.output === 'object') ? r.output : null;
  let status = 'ok', verdict = '', one_line = '', reasons = [], dropped = 0, forced = false;
  if (!o || r.error) {
    status = 'llm_failed';
  } else {
    if (o.brand && keyOf(o.brand) !== keyOf(e.brand)) status = 'brand_mismatch';
    const v = String(o.verdict || '').replace(/\s+/g, ' ').trim();
    verdict = v === '주목' ? '주목' : '지켜볼 것';
    one_line = cut(o.one_line, 80);
    const allowed = new Set(e.allowed_ids);
    const raw = Array.isArray(o.reasons) ? o.reasons : [];
    for (const x of raw) {
      const ids = [...new Set((Array.isArray(x.link_ids) ? x.link_ids : [x.link_ids]).map(s => String(s ?? '').trim()).filter(id => allowed.has(id)))];
      const text = cut(x.text, 160);
      if (text && ids.length) reasons.push({ text, link_ids: ids });
      else dropped++;
    }
    reasons = reasons.slice(0, 3);
    if (status === 'ok' && reasons.length < 3) status = 'incomplete';
  }
  if (S.force_watch_on_thin_evidence && e.risks.includes('근거 부족') && verdict === '주목') { verdict = '지켜볼 것'; forced = true; }

  const reasonsFull = reasons.map(x => ({ ...x, links: x.link_ids.map(id => ({ link_id: id, ...e.link_map[id] })) }));
  return { json: {
    key: `${ctx.run_date}|${e.brand}`,
    run_date: ctx.run_date, rank: e.rank, brand: e.brand,
    verdict, one_line,
    reasons_json: JSON.stringify(reasonsFull),
    risks: e.risks.join(', '),
    G: e.G, S: e.S, mentions_4w: e.mentions_4w,
    evidence_count: e.evidence_count,
    status,
    dropped_reasons: dropped,
    verdict_forced: forced,
    checked_at: now,
  } };
});
