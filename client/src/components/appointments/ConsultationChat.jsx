import { useEffect, useRef, useState } from 'react';
import { getConsultationMessages, sendConsultationMessage } from '../../api/consultationApi';
import { formatAppointmentTime } from '../../utils/appointmentFormatters';

export default function ConsultationChat({ record }) {
  const { slotId, bookingId, patientId, status } = record;
  const [history, setHistory] = useState(null);
  const [before, setBefore] = useState(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const pendingMessageId = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const data = await getConsultationMessages(slotId, bookingId, { before, signal: controller.signal });
        if (controller.signal.aborted) return;
        setHistory(data);
        setLoadError('');
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error.message);
      }
      if (status === 'in-progress' && !before) timer = window.setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [slotId, bookingId, status, before, reload]);

  async function send(event) {
    event.preventDefault();
    if (sending || !draft.trim()) return;
    const clientMessageId = pendingMessageId.current ??= crypto.randomUUID();
    setSending(true);
    setSendError('');
    try {
      await sendConsultationMessage(slotId, bookingId, { body: draft, clientMessageId });
      pendingMessageId.current = null;
      setDraft('');
    } catch (error) {
      setSendError(error.message);
    } finally {
      setSending(false);
      setReload((value) => value + 1);
    }
  }

  function viewPage(cursor) {
    setHistory(null);
    setLoadError('');
    setBefore(cursor);
  }

  const canSend = status === 'in-progress' && history?.canSend && !before && !loadError;

  return (
    <section className="consult-subsection mt-4" aria-labelledby="consult-chat-title">
      <h3 id="consult-chat-title" className="h5">Consultation chat</h3>
      {loadError ? (
        <p role="alert" className="text-danger">{loadError}{' '}
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setReload((value) => value + 1)}>Retry</button>
        </p>
      ) : !history ? <p role="status">Loading messages…</p> : (
        <>
          {history.messages.length === 0 && <p className="text-secondary">No messages yet.</p>}
          <ul className="list-unstyled">
            {history.messages.map((message) => (
              <li key={message.id} className="border-top py-2">
                <div className="small text-secondary">
                  <strong>{message.senderId === patientId ? 'Patient' : 'Doctor'}</strong>{' · '}
                  <time dateTime={message.createdAt}>{formatAppointmentTime(message.createdAt)}</time>
                </div>
                <p className="consult-prose text-break mb-0">{message.body}</p>
              </li>
            ))}
          </ul>
          <div className="d-flex gap-2">
            {history.nextBefore && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => viewPage(history.nextBefore)}>Older messages</button>}
            {before && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => viewPage(null)}>Latest messages</button>}
          </div>
          {status !== 'in-progress' || !history.canSend ? <p className="small text-secondary mt-2 mb-0">Chat history is read-only.</p> : null}
        </>
      )}
      {canSend && (
        <form onSubmit={send} className="mt-3">
          <label htmlFor="consult-chat-message" className="form-label">Message</label>
          <textarea id="consult-chat-message" className="form-control mb-2" rows={3} maxLength={2000} required disabled={sending}
            value={draft} onChange={(event) => { pendingMessageId.current = null; setDraft(event.target.value); }} />
          {!draft && <button type="button" className="btn btn-link p-0 me-3" disabled={sending} onClick={() => setDraft('I am having trouble joining the Zoom meeting.')}>Use connection-help message</button>}
          {sendError && <p role="alert" className="text-danger">{sendError}</p>}
          <button type="submit" className="vh-button vh-button--outline" disabled={sending || !draft.trim()}>{sending ? 'Sending…' : 'Send message'}</button>
        </form>
      )}
    </section>
  );
}
