// live: Top N만 순위대로 넘긴다
return $('점수 계산').all().map(i => i.json).filter(r => r.is_top).sort((a, b) => a.rank - b.rank).map(r => ({ json: r }));
