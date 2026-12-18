import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { mediumDate, renewalLabel, RATING_LABEL } from '../format.js';
import { groupChecklist } from '../../server/grade.js';
import { GradeMedallion } from '../ui.jsx';
import { PhotoGrid, QuoteBlock } from './AgentView.jsx';

export default function HomeownerView({ meta, catalog, selectedId, bundle, onSelect, onCertificate, onRefresh }) {
  const home = catalog.find((item) => item.id === selectedId);
  return (
    <div className="column" data-testid="homeowner-pass">
      <label className="field picker">
        <span>Demo home</span>
        <select value={selectedId || ''} onChange={(event) => onSelect(Number(event.target.value))}>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.homeownerName} · {item.city} · {item.grade || 'Invite'}
            </option>
          ))}
        </select>
      </label>
      {!bundle || bundle.home.id !== selectedId || !home ? (
        <p className="loading">Opening this Roof Health Pass…</p>
      ) : (
        <Pass
          meta={meta}
          bundle={bundle}
          onCertificate={onCertificate}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
}

function Pass({ meta, bundle, onCertificate, onRefresh }) {
  const { home, inspection, flags, quotes, photos, appointments } = bundle;
  const openFlags = flags.filter((flag) => flag.status === 'open');
  const quote = quotes[0];
  const booked = appointments.find((item) => item.status === 'booked');
  const ratings = Object.fromEntries((inspection?.checklist || []).map((item) => [item.key, item.rating]));
  const checkText = home.daysUntilCheck > 0
    ? `Next renewal check ${mediumDate(home.renewalCheckDate)}, 60 days before renewal.`
    : `Renewal check is due. The policy renews ${mediumDate(home.renewalDate)}.`;

  return (
    <>
      <p className="eyebrow center">Roof Health Pass</p>
      <GradeMedallion grade={home.grade} words={meta.gradeWords} />
      <h1 className="center-title">{home.homeownerName}</h1>
      <p className="center muted">
        {home.address}<br />
        {home.city}, {home.state} {home.zip}
      </p>
      <p className={`renewal center renewal-${home.renewalBucket}`}>{renewalLabel(home)}</p>
      <div className="facts">
        <div className="fact"><small>Material</small><b>{home.materialLabel}</b></div>
        <div className="fact"><small>Roof age</small><b>{home.roofAgeYears != null ? `${home.roofAgeYears} years` : 'Not confirmed'}</b></div>
        <div className="fact"><small>Last tune-up</small><b>{home.lastTuneupAt ? mediumDate(home.lastTuneupAt) : 'None yet'}</b></div>
        <div className="fact"><small>Renewal</small><b>{mediumDate(home.renewalDate)}</b></div>
      </div>
      {!home.lastTuneupAt && (
        <p className="fine center">Roof age stays unverified until the tune-up confirms it.</p>
      )}
      <div className="callout">
        <strong>{checkText}</strong>
        <p>Bayou Heritage uses this date to put roof age and condition in the file before renewal.</p>
      </div>
      {(home.status === 'invited' || !home.lastTuneupAt) && (
        <p className="invite-banner">
          {meta.agency.name} invited you to document this roof before renewal. Pick a tune-up window with {meta.partner.name}.
        </p>
      )}
      <Scheduler
        home={home}
        booked={booked}
        onRefresh={onRefresh}
      />
      <h2 className="section">Aerial-risk action items</h2>
      {openFlags.length === 0 ? <p>No open aerial-risk flags.</p> : (
        <ul className="flag-list">
          {openFlags.map((flag) => (
            <li key={flag.id}><strong>{flag.title}</strong><span>{flag.detail}</span></li>
          ))}
        </ul>
      )}
      <h2 className="section">20-point inspection</h2>
      {inspection ? (
        <>
          <p className="fine">Filed {mediumDate(inspection.inspectedAt)} · score {inspection.adjustedScore}/100</p>
          {groupChecklist().map((group) => (
            <div key={group.name} className="check-group">
              <h3>{group.name}</h3>
              <ul className="rating-lines">
                {group.items.map((item) => (
                  <li key={item.key}>
                    <span>{item.label}</span>
                    <b className={`rating-pill rating-${ratings[item.key]}`}>{RATING_LABEL[ratings[item.key]]}</b>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {inspection.tuneupTasks.length > 0 && (
            <>
              <h3>Tune-up tasks included</h3>
              <ul className="plain-list">{inspection.tuneupTasks.map((task) => <li key={task}>{task}</li>)}</ul>
            </>
          )}
        </>
      ) : (
        <p>The checklist appears after Cypress Roofing finishes the tune-up.</p>
      )}
      <h2 className="section">Photos and diagrams</h2>
      <p className="fine">Seeded pictures are field diagrams so this demo works without a camera. Photos you add are stored with the home.</p>
      {photos.length > 0 && <PhotoGrid photos={photos} />}
      <Uploader homeId={home.id} onRefresh={onRefresh} />
      {quote && (
        <>
          <h2 className="section">Retail {quote.kind} price</h2>
          <p>
            Cypress Roofing left a retail {quote.kind} price because of the roof’s age and wear.
            Read it before renewal. Nothing has been filed with your insurer.
          </p>
          <QuoteBlock quote={quote} />
        </>
      )}
      {bundle.certificates.length > 0 ? (
        <button type="button" className="btn btn-primary btn-block" onClick={onCertificate}>
          Roof Health Certificate
        </button>
      ) : (
        <p className="empty">The printable certificate is created when the tune-up is filed.</p>
      )}
    </>
  );
}

function Scheduler({ home, booked, onRefresh }) {
  const [windows, setWindows] = useState([]);
  const [more, setMore] = useState(false);
  const [choice, setChoice] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    let cancel = false;
    api('/api/booking-windows').then((data) => {
      if (!cancel) setWindows(data.windows);
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [home.id]);

  const shown = more ? windows : windows.slice(0, 8);

  async function book() {
    if (!choice) return;
    setSaving(true);
    setError('');
    try {
      await api(`/api/homes/${home.id}/appointments`, {
        method: 'POST',
        body: { date: choice.date, slot: choice.slot },
      });
      setSaved(choice.label);
      setChoice(null);
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="scheduler">
      <h2 className="section">{booked ? 'Reschedule annual tune-up' : 'Book annual tune-up'}</h2>
      {booked && <p className="booked-now">Current window: {booked.label}</p>}
      {saved && <p className="form-ok" role="status">Saved {saved}. Cypress Roofing’s dispatch queue shows this window.</p>}
      <div className="window-grid">
        {shown.map((slot) => (
          <button
            key={`${slot.date}-${slot.slot}`}
            type="button"
            className="window-option"
            aria-pressed={choice?.date === slot.date && choice?.slot === slot.slot}
            onClick={() => setChoice(slot)}
          >
            {slot.label}
          </button>
        ))}
      </div>
      {windows.length > 8 && (
        <button type="button" className="btn btn-ghost btn-block" onClick={() => setMore((value) => !value)}>
          {more ? 'Fewer dates' : 'More dates'}
        </button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="btn btn-dark btn-block" disabled={!choice || saving} onClick={book}>
        {saving ? 'Saving…' : booked ? 'Save new window' : 'Book this window'}
      </button>
    </section>
  );
}

function Uploader({ homeId, onRefresh }) {
  const [kind, setKind] = useState('after');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('photo', file);
      form.append('kind', kind);
      form.append('caption', file.name.replace(/\.[^.]+$/, ''));
      await api(`/api/homes/${homeId}/photos`, { method: 'POST', body: form });
      onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="uploader">
      <label className="field">
        <span>Photo type</span>
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="before">Before</option>
          <option value="after">After</option>
          <option value="aerial">Aerial</option>
          <option value="upload">Other</option>
        </select>
      </label>
      <label className="btn btn-ghost btn-block file-btn">
        {busy ? 'Uploading…' : 'Add a photo'}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={onFile} disabled={busy} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
