// WF-C: '시트 한꺼번에 읽기'(batchGet)에서 settings 탭만 행으로 꺼내 설정 정리(settings.js, 다른 워크플로와 같은 코드)에 넘김 (12/16)
const rows = tabRows('settings', '시트 한꺼번에 읽기', 'settings 읽기');
return rows.length ? rows.map(json => ({ json })) : [{ json: {} }];
