export function publishedChartData(history, catalogue, city, disease) {
  const diseases = catalogue.filter((item) => disease === 'all' || disease === item.code);
  const allowed = new Set(diseases.map(({ code }) => code));
  const periods = history.map(({ month, rows }) => {
    const published = rows.filter((row) => allowed.has(row.disease) && (city === 'all' || city === row.city));
    const totals = new Map();
    for (const row of published) totals.set(row.disease, (totals.get(row.disease) ?? 0) + row.count);
    return { month, published, totals };
  });
  const current = periods.at(-1);
  const previous = periods.at(-2);
  const comparison = diseases.map((item) => ({
    ...item, current: current?.totals.get(item.code) ?? null, previous: previous?.totals.get(item.code) ?? null,
  }));
  const distribution = comparison.filter((item) => item.current > 0).map((item) => ({ ...item, count: item.current }));
  const sum = (period) => period?.published.reduce((total, row) => total + row.count, 0) ?? null;
  const total = current?.published.length ? sum(current) : null;
  const priorGroups = new Set(previous?.published.map((row) => row.city + '/' + row.disease));
  // Compare totals only when both months publish the same city/disease groups.
  const comparable = priorGroups.size > 0 && current?.published.length === priorGroups.size &&
    current.published.every((row) => priorGroups.has(row.city + '/' + row.disease));
  const change = comparable ? total - sum(previous) : null;
  const largest = distribution.length ? Math.max(...distribution.map((item) => item.count)) : null;
  const leaders = distribution.filter((item) => item.count === largest);
  const firstPublished = periods.findIndex((period) => period.published.length);
  const trend = firstPublished < 0 ? [] : periods.slice(firstPublished).map(({ month, totals }) => ({
    month, ...Object.fromEntries(diseases.map(({ code }) => [code, totals.get(code) ?? null])),
  }));
  return { diseases, comparison, distribution, total, leaders, change, trend };
}
