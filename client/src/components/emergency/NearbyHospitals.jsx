import { useState } from 'react';
import { ArrowUpRight, Hospital, LocateFixed, MapPin } from 'lucide-react';
export default function NearbyHospitals() {
  const [city, setCity] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function locate() {
    if (busy) return;
    if (!navigator.geolocation) { setError('Location is unavailable. Enter your city instead.'); return; }
    setBusy(true); setError('');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setCoordinates(`${coords.latitude.toFixed(3)},${coords.longitude.toFixed(3)}`); setBusy(false);
    }, () => { setError('Could not access your location. Enter your city instead.'); setBusy(false); }, { timeout: 10000, maximumAge: 60000 });
  }
  const query = coordinates ? `hospital emergency departments near ${coordinates}` : `hospital emergency departments in ${city.trim()}`;
  return <section className="consult-card emergency-hospitals" aria-labelledby="nearby-title">
    <div className="emergency-section-heading"><span className="emergency-icon"><Hospital size={25} aria-hidden="true" /></span><div><span className="emergency-kicker">HOSPITAL ACCESS</span><h2 id="nearby-title" tabIndex={-1}>Find nearby hospitals</h2></div></div>
    <p>Use your location or enter a city to view hospitals and directions in Google Maps.</p>
    <div className="emergency-map-controls">
      <label className="emergency-city-label"><span><MapPin size={16} aria-hidden="true" />City or area</span><input className="form-control mt-2" maxLength={100} value={city} placeholder="e.g. Lahore" disabled={busy} onChange={(event) => { setCity(event.target.value); setCoordinates(null); setError(''); }} /></label>
      <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={locate}><LocateFixed size={17} aria-hidden="true" />{busy ? 'Locating…' : 'Use my location'}</button>
      <a className={`btn btn-primary${!coordinates && !city.trim() ? ' disabled' : ''}`} aria-disabled={!coordinates && !city.trim()} href={coordinates || city.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : undefined} target="_blank" rel="noreferrer">View hospitals & directions<ArrowUpRight size={17} aria-hidden="true" /></a>
    </div>
    {coordinates && <p className="mt-3 mb-0" role="status">Current location selected. Open Maps to see nearby hospitals.</p>}
    {error && <p className="mt-3 text-danger" role="alert">{error}</p>}
    <p className="small text-secondary mt-3 mb-0">Opening Google Maps shares your search city or approximate location. VHP does not save it.</p>
  </section>;
}
