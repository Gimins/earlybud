# dev: Code 노드 원본과 테스트

- `src/*.js`: 워크플로 Code 노드에 들어가는 코드 원본. `_helpers.js`는 여러 노드 맨 앞에 같이 붙는 공통 도구.
- `node n8n/dev/test.js`: n8n 없이 가짜 데이터로 Code 노드를 돌려 보는 테스트.
- `python3 n8n/dev/build.py n8n`: `src`로 워크플로 JSON을 다시 만듦. `python3 n8n/dev/validate.py n8n`: 연결·노드 이름 검사.

n8n 화면에서 직접 고친 뒤 내보낸 JSON이 있으면 그 JSON이 기준입니다. 그때는 `src`도 같이 고치거나, 다시 build하지 마세요.

## 키 연결: `setup_keys.py`

API 키를 n8n credential로 만들고 워크플로 7개의 노드에 연결합니다. 키를 새로 받았을 때, 키를 바꿨을 때, 워크플로를 다시 Import해서 키가 빨갛게 보일 때 씁니다. 화면에서 노드마다 키를 고르는 일을 대신합니다.

```bash
python3 n8n/dev/setup_keys.py --check   # 키가 맞는지만 확인 (n8n은 안 건드림)
python3 n8n/dev/setup_keys.py --dry     # n8n에서 무엇을 바꿀지 보여 주기만
python3 n8n/dev/setup_keys.py           # 실제로 credential 만들기/고치기 → 노드 연결
```

키는 레포 맨 위 `.env`에서 읽습니다 (`.gitignore`에 있어 올라가지 않음). 비어 있는 키는 건너뜁니다.

```
YOUTUBE_API_KEY=
NAVER_CLIENT_ID=          # NAVER API HUB 키 (검색 + 검색어 트렌드)
NAVER_CLIENT_SECRET=
MAIL_RELAY_URL=           # 메일 중계 웹 앱 주소 (아래 "메일 중계")
MAIL_RELAY_SECRET=        # 긴 무작위 문자열. 웹 앱 스크립트 속성 RELAY_SECRET과 같게
OPENAI_API_KEY=           # 비우면 n8n의 기존 llm credential을 그대로 씀
N8N_URL=https://<n8n 주소>
N8N_API_KEY=              # n8n → Settings → n8n API → Create an API key
N8N_WORKFLOW_IDS=         # 선택. 같은 이름 워크플로가 여러 개라 멈추면 내 워크플로 ID 7개를 쉼표로
```

- 키를 넣기 전에 YouTube·네이버·OpenAI에 직접 요청하고 메일 중계에는 ping만 보내서(메일은 안 보냄) 맞는지 봅니다. 하나라도 틀리면 n8n은 건드리지 않고 멈춥니다. 키 주인(여은)은 `--check`만 돌려 받은 키를 확인할 수 있습니다.
- `google_sheets`는 OAuth라 이 스크립트가 다루지 않습니다. n8n 화면에서 연결합니다.
- 만든 credential ID는 `.env.n8n_state.json`에 적어 두고 다음 실행 때 같은 credential을 고칩니다 (역시 git에 안 올라감).
- 다른 팀원 프로젝트에 같은 이름의 credential이 있어도 건드리지 않고, 내 워크플로에 붙은 것만 고칩니다.

## 메일 중계: `mail_relay.gs`

n8n 서버(Railway Hobby)는 메일 발송 포트(SMTP)가 막혀 있어서, 메일은 Google Apps Script 웹 앱을 거쳐 보냅니다. n8n → HTTPS로 웹 앱 호출 → 웹 앱을 배포한 사람의 Gmail로 발송.

1. https://script.google.com → 새 프로젝트 → `mail_relay.gs` 내용을 붙여 넣고 저장
2. 프로젝트 설정(톱니바퀴) → 스크립트 속성 추가: `RELAY_SECRET` = `.env`의 `MAIL_RELAY_SECRET`, `ALLOWED_TO` = 받는 사람 주소(쉼표로)
3. 배포 → 새 배포 → 유형 "웹 앱", 실행 "나", 액세스 "모든 사용자" → 권한 승인 ("확인되지 않은 앱"이 나오면 고급 → 이동)
4. 나온 웹 앱 URL(`https://script.google.com/macros/s/.../exec`)을 `.env`의 `MAIL_RELAY_URL`에 넣고 `python3 n8n/dev/setup_keys.py` (ping으로 확인 후 `mail_relay` credential 연결)
5. WF-B·WF-E 상수 노드 `mail_relay_url`에 같은 URL

- 코드를 고치면 배포 → 배포 관리 → 수정 → 새 버전. URL은 그대로입니다.
- 비밀값이 새도 `ALLOWED_TO` 밖으로는 보낼 수 없습니다. 바꾸려면 스크립트 속성과 `.env`를 같이 바꾸고 `setup_keys.py`를 다시 돌립니다.
