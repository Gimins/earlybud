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
  slot_growth_count: 20,
  slot_min_count: 2,
  slot_history_runs: 4,
  cafe_cap: '',
  top_n: 5,
  ad_flag_ratio: 0.5,
  min_evidence: 3,
  weak_search_s: 1.2,
  backtest_g: 2,
  flash_spike_s: 5,
  flash_peak_ratio: 0.5,
  extract_batch_size: 50,
  max_evidence_in_prompt: 12,
  force_watch_on_thin_evidence: 'true',
  mail_to: '',
  mail_from: '',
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
  // ② 후보 자리 (SPEC 9장, 가중치 A): 일부는 언급 증가율로, 나머지는 언급 수로. 0이면 예전처럼 언급 수로만
  slot_growth_count: Math.max(0, num(v('slot_growth_count'), 20)),
  slot_min_count: Math.max(1, num(v('slot_min_count'), 2)),         // 후보로 볼 최소 언급 (카페는 카페 수로 셈)
  slot_history_runs: Math.max(1, num(v('slot_history_runs'), 4)),   // 증가율 비교에 쓸 지난 실행 수
  // ① 카페 거르기 (여은, collect/src/_collect.js): 비우면 수집 코드 기본값
  cafe_cap: String(v('cafe_cap')),
  cafe_exclude: raw.cafe_exclude ? list(raw.cafe_exclude) : null,
  top_n: num(v('top_n'), 5),
  ad_flag_ratio: num(v('ad_flag_ratio'), 0.5),
  min_evidence: num(v('min_evidence'), 3),
  weak_search_s: num(v('weak_search_s'), 1.2),
  backtest_g: num(v('backtest_g'), 2),
  flash_spike_s: num(v('flash_spike_s'), 5),
  flash_peak_ratio: num(v('flash_peak_ratio'), 0.5),
  extract_batch_size: Math.max(5, num(v('extract_batch_size'), 50)),
  max_evidence_in_prompt: Math.max(3, num(v('max_evidence_in_prompt'), 12)),
  force_watch_on_thin_evidence: truthy(v('force_watch_on_thin_evidence')),
  mail_to: list(v('mail_to')).join(', '), // 받는 사람 (쉼표로 구분). 저장소는 공개라 주소는 시트에만
  mail_from: String(v('mail_from')), // 보내는 Gmail (앱 비밀번호를 만든 계정)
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
