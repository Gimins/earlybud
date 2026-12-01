import json, re, sys, pathlib
bad = 0
for f in sorted(pathlib.Path(sys.argv[1]).glob('*.json')):
    d = json.loads(f.read_text())
    names = [n['name'] for n in d['nodes']]
    errs = []
    if len(names) != len(set(names)): errs.append('duplicate names')
    for a, kinds in d['connections'].items():
        if a not in names: errs.append(f'conn from missing {a}')
        for k, outs in kinds.items():
            for out in outs:
                for c in out:
                    if c['node'] not in names: errs.append(f'conn to missing {c["node"]}')
    text = json.dumps(d, ensure_ascii=False)
    for ref in set(re.findall(r"\$\('([^']+)'\)", text)):
        if ref not in names: errs.append(f"$('{ref}') not in workflow")
    # 모든 비-메모 노드가 연결되어 있나
    linked = set(d['connections'])
    for kinds in d['connections'].values():
        for outs in kinds.values():
            for out in outs:
                for c in out: linked.add(c['node'])
    for n in d['nodes']:
        if n['type'] != 'n8n-nodes-base.stickyNote' and n['name'] not in linked: errs.append(f'orphan {n["name"]}')
    print(('✗ ' if errs else '✓ ') + f.name, errs or '')
    bad += len(errs)
sys.exit(1 if bad else 0)
