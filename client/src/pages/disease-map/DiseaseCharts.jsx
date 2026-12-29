import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useSyncExternalStore } from 'react';

const count = (value) => value == null ? 'Unavailable' : value.toLocaleString();
const monthFormatter = new Intl.DateTimeFormat('en-PK', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthLabel = (month) => monthFormatter.format(new Date(`${month}-01T00:00:00Z`));
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)');
function watchMotion(onChange) {
  const preference = reducedMotion();
  preference.addEventListener('change', onChange);
  return () => preference.removeEventListener('change', onChange);
}
const axis = { fill: '#4d647a', fontSize: 12 };
const tooltipStyle = { borderRadius: 12, border: '1px solid #dce6ed', boxShadow: '0 8px 20px #152c4318' };

export default function DiseaseCharts({ model, month, previousMonth, location, onDisease }) {
  const animate = !useSyncExternalStore(watchMotion, () => reducedMotion().matches, () => true);
  const current = monthLabel(month);
  const previous = monthLabel(previousMonth);
  const percentage = (value) => (value / model.total).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 });
  const hasComparison = model.comparison.some((item) => item.current != null || item.previous != null);
  return <section className="dm-charts" aria-label="Disease visualizations">
    <div className="dm-chart-grid">
      <article className="dm-chart-card">
        <h3>Monthly comparison</h3>
        <p className="dm-muted">{location} · {previous} and {current}</p>
        {hasComparison ? <div className="dm-chart-frame" role="group" aria-label="Grouped bar chart of published counts by disease and month">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={model.comparison} layout="vertical" margin={{ top: 8, right: 18, bottom: 18, left: 0 }}>
              <CartesianGrid horizontal={false} stroke="#e5edf3" strokeDasharray="3 4" />
              <XAxis type="number" allowDecimals={false} tick={axis} label={{ value: 'Published counts', position: 'insideBottom', offset: -12 }} />
              <YAxis type="category" dataKey="name" width={92} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#edf5f8' }} formatter={count} />
              <Legend verticalAlign="top" iconType="circle" />
              <Bar dataKey="previous" name={previous} fill="#6485ad" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={animate} animationDuration={400} />
              <Bar dataKey="current" name={current} fill="#087e86" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={animate} animationDuration={400} />
            </BarChart>
          </ResponsiveContainer>
        </div> : <p className="dm-chart-empty">No published counts for either month.</p>}
        <details className="dm-chart-detail"><summary>View comparison counts</summary><div className="dm-table-wrap"><table>
          <thead><tr><th scope="col">Disease</th><th scope="col">{previous}</th><th scope="col">{current}</th></tr></thead>
          <tbody>{model.comparison.map((item) => <tr key={item.code}><th scope="row">{item.name}</th><td>{count(item.previous)}</td><td>{count(item.current)}</td></tr>)}</tbody>
        </table></div></details>
      </article>
      <article className="dm-chart-card">
        <h3>Disease distribution</h3>
        <p className="dm-muted">{location} · {current}</p>
        {model.distribution.length ? <>
          <div className="dm-donut-frame" role="group" aria-label="Donut chart of published disease shares">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie data={model.distribution} dataKey="count" nameKey="name" innerRadius="62%" outerRadius="85%"
                  paddingAngle={model.distribution.length > 1 ? 3 : 0} stroke="none" isAnimationActive={animate} animationDuration={400}>
                  {model.distribution.map((item) => <Cell key={item.code} fill={item.color} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(value, name) => [`${count(value)} · ${percentage(value)}`, name]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="dm-donut-total"><strong>{count(model.total)}</strong><small>Published total</small></div>
          </div>
          <ul className="dm-chart-list">{model.distribution.map((item) => <li key={item.code}>
            <button type="button" onClick={() => onDisease(item.code)}><span><i style={{ backgroundColor: item.color }} />{item.name}</span>
              <strong>{count(item.count)} <small>{percentage(item.count)}</small></strong></button>
          </li>)}</ul>
        </> : <p className="dm-chart-empty">No published counts for the selected month.</p>}
      </article>
    </div>
    <article className="dm-chart-card">
      <h3>Monthly disease trends</h3>
      <p className="dm-muted">{location} · Up to 12 months ending {current}. Gaps indicate unavailable counts.</p>
      {model.trend.length ? <>
        <div className="dm-trend-frame" role="group" aria-label="Line chart of published monthly counts by disease">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={model.trend} margin={{ top: 8, right: 20, bottom: 16, left: 16 }}>
              <CartesianGrid vertical={false} stroke="#e5edf3" strokeDasharray="3 4" />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={axis} minTickGap={22}
                label={{ value: 'Reporting month', position: 'insideBottom', offset: -9 }} />
              <YAxis allowDecimals={false} tick={axis} width={43} label={{ value: 'Published counts', angle: -90, position: 'insideLeft' }} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={monthLabel} formatter={count} />
              <Legend verticalAlign="top" iconType="plainline" />
              {model.diseases.map((item, index) => <Line key={item.code} dataKey={item.code} name={item.name}
                stroke={item.color} strokeWidth={2.5} strokeDasharray={['', '7 4', '3 3'][index % 3]}
                dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={animate} animationDuration={400} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <details className="dm-chart-detail"><summary>View monthly counts</summary><div className="dm-table-wrap"><table>
          <thead><tr><th scope="col">Month</th>{model.diseases.map((item) => <th key={item.code} scope="col">{item.name}</th>)}</tr></thead>
          <tbody>{model.trend.map((row) => <tr key={row.month}><th scope="row">{monthLabel(row.month)}</th>
            {model.diseases.map((item) => <td key={item.code}>{count(row[item.code])}</td>)}</tr>)}</tbody>
        </table></div></details>
      </> : <p className="dm-chart-empty">No published history for these filters.</p>}
    </article>
  </section>;
}
