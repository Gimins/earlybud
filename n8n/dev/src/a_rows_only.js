// candidates 탭에 쓸 칼럼만 남긴다 (내부용 _ 칼럼 제외)
return $input.all().map(it => {
  const r = {};
  for (const [k, v] of Object.entries(it.json)) if (!k.startsWith('_')) r[k] = v;
  return { json: r };
});
