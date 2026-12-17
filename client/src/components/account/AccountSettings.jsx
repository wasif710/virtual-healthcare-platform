import { useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useReport } from '../../hooks/useReport.js';

function Feedback({ error, notice }) {
  return <>{error && <p role="alert" className="alert alert-danger">{error}</p>}
    {notice && <p role="status" className="small">{notice}</p>}</>;
}

export function PersonalProfileForm({ user }) {
  const { updateProfile } = useAuth();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    const fullName = new FormData(event.currentTarget).get('fullName');
    setBusy(true);
    setError('');
    setNotice('');
    try { await updateProfile(fullName); setNotice('Profile saved.'); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <form className="mt-3 d-grid gap-2" onSubmit={save}>
    <label>Update full name<input name="fullName" className="form-control" defaultValue={user.fullName}
      required minLength={2} maxLength={100} autoComplete="name" /></label>
    <Feedback error={error} notice={notice} />
    <div><button className="vh-button vh-button--outline" disabled={busy}>Save name</button></div>
  </form>;
}

export function ProfessionalProfileForm() {
  const report = useReport('/doctors/application');
  const profile = report.data?.application;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { visitLatitude, visitLongitude, ...details } = fields;
    if (Boolean(visitLatitude) !== Boolean(visitLongitude)) {
      setError('Enter both practice coordinates or leave both blank.');
      return;
    }
    const visitPracticeLocation = visitLatitude ? { latitude: Number(visitLatitude), longitude: Number(visitLongitude) } : null;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/doctors/profile', { method: 'PATCH', body: { ...details, visitPracticeLocation, version: profile.profileEditVersion } });
      setNotice('Professional profile saved.');
      report.refresh();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="account-profile mt-3" aria-labelledby="professional-settings">
    <h2 id="professional-settings" className="h5">Professional profile</h2>
    <Feedback error={error || report.error} notice={notice} />
    {report.loading && <p role="status">Loading professional profile…</p>}
    {profile?.status === 'approved' && <form className="d-grid gap-2" key={profile.profileEditVersion} onSubmit={save}>
      <p className="small">Update your public practice details. Reviewed credentials require an administrator review.</p>
      <label>Practice phone<input type="tel" name="phone" className="form-control" defaultValue={profile.phone} required maxLength={16} /></label>
      <label>City<input name="city" className="form-control" defaultValue={profile.city} minLength={2} maxLength={100} required /></label>
      <label>Workplace<input name="workplace" className="form-control" defaultValue={profile.workplace} maxLength={200} /></label>
      <label>Biography<textarea name="biography" className="form-control" defaultValue={profile.biography} minLength={30} maxLength={1500} required /></label>
      <fieldset className="border rounded p-3">
        <legend className="h6">Home-visit practice location</legend>
        <p className="small text-secondary">Enter the map coordinates of your clinic or another place you work from. Leave both blank to skip distance matching.</p>
        <div className="d-flex flex-wrap gap-2">
          <label>Practice latitude<input type="number" name="visitLatitude" className="form-control" min={-90} max={90} step="any" defaultValue={profile.visitPracticeLocation?.latitude ?? ''} /></label>
          <label>Practice longitude<input type="number" name="visitLongitude" className="form-control" min={-180} max={180} step="any" defaultValue={profile.visitPracticeLocation?.longitude ?? ''} /></label>
        </div>
      </fieldset>
      <div><button className="vh-button vh-button--outline" disabled={busy}>Save professional profile</button></div>
    </form>}
  </section>;
}

export function AccountSecurity() {
  const report = useReport('/auth/mfa');
  const [setupKey, setSetupKey] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event, action) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest('/auth/mfa/' + action, { method: 'POST', body });
      form.reset();
      if (action === 'setup') setSetupKey(result.setupKey);
      else {
        setSetupKey('');
        setRecoveryCodes(result.recoveryCodes ?? []);
        setNotice(action === 'confirm' ? 'Two-step verification enabled.' : 'Two-step verification disabled.');
        report.refresh();
      }
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="account-profile mt-3" aria-labelledby="account-security">
    <h2 id="account-security" className="h5">Two-step verification</h2>
    <Feedback error={error || report.error} notice={notice} />
    {report.loading && <p role="status">Loading security settings…</p>}
    {recoveryCodes.length > 0 && <div className="alert alert-info">
      <p>Save these single-use recovery codes privately. They are shown once.</p>
      <ul>{recoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <button type="button" className="vh-button vh-button--outline" onClick={() => setRecoveryCodes([])}>Hide recovery codes</button>
    </div>}
    {report.data?.enabled && <>
      <p>Enabled · {report.data.recoveryCodesRemaining} recovery codes remaining</p>
      <details>
        <summary>Disable two-step verification</summary>
        <form className="d-grid gap-2 mt-2" onSubmit={(event) => submit(event, 'disable')}>
          <label>Current password<input type="password" name="password" className="form-control" autoComplete="current-password" maxLength={128} required /></label>
          <label>Authenticator or recovery code<input name="code" className="form-control" autoComplete="one-time-code" maxLength={20} required /></label>
          <div><button className="vh-button vh-button--outline" disabled={busy}>Disable verification</button></div>
        </form>
      </details>
    </>}
    {report.data && !report.data.enabled && (setupKey ? <>
      <p>Add a time-based account in your authenticator app and enter this setup key. Setup expires in five minutes.</p>
      <p className="text-break"><code>{setupKey}</code></p>
      <form className="d-grid gap-2" onSubmit={(event) => submit(event, 'confirm')}>
        <label>Six-digit authenticator code<input name="code" className="form-control" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" maxLength={6} required /></label>
        <div className="d-flex gap-2"><button className="vh-button vh-button--primary" disabled={busy}>Enable verification</button>
          <button type="button" className="vh-button vh-button--outline" disabled={busy} onClick={() => setSetupKey('')}>Start over</button></div>
      </form>
    </> : <form className="d-grid gap-2" onSubmit={(event) => submit(event, 'setup')}>
      <p>Use an authenticator app to protect your account.</p>
      <label>Current password<input type="password" name="password" className="form-control" autoComplete="current-password" maxLength={128} required /></label>
      <div><button className="vh-button vh-button--outline" disabled={busy}>Set up authenticator</button></div>
    </form>)}
  </section>;
}
