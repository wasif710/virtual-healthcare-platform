import { useState } from 'react';

const series = [
  { key: 'online', label: 'Online', tone: 'teal' },
  { key: 'inPerson', label: 'In person', tone: 'blue' },
  { key: 'homeVisits', label: 'Home visits', tone: 'purple' },
];

const weekFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-PK', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export default function ServiceTrendChart({ rows, monthly, includeHomeVisits = false, title }) {
  const [selected, setSelected] = useState('all');
  const available = includeHomeVisits ? series : series.slice(0, 2);
  const metrics = available.some(({ key }) => key === selected)
    ? available.filter(({ key }) => key === selected) : available;
  const totals = rows.map((row) => metrics.reduce((total, metric) => total + row[metric.key], 0));
  const step = Math.max(1, Math.ceil(Math.max(0, ...totals) / 4));
  const scale = 4 * step;
  const dates = monthly ? monthFormat : weekFormat;
  const total = totals.reduce((sum, value) => sum + value, 0);

  function periodLabel(period) {
    return dates.format(new Date(`${period}T00:00:00Z`));
  }

  return <>
    <figure className="service-trend" aria-label={title}>
      <div className="vh-chart-filters" role="group" aria-label="Filter by service">
        {[{ key: 'all', label: 'All services' }, ...available].map(({ key, label }) =>
          <button type="button" key={key} aria-pressed={selected === key} onClick={() => setSelected(key)}>{label}</button>)}
      </div>
      <figcaption>{total} completed across {rows.length} {monthly ? 'months' : 'weeks'}{total === 0 && ' · No completed records in this range'}</figcaption>
      <div aria-hidden="true">
        <div className="service-trend__legend">{metrics.map(({ key, label, tone }) => (
          <span key={key}><span className={`trend-fill trend-fill--${tone}`} />{label}</span>
        ))}</div>
        <div className="service-trend__row service-trend__axis">
          <span>{monthly ? 'Month' : 'Week of'}</span><span>{[0, 1, 2, 3, 4].map((tick) => <span key={tick}>{tick * step}</span>)}</span><span>Total</span>
        </div>
        {rows.map((row, index) => <div className="service-trend__row" key={row.period}>
          <span>{periodLabel(row.period)}{row.partial && <small>To date</small>}</span>
          <div className="service-trend__track">
            {metrics.map(({ key, tone }) => <span key={key} className={`trend-fill trend-fill--${tone}`}
              style={{ width: `${row[key] / scale * 100}%` }} />)}
          </div>
          <strong>{totals[index]}</strong>
        </div>)}
      </div>
    </figure>
    <details className="report-trend-detail">
      <summary>View data table</summary>
      <div className="report-table-scroll" role="region" aria-label={`${title} data`} tabIndex={0}>
        <table className="report-table">
          <thead><tr><th scope="col">Period start</th>{metrics.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}<th scope="col">Total</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={row.period}>
            <th scope="row"><time dateTime={row.period}>{periodLabel(row.period)}</time>{row.partial && ' (to date)'}</th>
            {metrics.map(({ key }) => <td key={key}>{row[key]}</td>)}<td>{totals[index]}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}
