# dev: Code 노드 원본과 테스트

- `src/*.js`: 워크플로 Code 노드에 들어가는 코드 원본. `_helpers.js`는 여러 노드 맨 앞에 같이 붙는 공통 도구.
- `node n8n/dev/test.js`: n8n 없이 가짜 데이터로 Code 노드를 돌려 보는 테스트.
- `python3 n8n/dev/build.py n8n`: `src`로 워크플로 JSON을 다시 만듦. `python3 n8n/dev/validate.py n8n`: 연결·노드 이름 검사.

n8n 화면에서 직접 고친 뒤 내보낸 JSON이 있으면 그 JSON이 기준입니다. 그때는 `src`도 같이 고치거나, 다시 build하지 마세요.
