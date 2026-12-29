import '../../styles/patient-workspace.css';
import { useEffect, useState } from 'react';

import { getSpecialties } from '../../api/doctorApi.js';
import { findDoctors } from '../../api/appointmentApi.js';
import { formatAppointmentTime, formatConsultationFee, formatSpecialty } from '../../utils/appointmentFormatters.js';
import { displayDoctorQualification } from '../../utils/doctorProfileDisplay.js';
import DoctorBookingPanel from '../../components/appointments/DoctorBookingPanel.jsx';

import '../../styles/consultations.css';

function DoctorResults({ query, onPage }) {
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [state, setState] = useState({
    loading: true,
    error: '',
    doctors: [],
    total: 0,
    totalPages: 1,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await findDoctors({
          ...query,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setState({
          loading: false,
          error: '',
          doctors: data.doctors,
          total: data.pagination.total,
          totalPages: Math.max(1, data.pagination.totalPages),
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setState({
          loading: false,
          error: error.message,
          doctors: [],
          total: 0,
          totalPages: 1,
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [query]);

  if (state.loading) return <p role="status">Finding doctors…</p>;

  if (state.error) {
    return (
      <div className="alert alert-danger" role="alert">
        {state.error} Use Search doctors to try again.
      </div>
    );
  }

  if (selectedDoctor) {
    return (
      <>
        <button
          type="button"
          className="btn btn-outline-secondary mb-3"
          onClick={() => {
            if (window.confirm(
              'Return to the results? Any unsaved booking form will be discarded.',
            )) {
              setSelectedDoctor(null);
            }
          }}
        >
          Back to doctor results
        </button>

        <DoctorBookingPanel
          key={selectedDoctor.id}
          doctor={selectedDoctor}
        />
      </>
    );
  }

  return (
    <>
      <p className="text-secondary" role="status">
        {state.total} {state.total === 1 ? 'doctor profile' : 'doctor profiles'} found
        {query.specialty && <> · {formatSpecialty(query.specialty)}</>}
      </p>

      {state.doctors.length === 0 && (
        <div className="consult-card">
          No doctors match these filters. Try another city or specialty.
        </div>
      )}

      <div className="consult-doctors">
        {state.doctors.map((doctor) => (
          <article key={doctor.id} className="consult-card">
            <p className="health-eyebrow">
              {formatSpecialty(doctor.specialty)}
            </p>
            <h2 className="h5">{doctor.professionalName}</h2>
            {doctor.qualification && <p>{displayDoctorQualification(doctor.qualification)}</p>}
            <p><strong>Next available:</strong> {doctor.nextSlot ? `${formatAppointmentTime(doctor.nextSlot.startsAt)} · ${formatConsultationFee(doctor.nextSlot.feePkr)}` : 'No slots available'}</p>
            <p className="text-secondary">
              {doctor.experienceYears} years of experience
            </p>
            <p>
              {doctor.city}
              {doctor.workplace ? ` · ${doctor.workplace}` : ''}
            </p>

            <button
              type="button"
              className="vh-button vh-button--outline"
              onClick={() => setSelectedDoctor(doctor)}
            >
              View available slots
            </button>
          </article>
        ))}
      </div>

      <nav className="consult-pagination" aria-label="Doctor result pages">
        <button
          type="button"
          className="btn btn-outline-secondary"
          disabled={query.page <= 1}
          onClick={() => onPage(query.page - 1)}
        >
          Previous
        </button>
        <span>Page {query.page} of {state.totalPages}</span>
        <button
          type="button"
          className="btn btn-outline-secondary"
          disabled={query.page >= state.totalPages}
          onClick={() => onPage(query.page + 1)}
        >
          Next
        </button>
      </nav>
    </>
  );
}

export default function FindDoctorPage() {
  const [city, setCity] = useState('');
  const [name, setName] = useState('');
  const [query, setQuery] = useState({
    specialty: '',
    city: '',
    page: 1,
  });
  const [revision, setRevision] = useState(0);
  const [specialties, setSpecialties] = useState([]);
  const [specialtyError, setSpecialtyError] = useState('');

  useEffect(() => {
    document.title = 'Find Doctor | Virtual Healthcare';
    const controller = new AbortController();

    async function load() {
      try {
        const data = await getSpecialties({ signal: controller.signal });
        if (!controller.signal.aborted) setSpecialties(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          setSpecialtyError(error.message);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  function search(event) {
    event.preventDefault();
    setQuery((previous) => ({ ...previous, city: city.trim(), name: name.trim(), page: 1 }));
    setRevision((value) => value + 1);
  }

  return (
    <main
      id="main-content"
      className="account-page patient-workspace patient-doctor-discovery"
      tabIndex={-1}
      aria-labelledby="find-doctor-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Choose your care</p>
            <h1 id="find-doctor-title">Find Doctor</h1>
            <p className="account-page__description">
              Find an approved doctor, choose a time and optionally share
              a relevant health case.
            </p>
          </div>
        </header>

        <form onSubmit={search} className="consult-card mb-4">
          <div className="row g-3 align-items-end">
            <div className="col-md-3">
              <label className="form-label w-100">Doctor name
                <input className="form-control mt-2" type="search" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
              </label>
            </div>
            <div className="col-md-3">
              <label htmlFor="doctor-specialty" className="form-label">
                Specialty
              </label>
              <select
                id="doctor-specialty"
                className="form-select"
                value={query.specialty}
                onChange={(event) => {
                  const specialty = event.target.value;
                  setQuery({ specialty, city: city.trim(), name: name.trim(), page: 1 });
                  setRevision((value) => value + 1);
                }}
              >
                <option value="">All specialties</option>
                {specialties.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-3">
              <label htmlFor="doctor-city" className="form-label">
                City
              </label>
              <input
                id="doctor-city"
                className="form-control"
                maxLength={100}
                placeholder="For example, Abbottabad"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>

            <div className="col-md-3">
              <button
                type="submit"
                className="vh-button vh-button--primary w-100"
              >
                Search doctors
              </button>
            </div>
          </div>

          {specialtyError && (
            <p role="alert" className="text-danger mt-3 mb-0">
              Specialty options could not load. City search is still
              available. Reload the page to retry specialty loading.
            </p>
          )}
        </form>

        <DoctorResults
          key={`${revision}-${query.page}`}
          query={query}
          onPage={(page) => setQuery((previous) => ({
            ...previous,
            page,
          }))}
        />
      </div>
    </main>
  );
}
