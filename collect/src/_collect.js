// ── 수집 공통 도구 (담당: 여은) ── n8n/dev/src/_helpers.js 뒤에 붙어서 ①·③ Code 노드에 같이 들어감
// 고치면 `python3 collect/build.py`로 워크플로 JSON을 다시 만든다.

// 수집 기본값. 바꾸고 싶으면 여기 숫자만 고치고 build를 다시 돌린다.
const COLLECT = {
  yt_window_weeks: 16,       // ③ YouTube 검색을 몇 주 단위로 나눠서 할지. 10페이지(500개)를 넘는 브랜드가 있으면 줄인다
  links_per_source: 10,      // ③ 근거 링크: 소스(youtube / naver_blog / naver_cafe)마다 최신 몇 개
  desc_chars: 300,           // links·posts의 description 앞부분 길이
  // 브랜드명이 다른 뜻으로도 쓰여서, 같이 나와야 하는 단어 (SPEC 7장: 샤르드는 '멜라필'이나 '마스크'가 같이 있는 영상만)
  context_words: { '샤르드': ['멜라필', '마스크'] },
};

// YYYY-MM-DD가 속한 주의 월요일
const mondayOf = d => addDays(d, -((_d(d).getUTCDay() + 6) % 7));
// 한국 날짜 0시를 YouTube가 받는 RFC3339(UTC)로: 2026-08-17 → 2026-08-16T15:00:00Z
const kstStartUTC = d => `${addDays(d, -1)}T15:00:00Z`;

// 검색어 변형 → 비교용 키 (대소문자·공백·기호 무시). 한 글자짜리는 아무 데나 걸리니 뺀다
const termKeys = terms => [...new Set((terms || []).map(keyOf).filter(k => k.length >= 2))];
// 제목+설명에 브랜드 검색어 중 하나라도 있고, 문맥 단어가 정해진 브랜드는 그 단어도 있어야 일치
function matchesBrand(text, keys, ctxWords) {
  const t = keyOf(text);
  if (!keys.some(k => t.includes(k))) return false;
  if (ctxWords && ctxWords.length) return ctxWords.map(keyOf).some(k => t.includes(k));
  return true;
}
const contextFor = brand => COLLECT.context_words[brand] || COLLECT.context_words[String(brand).trim()] || null;

// 설명란에 utm_ 파라미터가 있으면 광고·제휴 링크로 본다 (SPEC 9장 has_utm)
const hasUtm = s => /[?&#;]utm_[a-z]+=/i.test(String(s ?? '')) || /\butm_(source|medium|campaign|content|term)\b/i.test(String(s ?? ''));

// URL로 정하는 link_id. 같은 URL은 언제 돌려도 같은 번호라 links 탭을 덮어써도 판정 기록과 어긋나지 않음
function linkId(url) {
  let h = 0x811c9dc5;
  const s = String(url);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'L' + h.toString(16).padStart(8, '0');
}

// HTTP Request 노드가 실패를 결과로 넘긴 item인가 (onError: continueRegularOutput)
const isErr = j => !!(j && (j.error || (j.json && j.json.error)));
const errText = j => { const e = j.error; return typeof e === 'string' ? e : (e && (e.message || e.description)) || JSON.stringify(e).slice(0, 200); };
// 입력 item이 몇 번째 요청에서 나왔는지 (HTTP 노드가 붙여 주는 pairedItem)
const pairedIndex = it => {
  const p = it && it.pairedItem;
  if (p == null) return null;
  if (typeof p === 'number') return p;
  if (Array.isArray(p)) return p.length ? p[0].item : null;
  return p.item ?? null;
};
const ytUrl = id => `https://www.youtube.com/watch?v=${id}`;
// 실행되지 않은 노드(IF로 건너뛴 쪽)를 읽으면 n8n이 오류를 내므로 빈 목록으로
const safeAll = name => { try { return $(name).all(); } catch (e) { return []; } };
// 브랜드 검색어 변형: 브랜드명 + search_terms, 중복·빈 값 제거
const brandTerms = b => [...new Set([b.brand, ...(b.search_terms || [])].map(s => String(s ?? '').trim()).filter(Boolean))];
// ── 수집 공통 도구 끝 ──
