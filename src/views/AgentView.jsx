import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { addDays, chicagoToday, mediumDate, money, renewalLabel, statusLabel } from '../format.js';
import { GradeBadge, Modal } from '../ui.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'A', label: 'A' },
  { id: 'B', label: 'B' },
  { id: 'C', label: 'C' },
  { id: 'D', label: 'D' },
  { id: '60-90', label: '60–90 days' },
  { id: 'under-60', label: 'Inside 60' },
];

export default function AgentView({
  meta,
  homes,
  stats,
  gradeFilter,
  urgency,
  onFilter,
  bundle,
  onOpen,
  onBack,
  onCertificate,
  onRefresh,
  screen,
}) {
  const [inviteOpen, setInviteOpen] = useState(false);
  if (screen === 'detail' && bundle) {
    return (
      <AgentDetail
        meta={meta}
        bundle={bundle}
        onBack={onBack}
        onCertificate={onCertificate}
      />
    );
  }
  return (
    <div className="dashboard" data-testid="agent-dashboard">
      <section className="stat-grid" aria-label="Book summary">
        <article className="stat">
          <b>{stats.homes}</b>
          <span>Monitored homes</span>
        </article>
        <article className="stat">
          <b>{stats.renewals60to90}</b>
          <span>Renewals in 60–90 days</span>
        </article>
        <article className="stat">
          <b>{stats.renewalsUnder60}</b>
          <span>Inside 60 days</span>
        </article>
        <article className="stat">
          <b>{stats.openFlags}</b>
          <span>Open aerial flags</span>
        </article>
      </section>
      <div className="grade-bar" aria-hidden="true">
        {['A', 'B', 'C', 'D'].map((grade) => (
          stats.grades[grade] > 0 ? (
            <span key={grade} className={`gb gb-${grade}`} style={{ flex: stats.grades[grade] }}>{grade} {stats.grades[grade]}</span>
          ) : null
        ))}
        {stats.grades.pending > 0 && (
          <span className="gb gb-pending" style={{ flex: stats.grades.pending }}>Invite {stats.grades.pending}</span>
        )}
      </div>
      <button type="button" className="btn btn-primary btn-block" data-testid="invite-button" onClick={() => setInviteOpen(true)}>
        Send Roof Health Pass Invite
      </button>
      <details className="compliance">
        <summary>{meta.compliance.summary}</summary>
        <div className="compliance-body">
          <p className="eyebrow">What the record is for</p>
          <ul>{meta.compliance.value.map((item) => <li key={item}>{item}</li>)}</ul>
          <p className="eyebrow">What it never does</p>
          <ul>{meta.compliance.not.map((item) => <li key={item}>{item}</li>)}</ul>
          <p>
            Each inspection scores {meta.checklist.length} points. Good is {meta.ratingPoints.good}, fair is {meta.ratingPoints.fair}, poor is {meta.ratingPoints.poor}. Not applicable counts as good, so a house with no chimney is not punished. A starts at {meta.thresholds.A}, B at {meta.thresholds.B}, C at {meta.thresholds.C}. A 3-tab roof that is 18 years or older cannot come back as renewal-ready.
          </p>
        </div>
      </details>
      <div className="chips" role="toolbar" aria-label="Filter the book">
        {FILTERS.map((filter) => {
          const pressed = filter.id === 'all'
            ? !gradeFilter && !urgency
            : filter.id === gradeFilter || filter.id === urgency;
          return (
            <button
              key={filter.id}
              type="button"
              className="chip"
              aria-pressed={pressed}
              onClick={() => onFilter(filter.id)}
            >
              {filter.label}
            </button>
          );
        })}
      </div>
      <p className="result-count">{homes.length} of {stats.homes} homes</p>
      {homes.length === 0 && <p className="empty">No homes match this filter.</p>}
      <div className="home-grid">
        {homes.map((home) => (
          <button key={home.id} type="button" className="home-card" onClick={() => onOpen(home.id)} data-testid={`home-${home.id}`}>
            <GradeBadge grade={home.grade} words={meta.gradeWords} />
            <span>
              <strong>{home.homeownerName}</strong>
              <span className="muted">{home.address}</span>
              <span className="muted">{home.city}, {home.state} {home.zip}</span>
              <span className={`renewal renewal-${home.renewalBucket}`}>{renewalLabel(home)}</span>
              <span className="meta-line">
                {statusLabel(home.status)}
                {home.material ? ` · ${home.materialLabel}` : ''}
                {home.roofAgeYears != null ? ` · ${home.roofAgeYears} yrs` : ''}
              </span>
              {home.openFlagCount > 0 && (
                <span className="flag-line">{home.openFlags.slice(0, 2).map((flag) => flag.title).join(' · ')}</span>
              )}
            </span>
          </button>
        ))}
      </div>
      {inviteOpen && (
        <InviteModal
          meta={meta}
          onClose={() => setInviteOpen(false)}
          onCreated={onRefresh}
        />
      )}
    </div>
  );
}

function AgentDetail({ meta, bundle, onBack, onCertificate }) {
  const { home, flags, quotes, inspection, photos } = bundle;
  const openFlags = flags.filter((flag) => flag.status === 'open');
  const quote = quotes[0];
  return (
    <div className="column">
      <button type="button" className="btn btn-ghost" onClick={onBack}>Back to the book</button>
      <div className="detail-head">
        <GradeBadge grade={home.grade} words={meta.gradeWords} size="lg" />
        <div>
          <h1>{home.homeownerName}</h1>
          <p>{home.address}<br />{home.city}, {home.state} {home.zip} · {home.parish} Parish</p>
          <p className={`renewal renewal-${home.renewalBucket}`}>{renewalLabel(home)}</p>
        </div>
      </div>
      {home.story && <p className="story">{home.story}</p>}
      <div className="facts">
        <div className="fact"><small>Roof</small><b>{home.materialLabel}</b></div>
        <div className="fact"><small>Age</small><b>{home.roofAgeYears != null ? `${home.roofAgeYears} years` : 'Not on file'}</b></div>
        <div className="fact"><small>Last tune-up</small><b>{home.lastTuneupAt ? mediumDate(home.lastTuneupAt) : 'None yet'}</b></div>
        <div className="fact"><small>Renewal</small><b>{mediumDate(home.renewalDate)}</b></div>
      </div>
      <p className="contact">{home.phone || 'No phone'} · {home.email || 'No email'}</p>
      <h2 className="section">Aerial-risk flags</h2>
      {openFlags.length === 0 ? <p>No open aerial-risk flags.</p> : (
        <ul className="flag-list">
          {openFlags.map((flag) => (
            <li key={flag.id}><strong>{flag.title}</strong><span>{flag.detail}</span></li>
          ))}
        </ul>
      )}
      {quote && (
        <>
          <h2 className="section">Retail {quote.kind} price</h2>
          <QuoteBlock quote={quote} />
        </>
      )}
      {inspection?.tuneupTasks?.length > 0 && (
        <>
          <h2 className="section">Last tune-up</h2>
          <ul className="plain-list">{inspection.tuneupTasks.map((task) => <li key={task}>{task}</li>)}</ul>
        </>
      )}
      {photos.length > 0 && (
        <>
          <h2 className="section">Photos and diagrams</h2>
          <PhotoGrid photos={photos} />
        </>
      )}
      {bundle.certificates.length > 0 ? (
        <button type="button" className="btn btn-primary btn-block" onClick={onCertificate}>
          Underwriting proof · {bundle.certificates[0].number}
        </button>
      ) : (
        <p className="empty">No certificate yet. It is created when the roofing partner files the 20-point tune-up.</p>
      )}
    </div>
  );
}

export function QuoteBlock({ quote }) {
  return (
    <div className="quote-card">
      <ul className="quote-lines">
        {quote.items.map((item) => (
          <li key={`${item.description}-${item.unitCents}`}>
            <span>{item.description} · {item.quantity}</span>
            <b>{money(Math.round(item.quantity * item.unitCents))}</b>
          </li>
        ))}
      </ul>
      <p className="quote-total"><span>Retail total</span><b>{money(quote.totalCents)}</b></p>
      {quote.summary && <p>{quote.summary}</p>}
      <p className="disclaimer">{quote.disclaimer}</p>
    </div>
  );
}

export function PhotoGrid({ photos }) {
  return (
    <div className="photo-grid">
      {photos.map((photo) => (
        <figure key={photo.id}>
          <img src={photo.url} alt={photo.caption || 'Roof photo'} />
          <figcaption>
            <span className="kind-chip">{photo.source === 'diagram' ? 'Diagram' : photo.kind}</span>
            {photo.caption}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function InviteModal({ meta, onClose, onCreated }) {
  const [form, setForm] = useState({
    homeownerName: '',
    email: '',
    phone: '',
    address: '',
    city: 'Gonzales',
    zip: '70737',
    parish: 'Ascension',
    material: 'architectural',
    roofAgeYears: '',
    renewalDate: addDays(chicagoToday(), 75),
    notes: '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await api('/api/invites', {
        method: 'POST',
        body: {
          ...form,
          roofAgeYears: form.roofAgeYears === '' ? null : Number(form.roofAgeYears),
        },
      });
      setCreated(result);
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(created.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal title="Send Roof Health Pass Invite" onClose={onClose}>
      {created ? (
        <div className="invite-success">
          <p>
            {created.bundle.home.homeownerName} is on the book as a pending invite.
            Copy this co-branded link. Email delivery is not turned on in this demo.
          </p>
          <input readOnly value={created.inviteUrl} onFocus={(event) => event.target.select()} aria-label="Invite link" />
          <button type="button" className="btn btn-primary btn-block" onClick={copy}>
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <p className="fine">The link opens their Roof Health Pass. It does not start a claim.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="stack">
          <p className="fine">
            {meta.agency.name} invites {form.homeownerName || 'this homeowner'} to document the roof before renewal.
            The invite schedules maintenance. It does not start a claim.
          </p>
          <label className="field"><span>Homeowner name</span>
            <input required value={form.homeownerName} onChange={(event) => set('homeownerName', event.target.value)} />
          </label>
          <div className="form-grid">
            <label className="field"><span>Email</span>
              <input type="email" value={form.email} onChange={(event) => set('email', event.target.value)} />
            </label>
            <label className="field"><span>Mobile</span>
              <input value={form.phone} onChange={(event) => set('phone', event.target.value)} placeholder="(225) 555-0100" />
            </label>
          </div>
          <label className="field"><span>Street</span>
            <input required value={form.address} onChange={(event) => set('address', event.target.value)} />
          </label>
          <div className="form-grid">
            <label className="field"><span>City</span>
              <input required value={form.city} onChange={(event) => set('city', event.target.value)} />
            </label>
            <label className="field"><span>ZIP</span>
              <input required inputMode="numeric" value={form.zip} onChange={(event) => set('zip', event.target.value)} />
            </label>
            <label className="field"><span>Parish</span>
              <input value={form.parish} onChange={(event) => set('parish', event.target.value)} />
            </label>
            <label className="field"><span>State</span>
              <input value="LA" readOnly />
            </label>
          </div>
          <div className="form-grid">
            <label className="field"><span>Roof material</span>
              <select value={form.material} onChange={(event) => set('material', event.target.value)}>
                {meta.materials.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="field"><span>Approximate age</span>
              <input inputMode="numeric" value={form.roofAgeYears} onChange={(event) => set('roofAgeYears', event.target.value)} placeholder="Years" />
            </label>
          </div>
          <label className="field"><span>Renewal date</span>
            <input required type="date" value={form.renewalDate} onChange={(event) => set('renewalDate', event.target.value)} />
          </label>
          <label className="field"><span>Note</span>
            <textarea rows="3" value={form.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Optional note for the file" />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
            {saving ? 'Sending…' : 'Add to the book and create the link'}
          </button>
        </form>
      )}
    </Modal>
  );
}
