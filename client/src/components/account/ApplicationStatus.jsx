import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMyApplication } from '../../api/doctorApi.js';
export default function ApplicationStatus() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    getMyApplication({ signal: controller.signal }).then((application) => {
      if (!controller.signal.aborted) setState({ application });
    }).catch(() => { if (!controller.signal.aborted) setState({ error: true }); });
    return () => controller.abort();
  }, []);
  const status = state?.application?.status;
  return <section className="account-session"><div className="account-session__row"><div><h2>{status === 'pending' ? 'Doctor application under review' : status === 'rejected' ? 'Doctor application needs attention' : 'For healthcare professionals'}</h2><p>{status === 'pending' ? 'Your application is waiting for administrator approval. Professional access opens after approval.' : status === 'rejected' ? 'Review the administrator feedback before updating your application.' : 'Apply for professional access or review your existing application.'}</p>{state?.error && <p role="status">Application status could not be loaded. Open your application to check.</p>}</div><Link to="/doctor/application" className="vh-button vh-button--outline">{status ? 'View application status' : 'Doctor application'}</Link></div></section>;
}
