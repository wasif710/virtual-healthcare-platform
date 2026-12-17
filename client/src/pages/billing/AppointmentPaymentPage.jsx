import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiRequest } from '../../api/apiClient.js';
import { ReportFeedback } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime, formatConsultationFee } from '../../utils/appointmentFormatters.js';
import { PatientPaidActions } from '../../components/appointments/PaidAppointmentActions.jsx';
import { paymentStatus } from '../../utils/paymentStatus.js';
import '../../styles/reports.css';
import '../../styles/clinical-documents.css';

function PaymentDetails({ serviceId, homeVisit, returned, cancelled }) {
  const path = homeVisit ? '/payments/home-visits/' + serviceId : '/payments/' + serviceId;
  const { data, error, loading, refresh } = useReport(path);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(null);
  const [now, setNow] = useState(Date.now);
  const current = verified ?? data;
  const holdExpiresAt = current?.bookingStatus === 'held' ? current.holdExpiresAt : null;
  useEffect(() => {
    if (!holdExpiresAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt]);
  const remaining = holdExpiresAt ? Math.max(0, Math.ceil((Date.parse(holdExpiresAt) - now) / 1000)) : null;
  const cancellationUnconfirmed = cancelled && current?.payment?.status === 'pending';

  useEffect(() => {
    if (!returned) return;
    const request = new AbortController();
    apiRequest(path + '/reconcile', { method: 'POST', signal: request.signal })
      .then((result) => { if (!request.signal.aborted) setVerified(result); })
      .catch((failure) => { if (!request.signal.aborted) setFeedback(failure.message); });
    return () => request.abort();
  }, [path, returned]);

  async function submit(operation) {
    setBusy(true);
    setFeedback('');
    try {
      const result = await apiRequest(path + '/' + operation, { method: 'POST' });
      if (result.checkoutUrl) {
        const url = new URL(result.checkoutUrl);
        if (url.origin !== 'https://sandbox.api.getsafepay.com') throw Error('Unexpected checkout address.');
        window.location.assign(url.href);
      } else {
        setVerified(result);
        refresh();
      }
    } catch (failure) { setFeedback(failure.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="report-panel clinical-card">
      <ReportFeedback loading={loading && !current} error={error} />
      {feedback && <p role="alert" className="alert alert-danger">{feedback}</p>}
      {current && (
        <>
          <div className="report-toolbar">
            <div><h2>{current.doctorName}</h2><p>{formatAppointmentTime(current.startsAt)} · Pakistan time</p></div>
            <span className="clinical-status">{paymentStatus[current.payment?.status] || (current.amountMinor ? 'Unpaid' : 'No charge')}</span>
          </div>
          <p className="small text-break">Booking reference <strong>{serviceId}</strong></p>
          {returned && !verified && !feedback && <p role="status">Checking payment with Safepay…</p>}
          {remaining !== null && <p>Payment hold remaining <strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong></p>}
          <p><strong>{homeVisit ? 'Home visit fee' : 'Appointment fee'}</strong> · {formatConsultationFee(current.amountMinor / 100)}</p>
          {homeVisit && current.bookingStatus !== 'completed' && current.amountMinor > 0 && <p>Payment opens after the doctor completes the visit.</p>}
          {!homeVisit && current.bookingStatus === 'held' && <p role="status">Slot held until {formatAppointmentTime(current.holdExpiresAt)}. Payment verification confirms the appointment.</p>}
          {!homeVisit && current.bookingStatus === 'expired' && <p role="status">{current.payment?.status === 'paid' ?
            'Payment was verified and the booking could not be confirmed. VHP opened a payment review.' : 'The payment hold has ended.'}</p>}
          {!homeVisit && current.bookingStatus === 'confirmed' && <p>Appointment confirmed.</p>}
          {cancellationUnconfirmed && <p role="status">Checkout was cancelled. Safepay has yet to confirm the payment status.</p>}
          {!current.configured && <p>Safepay Sandbox is awaiting local configuration.</p>}
          <div className="clinical-actions mt-3">
            {current.canPay && current.configured && (
              <button type="button" className="vh-button vh-button--primary" disabled={busy || remaining === 0}
                onClick={() => submit('checkout')}>{cancellationUnconfirmed ? 'Retry sandbox checkout' :
                  current.payment ? 'Resume sandbox checkout' : 'Open sandbox checkout'}</button>
            )}
            {current.payment && current.configured && (
              <button type="button" className="vh-button vh-button--outline" disabled={busy}
                onClick={() => submit('reconcile')}>Check payment status</button>
            )}
            {!homeVisit && current.bookingStatus === 'confirmed' && <Link to={'/insurance?bookingId=' + serviceId} className="vh-button vh-button--outline">Request VHP insurance review</Link>}
          </div>
          {!homeVisit && ['paid', 'reversed'].includes(current.payment?.status) && <PatientPaidActions path={path} />}
        </>
      )}
    </section>
  );
}

export default function AppointmentPaymentPage() {
  const [params] = useSearchParams();
  const homeVisit = params.has('visitId');
  const serviceId = params.get(homeVisit ? 'visitId' : 'bookingId');
  const valid = /^[a-f0-9]{24}$/i.test(serviceId ?? '') && !(homeVisit && params.has('bookingId'));
  const title = homeVisit ? 'Home Visit Payment' : 'Appointment Payment';
  useEffect(() => { document.title = `${title} | Virtual Healthcare`; }, [title]);

  return (
    <main id="main-content" className="account-page" tabIndex={-1} aria-labelledby="payment-title">
      <div className="vh-container">
        <header className="account-page__header">
          <div><h1 id="payment-title">{title}</h1><p className="account-page__description">Safepay Sandbox · PKR test payments only</p></div>
          <div className="d-flex flex-wrap gap-2">
            <Link to="/payment-history" className="vh-button vh-button--outline">Payment history</Link>
            <Link to={homeVisit ? '/home-visits' : '/appointments'} className="vh-button vh-button--outline">{homeVisit ? 'Home Visits' : 'My Appointments'}</Link>
          </div>
        </header>
        {valid ? <PaymentDetails key={`${homeVisit}:${serviceId}`} serviceId={serviceId} homeVisit={homeVisit}
          returned={params.has('tracker') || ['returned', 'cancelled'].includes(params.get('checkout'))}
          cancelled={params.get('checkout') === 'cancelled'} />
          : <p className="report-panel">Choose an appointment or home visit to see its payment details.</p>}
      </div>
    </main>
  );
}
