import { getPublishedDiseaseHistory, getPublishedDiseaseRows } from './diseaseReportStore.js';
import { MINIMUM_PUBLIC_COUNT } from '../constants/diseaseMapCatalog.js';
export function previousMonth(month) {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}
export function comparePublishedRows(current, previous) {
  const lookup = new Map(previous.map((row) => [`${row.city}/${row.disease}`, row]));
  return current.map((row) => {
    const prior = lookup.get(`${row.city}/${row.disease}`);
    // Missing may mean suppressed, not zero. Do not infer a hidden count.
    const visible = (entry) => entry.synthetic || entry.count >= MINIMUM_PUBLIC_COUNT;
    const comparable = Boolean(prior && visible(prior) && visible(row));
    return { ...row, previousCount: comparable ? prior.count : null,
      changeCount: comparable ? row.count - prior.count : null,
      trend: !comparable ? 'unavailable' : row.count > prior.count ? 'increased' : row.count < prior.count ? 'decreased' : 'unchanged',
      synthetic: Boolean(row.synthetic || prior?.synthetic) };
  });
}
export async function getDiseaseMap(month, { includeHistory = false } = {}) {
  const priorMonth = previousMonth(month);
  if (includeHistory) {
    const months = [month];
    while (months.length < 12 && months[0] > '2000-01') months.unshift(previousMonth(months[0]));
    const rows = await getPublishedDiseaseHistory(months[0], month);
    const history = months.map((period) => ({
      month: period,
      rows: rows.filter((row) => row.month === period).map(({ city, disease, count, synthetic }) =>
        ({ city, disease, count, synthetic })),
    }));
    const current = history.at(-1).rows;
    const previous = history.at(-2)?.rows ?? [];
    return { rows: comparePublishedRows(current, previous), previousMonth: priorMonth, history };
  }
  const [current, previous] = await Promise.all([
    getPublishedDiseaseRows(month), getPublishedDiseaseRows(priorMonth),
  ]);
  return { rows: comparePublishedRows(current, previous), previousMonth: priorMonth };
}
