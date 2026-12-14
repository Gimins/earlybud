// 설정 정리: settings 탭(key | value)을 읽어 기본값을 채우고, run_date 기준 기간을 계산한다.
// run_date가 비어 있으면 오늘(한국 시간). 수동 실행·테스트는 settings 탭의 run_date만 바꾼다.
const sheet_id = String($('상수').first().json.sheet_id || '').trim();
if (!sheet_id || sheet_id.includes('여기에')) throw new Error('상수 노드에 시트 ID를 넣어 주세요');

const raw = {};
for (const it of $input.all()) {
  const k = String(it.json.key ?? '').trim();
  if (k) raw[k] = String(it.json.value ?? '').trim();
}
const DEF = {
  category_name: '마스크팩',
  category_queries: '마스크팩, 시트마스크, 겔마스크, 워시오프팩',
  exclude_brands: '',
  brand_aliases: '',
  min_mentions_4w: 5,
  candidate_cap: 30,
  candidate_rank: 'share',
  skip_oy_big: 'true',
  rank_weight_blog: 1,
  rank_weight_youtube: 1,
  rank_weight_cafe: 1,
  cafe_cap: '',
  top_n: 5,
  ad_flag_ratio: 0.5,
  min_evidence: 3,
  weak_search_s: 1.2,
  backtest_g: 2,
  score_method: 'growth',
  backtest_growth: 2,
  flash_spike_s: 5,
  flash_peak_ratio: 0.5,
  s_cap: 5,
  new_search_zero_weeks: 8,
  extract_batch_size: 50,
  max_evidence_in_prompt: 20,
  force_watch_on_thin_evidence: 'true',
  mail_to: '',
  webhook_base_url: '',
  past_pattern_line: '',
  backtest_brands: '',
  backtest_skip_collect: 'false',
};
const v = k => (raw[k] !== undefined && raw[k] !== '') ? raw[k] : DEF[k];
const settings = {
  category_name: String(v('category_name')),
  category_queries: list(v('category_queries')),
  exclude_brands: list(v('exclude_brands')),
  brand_aliases: String(v('brand_aliases')),
  min_mentions_4w: num(v('min_mentions_4w'), 5),
  candidate_cap: num(v('candidate_cap'), 30),
  // ② 후보 순위 (12/13 은지 제안): share = 블로그·YouTube·카페 채널별 비율 합(세 채널 같은 무게), sum = 예전 방식(글 수 + 카페 수 그냥 더함)
  candidate_rank: String(v('candidate_rank')).trim().toLowerCase() === 'sum' ? 'sum' : 'share',
  // ② 올영 이미 큰 브랜드(b_big.js ① 규칙)는 ③으로 보내지 않음 (12/13 은지 제안). false면 예전처럼 ④에서만 뺌
  skip_oy_big: truthy(v('skip_oy_big')),
  // ② 비율 순위의 채널별 비중 (12/14 승재 결정, 기본 1 : 1 : 1). 카페는 여기에 '지난 4주 중 카페를 모은 날 ÷ 4주 날수'를 곱함 (a_merge_brands.js)
  rank_weight_blog: Math.max(0, num(v('rank_weight_blog'), 1)),
  rank_weight_youtube: Math.max(0, num(v('rank_weight_youtube'), 1)),
  rank_weight_cafe: Math.max(0, num(v('rank_weight_cafe'), 1)),
  // ① 카페 거르기 (결정 6, 여은 collect/src/_collect.js가 읽음): 비우면 수집 코드 기본값(상한 5, 거래 카페 4곳)
  cafe_cap: String(v('cafe_cap')),
  cafe_exclude: raw.cafe_exclude ? list(raw.cafe_exclude) : null,
  top_n: num(v('top_n'), 5),
  ad_flag_ratio: num(v('ad_flag_ratio'), 0.5),
  min_evidence: num(v('min_evidence'), 3),
  weak_search_s: num(v('weak_search_s'), 1.2),
  backtest_g: num(v('backtest_g'), 2),
  score_method: String(v('score_method')).trim().toLowerCase() === 'g' ? 'g' : 'growth', // growth = √(G×S) 순위·포착, g = 예전 방식(G만)
  backtest_growth: num(v('backtest_growth'), 2),
  flash_spike_s: num(v('flash_spike_s'), 5),
  flash_peak_ratio: num(v('flash_peak_ratio'), 0.5),
  // 검색 배수 S 상한·'검색 막 생김' (12/14 승재 결정). 앞 12주 중 new_search_zero_weeks주 이상 검색 0이고 최근이 더 높으면
  //   '검색 막 생김' → S = s_cap. 그 밖에도 S는 s_cap을 넘지 않음 (s4_score.js)
  s_cap: Math.max(1, num(v('s_cap'), 5)),
  new_search_zero_weeks: Math.min(12, Math.max(1, num(v('new_search_zero_weeks'), 8))),
  extract_batch_size: Math.max(5, num(v('extract_batch_size'), 50)),
  max_evidence_in_prompt: Math.max(3, num(v('max_evidence_in_prompt'), 20)), // AI에게 보여 줄 근거 수 (12/14 승재: 12 → 20)
  force_watch_on_thin_evidence: truthy(v('force_watch_on_thin_evidence')),
  mail_to: list(v('mail_to')).join(', '), // 받는 사람 (쉼표로 구분). 저장소는 공개라 주소는 시트에만
  webhook_base_url: String(v('webhook_base_url')).replace(/\/+$/, ''),
  past_pattern_line: String(v('past_pattern_line')),
  backtest_brands: list(v('backtest_brands')),
  backtest_skip_collect: truthy(v('backtest_skip_collect')),
};

let run_date = raw.run_date || '';
const run_date_source = run_date ? 'settings' : 'today';
if (!run_date) run_date = kstNow().slice(0, 10);
run_date = toDate(run_date);
if (!/^\d{4}-\d{2}-\d{2}$/.test(run_date)) throw new Error(`settings 탭 run_date 형식이 잘못됐어요: ${raw.run_date} (YYYY-MM-DD)`);

return [{ json: { sheet_id, run_date, run_date_source, period: periodFor(run_date), settings, started_at: kstNow() } }];
