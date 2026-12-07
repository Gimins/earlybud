#!/usr/bin/env python3
"""여은님에게 받은 API 키를 n8n credential로 등록하고, 얼리버드 워크플로 노드에 연결한다.

    python3 n8n/dev/setup_keys.py           # 키 확인 → credential 만들기/고치기 → 노드 연결
    python3 n8n/dev/setup_keys.py --check   # 키가 맞는지만 확인 (n8n은 안 건드림)
    python3 n8n/dev/setup_keys.py --dry     # n8n에서 무엇을 바꿀지 보여 주기만

키는 레포 맨 위 `.env`(git에 안 올라감)에서 읽는다. 화면에는 키 값을 찍지 않는다.
표준 라이브러리만 쓴다.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_PATH = os.path.join(ROOT, ".env")
STATE_PATH = os.path.join(ROOT, ".env.n8n_state.json")  # credential ID만 기록 (.gitignore의 .env.*)

# 레포의 워크플로 이름 (서버의 "(old 12/01)" 붙은 옛 버전은 건드리지 않음)
WORKFLOW_NAMES = [
    "SUB-3 재수집 (여은)", "SUB-4 점수 (은지)", "WF-E 오류 알림", "WF-A 수집 (①②③)",
    "WF-B 선별·전달 (④⑤⑥)", "WF-C 카드 (웹훅)", "WF-D 백테스트",
]
# n8n 2.x 공개 API가 PUT에서 받는 settings 키
SETTINGS_OK = {
    "saveExecutionProgress", "saveManualExecutions", "saveDataErrorExecution", "saveDataSuccessExecution",
    "executionTimeout", "errorWorkflow", "timezone", "executionOrder", "callerPolicy", "callerIds",
    "timeSavedPerExecution", "availableInMCP",
}


def load_env():
    if not os.path.exists(ENV_PATH):
        sys.exit(f"키 파일이 없습니다: {ENV_PATH}")
    env = {}
    for line in open(ENV_PATH, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def http(method, url, headers=None, body=None, timeout=60):
    data = None
    headers = dict(headers or {})
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode() or "{}"
            return r.status, json.loads(raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"message": raw[:300]}
    except urllib.error.URLError as e:
        return 0, {"message": str(e.reason)}


def short(body):
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):
            return str(err.get("message") or err)[:200]
        return str(body.get("message") or err or body)[:200]
    return str(body)[:200]


# ---------- 1. 키가 맞는지 각 서비스에 직접 물어보기 ----------

def check_youtube(env):
    k = env.get("YOUTUBE_API_KEY")
    if not k:
        return None, "비어 있음"
    # videos.list 1건 = 할당량 1유닛
    st, b = http("GET", "https://www.googleapis.com/youtube/v3/videos?" + urllib.parse.urlencode(
        {"part": "id", "id": "jNQXAC9IVRw", "key": k}))
    return (st == 200), ("OK" if st == 200 else f"HTTP {st}: {short(b)}")


def check_naver(env):
    i, s = env.get("NAVER_CLIENT_ID"), env.get("NAVER_CLIENT_SECRET")
    if not i or not s:
        return None, "비어 있음"
    st, b = http("GET", "https://naverapihub.apigw.ntruss.com/search/v1/blog?" + urllib.parse.urlencode(
        {"query": "마스크팩", "display": 1}), {"X-NCP-APIGW-API-KEY-ID": i, "X-NCP-APIGW-API-KEY": s})
    if st != 200:
        return False, f"블로그 검색 HTTP {st}: {short(b)}"
    st, b = http("POST", "https://naverapihub.apigw.ntruss.com/search-trend/v1/search",
                 {"X-NCP-APIGW-API-KEY-ID": i, "X-NCP-APIGW-API-KEY": s},
                 {"startDate": "2026-11-01", "endDate": "2026-11-29", "timeUnit": "week",
                  "keywordGroups": [{"groupName": "마스크팩", "keywords": ["마스크팩"]}]})
    if st != 200:
        return False, f"블로그 검색은 OK, 검색어 트렌드 HTTP {st}: {short(b)} (HUB Application에 Data Lab 추가 필요)"
    return True, "OK (블로그 검색 · 검색어 트렌드)"


def check_mail_relay(env):
    """메일 중계(Apps Script 웹 앱, n8n/dev/mail_relay.gs)에 ping만 보낸다. 메일은 안 보냄.
    Railway Hobby는 SMTP 포트가 막혀 있어서 n8n은 이 웹 앱에 HTTPS로 메일을 부탁한다."""
    u, s = env.get("MAIL_RELAY_URL"), env.get("MAIL_RELAY_SECRET")
    if not u or not s:
        return None, "비어 있음"
    st, b = http("POST", u + ("&" if "?" in u else "?") + urllib.parse.urlencode({"secret": s}), body={"ping": True})
    if st == 200 and isinstance(b, dict) and b.get("ok") and b.get("pong"):
        return True, f"OK (오늘 남은 발송 {b.get('remaining')}명)"
    if isinstance(b, dict) and b.get("error") == "unauthorized":
        return False, "비밀값이 다름: 스크립트 속성 RELAY_SECRET과 .env MAIL_RELAY_SECRET을 같게"
    return False, f"HTTP {st}: {short(b)} (웹 앱 배포·액세스 권한 '모든 사용자' 확인)"


def check_openai(env):
    k = env.get("OPENAI_API_KEY")
    if not k:
        return None, "비어 있음 (지금처럼 'OpenAI account' 사용)"
    st, b = http("GET", "https://api.openai.com/v1/models", {"Authorization": f"Bearer {k}"})
    return (st == 200), ("OK" if st == 200 else f"HTTP {st}: {short(b)}")


# 슬롯 이름(워크플로 JSON의 credential 이름) → (n8n 타입, 검사 함수, data 만들기)
SLOTS = {
    "youtube_api": ("httpQueryAuth", check_youtube,
                    lambda e: {"name": "key", "value": e["YOUTUBE_API_KEY"]}),
    "naver_openapi": ("httpCustomAuth", check_naver,
                      lambda e: {"json": json.dumps({"headers": {
                          "X-NCP-APIGW-API-KEY-ID": e["NAVER_CLIENT_ID"],
                          "X-NCP-APIGW-API-KEY": e["NAVER_CLIENT_SECRET"]}})}),
    "mail_relay": ("httpQueryAuth", check_mail_relay,
                   lambda e: {"name": "secret", "value": e["MAIL_RELAY_SECRET"]}),
    "llm": ("openAiApi", check_openai,
            lambda e: {"apiKey": e["OPENAI_API_KEY"]}),
}


# ---------- 2. n8n ----------

class N8n:
    def __init__(self, base, key):
        self.base = base.rstrip("/") + "/api/v1"
        self.h = {"X-N8N-API-KEY": key, "Accept": "application/json"}

    def __call__(self, method, path, body=None):
        return http(method, self.base + path, self.h, body, timeout=120)

    def paged(self, path):
        out, cursor = [], None
        while True:
            sep = "&" if "?" in path else "?"
            st, b = self("GET", path + sep + "limit=100" + (f"&cursor={cursor}" if cursor else ""))
            if st != 200:
                return st, b
            out += b.get("data", [])
            cursor = b.get("nextCursor")
            if not cursor:
                return 200, out


def load_state():
    try:
        return json.load(open(STATE_PATH))
    except (OSError, ValueError):
        return {}


def main():
    args = set(sys.argv[1:])
    env = load_env()

    print("== 1. 키 확인 (각 서비스에 직접 요청)")
    ready = {}
    bad = False
    for slot, (_, check, _) in SLOTS.items():
        ok, msg = check(env)
        mark = {True: "✓", False: "✗", None: "-"}[ok]
        print(f"  {mark} {slot:<14} {msg}")
        if ok:
            ready[slot] = True
        elif ok is False:
            bad = True
    if bad:
        print("\n✗ 틀린 키가 있습니다. .env를 고치거나 여은님께 다시 받은 뒤 다시 실행하세요. n8n은 건드리지 않았습니다.")
        sys.exit(1)
    if "--check" in args:
        return
    if not ready:
        sys.exit("\n넣은 키가 없습니다. .env에 값을 붙여 넣은 뒤 다시 실행하세요.")

    base, apikey = env.get("N8N_URL"), env.get("N8N_API_KEY")
    if not base or not apikey:
        sys.exit("\n.env에 N8N_URL, N8N_API_KEY가 필요합니다 (n8n → Settings → n8n API → Create an API key).")
    n8n = N8n(base, apikey)
    dry = "--dry" in args

    print("\n== 2. n8n 워크플로 찾기")
    st, wfs = n8n.paged("/workflows")
    if st != 200:
        sys.exit(f"  ✗ 워크플로 목록을 못 읽음 HTTP {st}: {short(wfs)} (N8N_API_KEY 확인)")
    ids_env = [x.strip() for x in env.get("N8N_WORKFLOW_IDS", "").split(",") if x.strip()]
    if ids_env:
        targets = [w for w in wfs if w["id"] in ids_env]
    else:
        targets = [w for w in wfs if w["name"] in WORKFLOW_NAMES]
        # 같은 이름이 다른 사람 프로젝트에도 있으면, 7개가 가장 많이 모여 있는 프로젝트(= 내 프로젝트)만 남김
        def proj(w):
            return ((w.get("shared") or [{}])[0]).get("projectId")
        projs = [proj(w) for w in targets]
        mine = max(set(projs), key=projs.count) if projs else None
        targets = [w for w in targets if proj(w) == mine]
        names = [w["name"] for w in targets]
        dup = sorted({n for n in names if names.count(n) > 1})
        if dup:
            print(f"  ✗ 같은 이름의 워크플로가 여러 개 있습니다: {dup}")
            for w in wfs:
                if w["name"] in dup:
                    pnames = [s.get("project", {}).get("name") for s in w.get("shared", []) or []]
                    print(f"     {w['id']}  {w['name']}  {', '.join(p for p in pnames if p)}")
            sys.exit("  .env의 N8N_WORKFLOW_IDS에 내 워크플로 ID 7개를 쉼표로 적고 다시 실행하세요.")
    for w in targets:
        print(f"  · {w['name']} ({w['id']}){' · 켜짐' if w.get('active') else ''}")
    missing = set(WORKFLOW_NAMES) - {w["name"] for w in targets}
    if missing and not ids_env:
        print(f"  ! 서버에서 못 찾은 이름: {sorted(missing)}")

    # 이미 있는 credential: 상태 파일 → 내 워크플로 노드에 붙은 ID 순으로 찾음.
    # 서버 전체 credential 목록은 쓰지 않음: owner에게는 다른 팀원 프로젝트의 같은 이름 키(여은 youtube_api 등)도
    # 보여서, 그걸 고르면 남의 키를 덮어쓰게 됨. 새로 만들면 API 키 주인(승재) 개인 프로젝트에 생김.
    state = load_state()
    existing = {}
    for w in targets:
        for node in w.get("nodes", []):
            for ctype, ref in (node.get("credentials") or {}).items():
                if ref.get("id") and ref.get("name"):
                    existing.setdefault((ref["name"], ctype), ref["id"])

    print("\n== 3. credential 만들기/고치기")
    cred_ids = {}
    for slot in ready:
        ctype, _, make = SLOTS[slot]
        data = make(env)
        cid = state.get(slot) or existing.get((slot, ctype))
        if dry:
            print(f"  (dry) {slot}: {'고치기 ' + cid if cid else '새로 만들기'}")
            cred_ids[slot] = cid or "DRY"
            continue
        if cid:
            st, b = n8n("PATCH", f"/credentials/{cid}", {"name": slot, "type": ctype, "data": data})
            if st == 200:
                print(f"  ✓ {slot}: 값 바꿈 ({cid})")
                cred_ids[slot] = cid
                continue
            print(f"  · {slot}: 기존 {cid} 고치기 실패(HTTP {st}: {short(b)}) → 새로 만듦")
        st, b = n8n("POST", "/credentials", {"name": slot, "type": ctype, "data": data})
        if st not in (200, 201):
            sys.exit(f"  ✗ {slot} 만들기 실패 HTTP {st}: {short(b)}")
        cred_ids[slot] = b["id"]
        state[slot] = b["id"]
        print(f"  ✓ {slot}: 새로 만듦 ({b['id']})")
    if not dry:
        with open(STATE_PATH, "w") as f:
            json.dump(state, f, indent=1)

    print("\n== 4. 워크플로 노드에 연결")
    for w in targets:
        changed = []
        for node in w.get("nodes", []):
            for ctype, ref in (node.get("credentials") or {}).items():
                slot = ref.get("name")
                if slot in cred_ids and SLOTS[slot][0] == ctype and ref.get("id") != cred_ids[slot]:
                    node["credentials"][ctype] = {"id": cred_ids[slot], "name": slot}
                    changed.append(node["name"])
        if not changed:
            print(f"  · {w['name']}: 바꿀 노드 없음")
            continue
        if dry:
            print(f"  (dry) {w['name']}: {', '.join(changed)}")
            continue
        body = {"name": w["name"], "nodes": w["nodes"], "connections": w["connections"],
                "settings": {k: v for k, v in (w.get("settings") or {}).items() if k in SETTINGS_OK}}
        st, b = n8n("PUT", f"/workflows/{w['id']}", body)
        if st != 200:
            print(f"  ✗ {w['name']}: 저장 실패 HTTP {st}: {short(b)}")
            continue
        print(f"  ✓ {w['name']}: {', '.join(changed)}")

    print("\n끝. 다음: n8n README '테스트하는 법' 2번(WF-D, backtest_brands=메노킨)부터 돌려 보세요."
          if not dry else "\n(dry) 실제로 바꾸려면 --dry 없이 다시 실행하세요.")


if __name__ == "__main__":
    main()
