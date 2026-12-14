#!/usr/bin/env python3
"""① 카테고리 수집 · ③ 브랜드별 재수집을 n8n 워크플로에 끼워 넣는다 (담당: 여은).

승재님이 만든 n8n/WF-A_collect.json, n8n/SUB-3_recollect.json을 읽어서
'여은 코드 자리' 노드를 collect/src/*.js 노드들로 바꾼 뒤 collect/n8n/ 에 쓴다.
n8n/ 폴더 파일은 고치지 않는다. n8n/dev/build.py로 n8n/*.json이 다시 만들어지면 이것도 다시 돌린다.

    python3 collect/build.py            # collect/n8n/*.json 생성
    python3 n8n/dev/validate.py collect/n8n
"""
import json, uuid, pathlib, copy

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'collect' / 'src'
OUT = ROOT / 'collect' / 'n8n'
OUT.mkdir(parents=True, exist_ok=True)
NS = uuid.NAMESPACE_URL

HELP = (ROOT / 'n8n' / 'dev' / 'src' / '_helpers.js').read_text()
COLLECT = (SRC / '_collect.js').read_text()


def js(name):
    """Code 노드에 들어갈 전체 코드: 팀 공통 도구 + 수집 공통 도구 + 노드 코드 (collect/test_collect.js와 같은 순서)"""
    return HELP + '\n' + COLLECT + '\n' + (SRC / name).read_text()


RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 5000}
CRED = {
    'youtube': {'httpQueryAuth': {'id': '', 'name': 'youtube_api'}},       # Query Auth: 이름 key, 값 = API 키
    'naver': {'httpCustomAuth': {'id': '', 'name': 'naver_openapi'}},      # Custom Auth: NAVER API HUB 헤더 X-NCP-APIGW-API-KEY-ID / X-NCP-APIGW-API-KEY
    'sheets': {'googleSheetsOAuth2Api': {'id': '', 'name': 'google_sheets'}},
}


class Patch:
    """기존 워크플로 JSON에 노드를 넣고 빼는 도구 (n8n/dev/build.py의 WF와 같은 모양)"""

    def __init__(self, path):
        self.d = json.loads(path.read_text())
        self.name = self.d['name']

    @property
    def nodes(self):
        return self.d['nodes']

    @property
    def conn(self):
        return self.d['connections']

    def node(self, name):
        return next(n for n in self.nodes if n['name'] == name)

    def remove(self, name):
        """노드를 빼고, 그 노드로 들어오던 연결의 출발 노드 목록을 돌려준다"""
        self.d['nodes'] = [n for n in self.nodes if n['name'] != name]
        self.conn.pop(name, None)
        sources = []
        for a, kinds in self.conn.items():
            for outs in kinds.values():
                for out in outs:
                    if any(c['node'] == name for c in out):
                        sources.append(a)
                    out[:] = [c for c in out if c['node'] != name]
        return sources

    def outgoing(self, name):
        return [c['node'] for outs in self.conn.get(name, {}).get('main', []) for c in outs]

    def add(self, name, type_, ver, params, pos, **extra):
        assert all(n['name'] != name for n in self.nodes), name
        n = {'parameters': params, 'id': str(uuid.uuid5(NS, self.name + '/' + name)), 'name': name,
             'type': type_, 'typeVersion': ver, 'position': list(pos)}
        n.update(extra)
        self.nodes.append(n)
        return name

    def link(self, a, b, out=0):
        c = self.conn.setdefault(a, {}).setdefault('main', [])
        while len(c) <= out:
            c.append([])
        c[out].append({'node': b, 'type': 'main', 'index': 0})

    def chain(self, *names):
        for a, b in zip(names, names[1:]):
            self.link(a, b)

    def save(self, fname):
        (OUT / fname).write_text(json.dumps(self.d, ensure_ascii=False, indent=2) + '\n')
        print('wrote', 'collect/n8n/' + fname, len(self.nodes), 'nodes')


# ── 노드 도우미 ──
def code(w, name, src, pos, **extra):
    return w.add(name, 'n8n-nodes-base.code', 2, {'jsCode': js(src)}, pos, **extra)


def qs(**kw):
    return {'parameters': [{'name': k, 'value': str(v)} for k, v in kw.items()]}


def http_get(w, name, url, query, cred, pos, pages=None, batch=None):
    """GET 요청. 실패해도 멈추지 않고 { error }를 결과로 넘긴다 → 다음 Code 노드가 소스별 실패로 처리"""
    kind = 'httpQueryAuth' if 'httpQueryAuth' in CRED[cred] else 'httpCustomAuth'
    options = {}
    if pages:  # YouTube nextPageToken으로 페이지 넘기기
        options['pagination'] = {'pagination': {
            'parameters': {'parameters': [{'name': 'pageToken', 'value': '={{ $response.body.nextPageToken }}'}]},
            'paginationCompleteWhen': 'other',
            'completeExpression': '={{ !$response.body.nextPageToken }}',
            'limitPagesFetched': True, 'maxRequests': pages, 'requestInterval': 200}}
    if batch:  # 네이버 초당 호출 제한
        options['batching'] = {'batch': {'batchSize': batch, 'batchInterval': 1000}}
    return w.add(name, 'n8n-nodes-base.httpRequest', 4.2, {
        'method': 'GET', 'url': url,
        'authentication': 'genericCredentialType', 'genericAuthType': kind,
        'sendQuery': True, 'queryParameters': query, 'options': options},
        pos, credentials=CRED[cred], onError='continueRegularOutput', **RETRY)


def http_datalab(w, name, pos):
    return w.add(name, 'n8n-nodes-base.httpRequest', 4.2, {
        'method': 'POST', 'url': 'https://naverapihub.apigw.ntruss.com/search-trend/v1/search',
        'authentication': 'genericCredentialType', 'genericAuthType': 'httpCustomAuth',
        'sendBody': True, 'contentType': 'json', 'specifyBody': 'json',
        'jsonBody': '={{ JSON.stringify($json.body) }}',
        'options': {'batching': {'batch': {'batchSize': 3, 'batchInterval': 1000}}}},
        pos, credentials=CRED['naver'], onError='continueRegularOutput', **RETRY)


def if_not_empty(w, name, left, pos):
    return w.add(name, 'n8n-nodes-base.if', 2.3, {
        'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 3},
                       'conditions': [{'id': str(uuid.uuid5(NS, w.name + name)), 'leftValue': left, 'rightValue': '',
                                       'operator': {'type': 'string', 'operation': 'notEmpty', 'singleValue': True}}],
                       'combinator': 'and'},
        'looseTypeValidation': True, 'options': {}}, pos)


def doc(expr):
    return {'__rl': True, 'value': '={{ ' + expr + ' }}', 'mode': 'id'}


def sheet(tab):
    return {'__rl': True, 'value': tab, 'mode': 'name'}


def sheets_write(w, name, tab, doc_expr, pos, match=None):
    params = {'authentication': 'oAuth2', 'operation': 'appendOrUpdate' if match else 'append',
              'documentId': doc(doc_expr), 'sheetName': sheet(tab),
              'columns': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [match] if match else [],
                          'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False},
              'options': {'cellFormat': 'RAW', 'handlingExtraData': 'insertInNewColumn'}}
    return w.add(name, 'n8n-nodes-base.googleSheets', 4.7, params, pos, credentials=CRED['sheets'], **RETRY)


def sheets_read(w, name, tab, doc_expr, pos):
    return w.add(name, 'n8n-nodes-base.googleSheets', 4.7, {
        'authentication': 'oAuth2', 'operation': 'read',
        'documentId': doc(doc_expr), 'sheetName': sheet(tab), 'options': {}},
        pos, credentials=CRED['sheets'], alwaysOutputData=True, executeOnce=True, **RETRY)


def http_more(w, name, url, query, pos):
    """③ 다음 페이지: 계획 item의 pageToken부터 시작해 그 item의 pages만큼 받는다 (Y5 한도 관리)"""
    return w.add(name, 'n8n-nodes-base.httpRequest', 4.2, {
        'method': 'GET', 'url': url,
        'authentication': 'genericCredentialType', 'genericAuthType': 'httpQueryAuth',
        'sendQuery': True, 'queryParameters': query, 'options': {'pagination': {'pagination': {
            'parameters': {'parameters': [{'name': 'pageToken', 'value': '={{ $response.body.nextPageToken }}'}]},
            'paginationCompleteWhen': 'other',
            # $pageCount는 첫 페이지를 받은 뒤 1 (12/9 서버 시험: '+ 1'이면 한 페이지씩 모자람)
            # 최근 3주만 세는 검색(count_from)은 3주 전보다 옛 영상이 5개 이상 나오면 멈춤 (_collect.js ytPassed와 같은 조건, 12/14)
            'completeExpression': "={{ !$response.body.nextPageToken || $pageCount >= $json.pages || (!!$json.count_from && ($response.body.items || []).filter(v => String((v.snippet || {}).publishedAt || '') < $json.count_from).length >= 5) }}",
            'limitPagesFetched': True, 'maxRequests': 9, 'requestInterval': 200}}}},
        pos, credentials=CRED['youtube'], onError='continueRegularOutput', **RETRY)


def sheets_clear(w, name, tab, doc_expr, pos):
    return w.add(name, 'n8n-nodes-base.googleSheets', 4.7, {
        'authentication': 'oAuth2', 'operation': 'clear', 'documentId': doc(doc_expr), 'sheetName': sheet(tab),
        'clear': 'wholeSheet', 'keepFirstRow': True},
        pos, credentials=CRED['sheets'], executeOnce=True, **RETRY)


def note(w, name, text, pos, width=420, height=220, color=None):
    params = {'content': text, 'height': height, 'width': width}
    if color:
        params['color'] = color
    return w.add(name, 'n8n-nodes-base.stickyNote', 1, params, pos)


YT_SEARCH = 'https://www.googleapis.com/youtube/v3/search'
YT_VIDEOS = 'https://www.googleapis.com/youtube/v3/videos'
# 네이버 검색·데이터랩은 2026-07-31부터 신규 키를 NAVER API HUB(네이버 클라우드)에서만 발급 → 주소·헤더가 HUB 기준
NAVER_SEARCH = '=https://naverapihub.apigw.ntruss.com/search/v1/{{ $json.endpoint }}'

# ═════════════ WF-A: ① 카테고리 수집 ═════════════
w = Patch(ROOT / 'n8n' / 'WF-A_collect.json')
SHEET = "$('설정 정리').first().json.sheet_id"
if any(n['name'] == '① 카테고리 수집 (여은)' for n in w.nodes):  # 예전 뼈대 (월요일에 직접 수집)
    PH = '① 카테고리 수집 (여은)'
    x0, y0 = w.node(PH)['position']
    before = w.remove(PH)
    after = [n for n in ['posts 읽기'] if any(m['name'] == n for m in w.nodes)]
    assert len(before) == 1 and after, (before, after)  # 앞 노드: n8n 뼈대에서 ① 바로 앞 (12/12부터 '카페 결과 읽기')
    SHEET = "$('설정 정리').first().json.sheet_id"
    y = y0 + 340  # ①은 아래 줄에 놓고 posts 읽기로 다시 올라간다
    code(w, '① YouTube 요청', 'c1_yt_requests.js', (x0 - 220, y))
    http_get(w, '① YouTube 검색', YT_SEARCH, qs(
        part='snippet', q='={{ $json.q }}', type='video', order='date',
        publishedAfter='={{ $json.publishedAfter }}', publishedBefore='={{ $json.publishedBefore }}',
        regionCode='KR', relevanceLanguage='ko', maxResults=50), 'youtube', (x0, y), pages=4)
    code(w, '① posts 행 만들기', 'c1_posts.js', (x0 + 660, y))
    if_not_empty(w, '① 글 있나', '={{ $json.url }}', (x0 + 880, y))
    sheets_clear(w, 'posts 비우기', 'posts', SHEET, (x0 + 1100, y - 120))
    w.add('① 쓸 행', 'n8n-nodes-base.code', 2, {'jsCode': "return $('① posts 행 만들기').all().filter(i => i.json.url);"},
          (x0 + 1320, y - 120))
    sheets_write(w, 'posts 쓰기', 'posts', SHEET, (x0 + 1540, y - 120))
    code(w, '① 요약', 'c1_summary.js', (x0 + 1760, y), executeOnce=True)
    w.chain(before[0], '① YouTube 요청', '① YouTube 검색', '① posts 행 만들기', '① 글 있나')
    w.link('① 글 있나', 'posts 비우기', out=0)
    w.link('① 글 있나', '① 요약', out=1)
    w.chain('posts 비우기', '① 쓸 행', 'posts 쓰기', '① 요약', 'posts 읽기')
    note(w, '① 수집', """### ① 카테고리 수집 (여은)
    settings `category_queries` 검색어마다 최근 4주 YouTube 영상 → **posts 탭을 비우고 새로 씀**
    - YouTube search.list (최대 4페이지 × 50)
    - 블로그·카페는 여기서 받지 않음: WF-F·WF-G가 매일 쌓음 (blog_posts·cafe_posts), ②가 지난 4주를 셈
    - 4주 밖 글은 버림, 같은 URL은 하나만
    - 키: **youtube_api**, **naver_openapi**
    - 한 소스가 실패해도 나머지로 진행. 전부 실패하면 멈춤 → WF-E""", (x0 - 240, y + 180), width=520, height=220, color=6)
else:  # 12/12부터: 블로그·카페·YouTube 모두 n8n WF-F·G·H가 매일 쌓고 WF-A는 세기만 함 → ① 없음, 올영만 붙임
    x0, y0 = 880, 80
    y = y0 + 340
# ── 올영 랭킹 (12/9 승재 승인 결정 7: '이미 큰 브랜드' 판단 + 은지님 올영 모니터링이 같은 탭을 씀) ──
# 뷰틱스랩 공개 랭킹(키 없음). 지난주·그 전 주 2페이지, 요청 사이 2.5초. 과제(비상업) 용도, 출처 표기.
code(w, '올영 랭킹 요청', 'oy_requests.js', (x0 - 220, y + 340), executeOnce=True)
w.add('올영 랭킹 페이지', 'n8n-nodes-base.httpRequest', 4.2, {
    'method': 'GET', 'url': '={{ $json.url }}',
    'sendHeaders': True, 'headerParameters': {'parameters': [{'name': 'User-Agent', 'value': 'Mozilla/5.0 (compatible; earlybud-class-project)'}]},
    'options': {'response': {'response': {'responseFormat': 'text'}},
                'batching': {'batch': {'batchSize': 1, 'batchInterval': 2500}}}},
    (x0, y + 340), onError='continueRegularOutput', **RETRY)
code(w, '올영 랭킹 행', 'oy_rows.js', (x0 + 220, y + 340))
if_not_empty(w, '올영 행 있나', '={{ $json.key }}', (x0 + 440, y + 340))
sheets_write(w, 'oy_ranking 쓰기', 'oy_ranking', "$('설정 정리').first().json.sheet_id", (x0 + 660, y + 340), match='key')
w.link('설정 정리', '올영 랭킹 요청')
w.chain('올영 랭킹 요청', '올영 랭킹 페이지', '올영 랭킹 행', '올영 행 있나')
w.link('올영 행 있나', 'oy_ranking 쓰기', out=0)
w.save('WF-A_collect.json')

# ═════════════ SUB-3: ③ 브랜드별 재수집 ═════════════
w = Patch(ROOT / 'n8n' / 'SUB-3_recollect.json')
PH = '③ 브랜드별 재수집 (여은 코드 자리)'
before = w.remove(PH)
assert before == ['받기'], before
w.d['nodes'] = [n for n in w.nodes if n['name'] != '안내']  # 자리 안내 메모는 새 메모로 바꿈
SUB = "$('받기').first().json.sheet_id"
X = 240
YT_Q = dict(part='snippet', q='={{ $json.q }}', type='video', order='date',
            publishedAfter='={{ $json.publishedAfter }}', publishedBefore='={{ $json.publishedBefore }}',
            regionCode='KR', relevanceLanguage='ko', maxResults=50)
sheets_read(w, 'weekly 읽기 (지난 수집)', 'weekly', SUB, (X - 220, 200))
code(w, '③ 준비', 's3_prepare.js', (X, 0), executeOnce=True)
http_get(w, '③ YouTube 1쪽', YT_SEARCH, qs(**YT_Q), 'youtube', (X + 220, 0))
code(w, '③ 다음 쪽 계획', 's3_more_pages.js', (X + 440, 0), executeOnce=True)
if_not_empty(w, '다음 쪽 받나', '={{ $json.fetch ? "y" : "" }}', (X + 660, 0))
http_more(w, '③ YouTube 다음 쪽', YT_SEARCH, qs(**YT_Q, pageToken='={{ $json.pageToken }}'), (X + 880, -160))
# 12/14 승재: 1차 다음 페이지를 받고 실제로 쓴 만큼 뺀 남은 예산으로 덜 받은 브랜드명 검색을 이어 받고, 그다음 제품명 검색
code(w, '③ 이어 받기 계획', 's3_continue.js', (X + 880, 160), executeOnce=True)
if_not_empty(w, '이어 받기 받나', '={{ $json.fetch ? "y" : "" }}', (X + 1000, 320))
http_more(w, '③ YouTube 이어 받기', YT_SEARCH, qs(**YT_Q, pageToken='={{ $json.pageToken }}'), (X + 1100, 480))
code(w, '③ 영상 ID 묶기', 's3_video_ids.js', (X + 1100, 0), executeOnce=True)
http_get(w, '③ 영상 정보', YT_VIDEOS, qs(part='snippet,statistics', id='={{ $json.ids }}', maxResults=50),
         'youtube', (X + 1320, 0))
code(w, '③ 데이터랩 요청', 's3_datalab_requests.js', (X + 1540, 0), executeOnce=True)
http_datalab(w, '③ 데이터랩', (X + 1760, 0))
# 12/14 승재: 카페 근거에 날짜를 붙이려고 WF-G 카페 탭(처음 본 날)을 읽음
sheets_read(w, '카페 날짜 읽기', 'cafe_posts', SUB, (X + 1870, 200))
code(w, '③ 근거 요청', 's3_naver_requests.js', (X + 1980, 0), executeOnce=True)
if_not_empty(w, '근거 받나', '={{ $json.q }}', (X + 2200, 0))
http_get(w, '③ 네이버 근거', NAVER_SEARCH, qs(query='={{ $json.q }}', display=100, sort='date', format='json'),
         'naver', (X + 2420, -140), batch=5)
code(w, '③ 브랜드 행 만들기', 's3_brand_rows.js', (X + 2640, 0), executeOnce=True)
code(w, '③ weekly 펼치기', 's3_weekly_rows.js', (X + 2860, 0))
if_not_empty(w, 'weekly 있나', '={{ $json.key }}', (X + 3080, 0))
sheets_write(w, 'weekly 쓰기', 'weekly', SUB, (X + 3300, -140), match='key')
code(w, '③ links 펼치기', 's3_link_rows.js', (X + 3520, 0), executeOnce=True)
if_not_empty(w, 'links 있나', '={{ $json.url }}', (X + 3740, 0))
sheets_write(w, 'links 쓰기', 'links', SUB, (X + 3960, -140), match='url')
code(w, '③ 결과', 's3_result.js', (X + 4180, 0), executeOnce=True)
w.chain('받기', 'weekly 읽기 (지난 수집)', '③ 준비', '③ YouTube 1쪽', '③ 다음 쪽 계획', '다음 쪽 받나')
w.link('다음 쪽 받나', '③ YouTube 다음 쪽', out=0)
w.link('다음 쪽 받나', '③ 이어 받기 계획', out=1)
w.chain('③ YouTube 다음 쪽', '③ 이어 받기 계획', '이어 받기 받나')
w.link('이어 받기 받나', '③ YouTube 이어 받기', out=0)
w.link('이어 받기 받나', '③ 영상 ID 묶기', out=1)
w.chain('③ YouTube 이어 받기', '③ 영상 ID 묶기', '③ 영상 정보', '③ 데이터랩 요청', '③ 데이터랩',
        '카페 날짜 읽기', '③ 근거 요청', '근거 받나')
w.link('근거 받나', '③ 네이버 근거', out=0)
w.link('근거 받나', '③ 브랜드 행 만들기', out=1)
w.chain('③ 네이버 근거', '③ 브랜드 행 만들기', '③ weekly 펼치기', 'weekly 있나')
w.link('weekly 있나', 'weekly 쓰기', out=0)
w.link('weekly 있나', '③ links 펼치기', out=1)
w.chain('weekly 쓰기', '③ links 펼치기', 'links 있나')
w.link('links 있나', 'links 쓰기', out=0)
w.link('links 있나', '③ 결과', out=1)
w.chain('links 쓰기', '③ 결과')
note(w, '안내', """## SUB-3 재수집 (여은)
WF-A(라이브)와 WF-D(백테스트)가 **같은 형식**으로 부름 (n8n/README.md "③ 재수집").
1. 브랜드 × 검색어마다 YouTube 첫 페이지 → 다음 쪽 계획(예산 안에서 브랜드명 검색 먼저) → videos.list로 설명란 전체
   → 제목+설명에 검색어 변형이 있고 **한글이 있는** 영상만 주별로 셈 (12/9 승인 Y2·Y5)
   라이브: 지난주에도 v2로 센 브랜드는 **최근 3주만** 검색, 그 전 주는 weekly 탭 기록 (Y7).
   16주 500개를 넘는 속도면 '큰 브랜드' → mentions 대신 over_cap 행 하나 (Y4)
2. 데이터랩: 브랜드당 1번, 기간 전체
3. 라이브만: 근거 링크 (YouTube 최신 20개, 블로그·카페는 100개씩 받아 브랜드명·4주·거래 카페로 거른 뒤 20개씩)
4. weekly 탭(기준 **key** = brand|week_start|source|metric), links 탭(기준 url)에 덮어쓰기

**키**: youtube_api(Query Auth, 이름 `key`), naver_openapi(Custom Auth, NAVER API HUB 키), google_sheets
**weekly 탭 맨 오른쪽에 `key` 칼럼 머리글**이 있어야 덮어쓰기가 됩니다.
소스가 실패하면 그 소스는 행을 안 쓰고 status = failed. 전부 실패하면 멈춤 → WF-E""",
     (0, -420), width=620, height=300, color=6)
w.save('SUB-3_recollect.json')
