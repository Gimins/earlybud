#!/usr/bin/env python3
"""올영 모니터링 '놓치지 않기' 조건 평가 (담당: 은지, 2026-12-09)

oy_ranking(올영 페이셜팩 주간 Top100)만으로 어떤 알림 조건이 나중에 20위 안에 드는 브랜드를
미리(또는 같은 주에) 알려 주는지 잰다. 결과 정리: score/results/oy_monitoring.md

  python score/oy_monitor_eval.py collect/out/oy_ranking.csv

- 앞 8주(BURN)는 '처음 본 브랜드'를 가리기 위한 준비 기간이라 평가에서 뺀다.
- 결과(정답) = 앞 8주에 20위 안에 든 적 없는 브랜드가 처음 20위 안에 든 주.
- 적중 = 알림 뒤 16주 안에 그 결과가 나옴 (백테스트 적중률과 같은 창).
- 같은 브랜드 알림은 4주 안에 한 번만 센다.
"""
import collections
import csv
import statistics
import sys

BURN, H, TOP = 8, 16, 20
f = sys.argv[1] if len(sys.argv) > 1 else 'collect/out/oy_ranking.csv'
R = list(csv.DictReader(open(f, encoding='utf-8-sig')))
weeks = sorted({r['week_start'] for r in R})
W = len(weeks)
best = collections.defaultdict(dict)
for r in R:
    b, i = r['brand'].strip(), weeks.index(r['week_start'])
    best[b][i] = min(best[b].get(i, 999), int(r['rank']))
rk = lambda b, i: best[b].get(i, 101)  # Top100 밖 = 101
first_seen = {b: min(best[b]) for b in best}
new_brands = {b for b in best if first_seen[b] >= BURN}
incumbents = set(best) - new_brands
events = {}
for b in best:
    if any(rk(b, i) <= TOP for i in range(BURN)):
        continue
    t = [i for i in range(BURN, W) if rk(b, i) <= TOP]
    if t:
        events[b] = t[0]


def evaluate(name, fire, pool):
    alerts, tp, caught = [], 0, {}
    for b in sorted(pool):
        last = -99
        for i in range(BURN, W):
            if b in events and events[b] < i:
                break
            if fire(b, i) and i - last >= 4:
                last = i
                alerts.append((b, weeks[i], rk(b, i)))
                e = events.get(b)
                if e is not None and 0 <= e - i <= H:
                    tp += 1
                    caught.setdefault(b, e - i)
    pool_ev = {b for b in events if b in pool}
    n = len(alerts)
    print(f'{name}\n  알림 {n}건 (주 {n / (W - BURN):.2f}건) · 적중 {tp}/{n} · 놓치지 않음 {len(caught)}/{len(pool_ev)}'
          f' · 리드(주) {caught} · 놓침 {sorted(pool_ev - set(caught))}')
    return alerts


print(f'{weeks[0]}~{weeks[-1]} {W}주 · 브랜드 {len(best)}개 · 준비 기간 뒤 처음 본 브랜드 {len(new_brands)}개\n')
alerts = evaluate('M1 처음 본 브랜드의 Top100 진입', lambda b, i: first_seen[b] == i, new_brands)
for b, w, k in sorted(alerts, key=lambda a: a[1]):
    print(f'    {w} {b} {k}위 → {"20위 안 " + weeks[events[b]] if b in events else "-"}')
evaluate('M1a 그중 진입 순위 30위 안', lambda b, i: first_seen[b] == i and rk(b, i) <= 30, new_brands)
evaluate('M1b 그중 진입 순위 31~100위', lambda b, i: first_seen[b] == i and rk(b, i) > 30, new_brands)
for k in (2, 3):
    for top in (40, 100):
        def climb(b, i, k=k, top=top):
            seq = [rk(b, j) for j in range(i - k, i + 1)]
            return TOP < rk(b, i) <= top and all(seq[t + 1] < seq[t] for t in range(k))
        evaluate(f'M2 기존 브랜드 {k}주 연속 순위 상승 & 지금 {top}위 안', climb, incumbents)
