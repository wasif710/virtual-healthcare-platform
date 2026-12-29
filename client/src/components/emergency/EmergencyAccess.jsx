import { PhoneCall } from 'lucide-react';
import NearbyHospitals from './NearbyHospitals.jsx';

export default function EmergencyAccess() {
  return <div className="emergency-access-grid emergency-access-grid--urgent-first">
    <aside className="emergency-help-card" aria-labelledby="emergency-call-title">
      <span className="emergency-icon emergency-icon--rose"><PhoneCall size={23} aria-hidden="true" /></span>
      <h2 id="emergency-call-title">Immediate help</h2>
      <p>If you need an ambulance now, call emergency services. Submitting a request here does not contact an ambulance.</p>
      <a className="emergency-call" href="tel:1122"><PhoneCall size={17} aria-hidden="true" />Call Rescue 1122</a>
      <p className="small mt-2">Listed for Punjab, Khyber Pakhtunkhwa and Sindh. Elsewhere, use your local emergency number.</p>
      <details>
        <summary>Other ambulance options in Karachi</summary>
        <ul className="mt-2 mb-1">
          <li><a href="tel:115">Edhi Ambulance 115</a></li>
          <li><a href="tel:1020">Chhipa Ambulance 1020</a></li>
        </ul>
        <a href="https://commissionerkarachi.gos.pk/emergency-services" target="_blank" rel="noreferrer">Karachi emergency directory</a>
      </details>
    </aside>
    <NearbyHospitals />
  </div>;
}
