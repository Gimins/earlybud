// ③ 브랜드별 재수집 — 여은님 코드로 바꿀 자리 (이 노드 대신 수집 노드들을 넣으면 됨)
//
// 입력 (item 1개, WF-A와 WF-D가 같은 형식으로 넘김)
//   { sheet_id, mode: 'live' | 'backtest', run_date, start_date, end_date, weeks: [...월요일],
//     brands: [ { brand: '메노킨', search_terms: ['메노킨', 'MENOKIN', '메노킨 버블팩'] } ] }
//
// 할 일 (SPEC 3장·9장)
//   - weekly 탭 [3]: brand, week_start, source, metric, value, query, collected_at  (키: brand + week_start + source + metric)
//   - links 탭 [4]: link_id, brand, source, url, title, description, published_at, views, comments, has_utm  (키: url)
//     ※ description은 스펙 [4]에 아직 없음. ⑤ 판정 입력에 "설명 앞부분"이 들어가서 추가 제안 중
//
// 출력: 브랜드마다 item 1개 { brand, status: 'ok' | 'failed', weekly_rows, link_rows }
//
// 연결 전에는 weekly·links 탭을 손으로 채워서 ④⑤를 테스트하면 된다.
const inp = $input.first().json;
return (inp.brands || []).map(b => ({ json: {
  brand: b.brand,
  status: 'placeholder',
  weekly_rows: 0,
  link_rows: 0,
  note: '③ 수집 코드 연결 전: weekly·links 탭을 직접 채워 테스트',
} }));
