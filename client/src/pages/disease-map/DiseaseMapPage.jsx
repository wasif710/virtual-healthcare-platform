import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';

import { apiRequest } from '../../api/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { publishedChartData } from './publishedChartData.js';

import 'leaflet/dist/leaflet.css';
import '../../styles/disease-map.css';

const DiseaseCharts = lazy(() => import('./DiseaseCharts.jsx'));

function DiseaseChartSummary({ model }) {
  const { total, distribution, leaders, change } = model;
  const count = (value) => value == null ? 'Unavailable' : value.toLocaleString();
  return <div className="dm-stats dm-chart-stats">
    <article><span>Published patient-disease counts</span><strong>{count(total ?? 0)}</strong></article>
    <article><span>Reported disease categories</span><strong>{distribution.length}</strong></article>
    <article><span>Most reported disease</span><strong>{leaders.map((item) => item.name).join(', ') || '—'}</strong>
      {leaders.length > 0 && <small>{count(leaders[0].count)} per listed disease</small>}</article>
    <article><span>Month-over-month change</span><strong>{change == null ? '—' : change > 0 ? '+' + count(change) : count(change)}</strong>
      {change != null && <small>Patient-disease counts</small>}</article>
  </div>;
}

function currentMonth() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
}

function recordPath(record) {
  return `/disease-map/report/${record.slotId}/${record.bookingId}`;
}

function DiseaseMap({ rows, cities, diseases, selectedCity, onSelectCity }) {
  const container = useRef(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    const map = L.map(container.current, {
      scrollWheelZoom: false,
      zoomControl: true,
    }).setView([30.4, 69.4], 5);

    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 18,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">'
          + 'OpenStreetMap</a> contributors',
      },
    ).addTo(map);

    tiles.on('tileerror', () => setTileError(true));
    tiles.on('load', () => setTileError(false));

    const points = [];

    for (const city of cities) {
      const cityRows = rows.filter((row) => row.city === city.code);
      if (!cityRows.length) continue;

      const total = cityRows.reduce((sum, row) => sum + row.count, 0);
      const size = Math.min(78, 34 + Math.sqrt(total) * 4);
      let position = 0;

      const segments = cityRows.map((row) => {
        const disease = diseases.find((item) => item.code === row.disease);
        const start = position;
        position += (row.count / total) * 100;
        return `${disease?.color ?? '#64748b'} ${start}% ${position}%`;
      });

      // Only catalogue colours and numeric aggregates enter marker HTML.
      const icon = L.divIcon({
        className: 'dm-marker-shell',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `
          <div class="dm-marker"
            style="width:${size}px;height:${size}px;
            background:conic-gradient(${segments.join(',')})">
            <span>${total}</span>
          </div>
        `,
      });

      const popup = document.createElement('div');
      popup.className = 'dm-popup';

      const title = document.createElement('strong');
      title.textContent = city.name;
      popup.append(title);

      for (const row of cityRows) {
        const disease = diseases.find((item) => item.code === row.disease);
        const line = document.createElement('p');
        line.textContent = `${disease?.name ?? row.disease}: ${row.count}`;
        popup.append(line);
      }

      const explanation = document.createElement('small');
      explanation.textContent = 'City-level reporting; no patient locations.';
      popup.append(explanation);

      L.marker([city.lat, city.lng], {
        icon,
        keyboard: true,
        title: `${city.name}: ${total} patient-disease counts`,
      })
        .bindPopup(popup)
        .on('click', () => onSelectCity(city.code))
        .addTo(map);

      points.push([city.lat, city.lng]);
    }

    const city = cities.find((item) => item.code === selectedCity);

    if (city) {
      map.setView([city.lat, city.lng], 10);
    } else if (points.length > 1) {
      map.fitBounds(points, { padding: [55, 55], maxZoom: 8 });
    } else if (points.length === 1) {
      map.setView(points[0], 8);
    }

    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [rows, cities, diseases, selectedCity, onSelectCity]);

  return (
    <div className="dm-map-wrap">
      <div
        ref={container}
        className="dm-map"
        role="region"
        aria-label="Disease reports map. The same counts are in the table below."
      />
      {tileError && (
        <p className="dm-tile-message" role="status">
          Some map tiles could not load. Check your internet connection.
          Report counts remain available below.
        </p>
      )}
    </div>
  );
}

function ReportEditor({ record, cities, diseases, onSaved }) {
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState({
    disease: '',
    city: '',
    status: 'active',
  });
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest(recordPath(record), { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;

        setDetails(data);
        setForm({
          disease: data.report?.disease ?? '',
          city: data.report?.city ?? '',
          status: data.report?.status ?? 'active',
        });
        setConfirmed(false);
        setMessage('');
      })
      .catch((error) => {
        if (!controller.signal.aborted) setMessage(error.message);
      });

    return () => controller.abort();
  }, [record, reload]);

  async function save(event) {
    event.preventDefault();
    if (busy || !details) return;

    setBusy(true);
    setMessage('');

    try {
      const data = await apiRequest(recordPath(record), {
        method: 'PUT',
        body: {
          ...form,
          version: details.report?.version ?? 0,
          confirmed,
        },
      });

      setDetails((previous) => ({
        ...previous,
        report: data.report,
        reportingMonth: data.report.reportingMonth,
      }));

      setConfirmed(false);
      setMessage(`Saved for ${data.report.reportingMonth}.`);
      onSaved();
    } catch (error) {
      setMessage(
        `${error.message} Reload the saved report if the result is uncertain.`,
      );
    } finally {
      setBusy(false);
    }
  }

  if (!details) {
    return (
      <div className="dm-editor">
        <p role="status">{message || 'Loading case report…'}</p>
        {message && (
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Retry
          </button>
        )}
      </div>
    );
  }

  const canEdit = !details.report || details.report.canEdit;

  return (
    <form className="dm-editor" onSubmit={save}>
      <h3>{details.caseTitle}</h3>
      <p className="dm-muted">
        Reporting month: <strong>{details.reportingMonth}</strong>.
        One primary disease per health case.
      </p>

      {!canEdit && (
        <p role="status">
          Another doctor recorded this case. Only that doctor can revise it.
        </p>
      )}

      <fieldset disabled={busy || !canEdit}>
        <div className="dm-filters">
          <label>
            Recorded disease
            <select
              required
              value={form.disease}
              onChange={(event) => setForm({
                ...form,
                disease: event.target.value,
              })}
            >
              <option value="">Choose disease</option>
              {diseases.map((disease) => (
                <option key={disease.code} value={disease.code}>
                  {disease.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Patient residence city
            <select
              required
              value={form.city}
              onChange={(event) => setForm({
                ...form,
                city: event.target.value,
              })}
            >
              <option value="">Choose verified city</option>
              {cities.map((city) => (
                <option key={city.code} value={city.code}>
                  {city.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Report status
            <select
              value={form.status}
              onChange={(event) => setForm({
                ...form,
                status: event.target.value,
              })}
            >
              <option value="active">Include in reporting</option>
              {details.report && (
                <option value="withdrawn">Withdraw incorrect report</option>
              )}
            </select>
          </label>
        </div>

        <label className="dm-check">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            I verified this primary disease against my clinical record and
            confirmed the patient’s residence city. This is not an AI suggestion.
          </span>
        </label>

        <button className="dm-primary" type="submit">
          {busy ? 'Saving…' : 'Save report'}
        </button>
      </fieldset>

      <button
        className="dm-secondary"
        type="button"
        disabled={busy}
        onClick={() => setReload((value) => value + 1)}
      >
        Reload saved report
      </button>

      {message && <p className="dm-feedback" role="status">{message}</p>}
    </form>
  );
}

function DoctorReporting({ cities, diseases, onSaved }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest(`/disease-map/eligible?page=${page}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData({ ...result, loadedPage: page });
        setError('');
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });

    return () => controller.abort();
  }, [page]);

  const ready = data?.loadedPage === page;

  return (
    <section className="dm-panel">
      <span className="dm-eyebrow">DOCTOR WORKSPACE</span>
      <h2>Report a diagnosed case</h2>
      <p className="dm-muted">
        Select your completed consultation. A shared patient health case is required.
        Corrections retain a revision history.
      </p>

      {error && <p role="alert">{error}</p>}
      {!ready && !error && <p role="status">Loading consultations…</p>}

      {ready && (
        <>
          {!data.records.length && <p>No completed consultations found.</p>}

          <div className="dm-consultations">
            {data.records.map((record) => (
              <button
                type="button"
                key={`${record.slotId}-${record.bookingId}`}
                disabled={!record.hasSharedCase}
                className={
                  selected?.bookingId === record.bookingId
                    ? 'dm-consultation is-selected'
                    : 'dm-consultation'
                }
                onClick={() => setSelected(record)}
              >
                <strong>
                  {new Date(record.startsAt).toLocaleString('en-PK', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Karachi',
                  })}
                </strong>
                <span>
                  {record.hasSharedCase ? 'Open case report' : 'No shared case'}
                </span>
              </button>
            ))}
          </div>

          <div className="dm-pagination">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>
            <span>Page {page} / {Math.max(1, data.pagination.totalPages)}</span>
            <button
              type="button"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}

      {selected && (
        <ReportEditor
          key={`${selected.slotId}-${selected.bookingId}`}
          record={selected}
          cities={cities}
          diseases={diseases}
          onSaved={onSaved}
        />
      )}
    </section>
  );
}

export default function DiseaseMapPage() {
  const { user } = useAuth();
  const isAdmin = user?.roles?.includes('admin');

  const [month, setMonth] = useState(currentMonth);
  const [city, setCity] = useState('all');
  const [disease, setDisease] = useState('all');
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const result = await apiRequest(`/disease-map?month=${encodeURIComponent(month)}&history=12`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setData({ ...result, refresh });
        setFailure(null);
      } catch (error) {
        if (!controller.signal.aborted) setFailure({ month, refresh, message: error.message });
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 60000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [month, refresh]);

  const rows = useMemo(() => (
    (data?.rows ?? []).filter((row) => (
      (city === 'all' || row.city === city)
      && (disease === 'all' || row.disease === disease)
    ))
  ), [data, city, disease]);

  const ready = data?.month === month && data?.refresh === refresh;
  const error = failure?.month === month && failure.refresh === refresh ? failure.message : '';
  const charts = useMemo(() => publishedChartData(data?.history ?? [], data?.diseases ?? [], city, disease), [data, city, disease]);
  const location = data?.cities.find((item) => item.code === city)?.name ?? 'All supported cities';
  const refreshMap = () => setRefresh((value) => value + 1);

  return (
    <main className="dm-page" id="main-content" tabIndex={-1}>
      {isAdmin ? <><AdminHeader id="admin-map-title" title="Aggregated Disease Heatmap" description="Inspect doctor-reported city and disease groups. Small groups stay hidden, including in the Administrator workspace." /></> : (
      <header className="dm-hero">
        <div>
          <span className="dm-eyebrow">COMMUNITY HEALTH · PAKISTAN</span>
          <h1>Disease Heatmap</h1>
          <p>
            Explore doctor-reported diseases across cities.
            Clear patterns, distinct colours, protected patient identities.
          </p>
        </div>
        <span className="dm-hero-badge">City-level reporting</span>
      </header>
      )}

      <section className="dm-panel">
        <div className="dm-section-heading">
          <div>
            <h2>Explore the map</h2>
            <p className="dm-muted">
              Choose a reporting month and compare disease distributions.
            </p>
          </div>
          <button
            type="button"
            className="dm-secondary"
            onClick={refreshMap}
          >
            Refresh map
          </button>
        </div>

        <div className="dm-filters">
          <label>
            Reporting month
            <input
              type="month"
              value={month}
              max={currentMonth()}
              onChange={(event) => {
                if (event.target.value) setMonth(event.target.value);
              }}
            />
          </label>

          <label>
            City
            <select value={city} onChange={(event) => setCity(event.target.value)}>
              <option value="all">All supported cities</option>
              {data?.cities.map((item) => (
                <option key={item.code} value={item.code}>{item.name}</option>
              ))}
            </select>
          </label>

          <label>
            Disease
            <select
              value={disease}
              onChange={(event) => setDisease(event.target.value)}
            >
              <option value="all">All diseases</option>
              {data?.diseases.map((item) => (
                <option key={item.code} value={item.code}>{item.name}</option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="dm-feedback" role="alert">{error}</p>}
        {!ready && !error && <p role="status">Loading disease reports…</p>}

        {ready && (
          <>
            <DiseaseChartSummary model={charts} />

            <div className="dm-legend" aria-label="Disease colour legend">
              {data.diseases.map((item) => (
                <button
                  type="button"
                  key={item.code}
                  aria-pressed={disease === item.code}
                  onClick={() => setDisease(
                    disease === item.code ? 'all' : item.code,
                  )}
                >
                  <span style={{ backgroundColor: item.color }} />
                  {item.name}
                </button>
              ))}
            </div>

            <DiseaseMap
              rows={rows}
              cities={data.cities}
              diseases={data.diseases}
              selectedCity={city}
              onSelectCity={setCity}
            />

            <p className="dm-map-caption">
              Colour = disease · Marker size = published count ·
              Pie segments = disease proportions · Click a marker for details.
            </p>
            {(rows.some((row) => row.synthetic) || data.history?.some((period) =>
              period.rows.some((row) => row.synthetic && (city === 'all' || row.city === city) &&
                (disease === 'all' || row.disease === disease)))) &&
              <p className="dm-map-caption">Includes training records.</p>}

            <Suspense fallback={<p role="status">Loading disease charts…</p>}>
              <DiseaseCharts model={charts} month={month} previousMonth={data.previousMonth}
                location={location} onDisease={(code) => setDisease((value) => value === code ? 'all' : code)} />
            </Suspense>
            <div className="dm-table-wrap">
              <table>
                <caption>
                  VHP-reported patients — {month}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">City</th>
                    <th scope="col">Disease</th>
                    <th scope="col">Reported patients</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const category = data.diseases.find(
                      (item) => item.code === row.disease,
                    );

                    return (
                      <tr key={`${row.city}-${row.disease}`}>
                        <td>
                          <button type="button" className="btn btn-link p-0" onClick={() => setCity(row.city)}>{data.cities.find(
                            (item) => item.code === row.city,
                          )?.name}</button>
                        </td>
                        <td>
                          <span
                            className="dm-dot"
                            style={{ backgroundColor: category?.color }}
                          />
                          {category?.name}
                        </td>
                        <td>{row.count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

          </>
        )}
      </section>

      {data && !isAdmin && user?.roles?.includes('doctor') && (
        <DoctorReporting cities={data.cities} diseases={data.diseases} onSaved={refreshMap} />
      )}
    </main>
  );
}
