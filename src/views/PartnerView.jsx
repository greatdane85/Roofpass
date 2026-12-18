import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { money, renewalLabel } from '../format.js';
import { calculateGrade, groupChecklist, wearFound } from '../../server/grade.js';
import { GradeBadge } from '../ui.jsx';

export default function PartnerView({ meta, onInspect, onCertificate, tick }) {
  const [queue, setQueue] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancel = false;
    api('/api/dispatch').then((data) => {
      if (!cancel) setQueue(data.queue);
    }).catch((err) => {
      if (!cancel) setError(err.message);
    });
    return () => { cancel = true; };
  }, [tick]);

  return (
    <div className="dashboard" data-testid="partner-queue">
      <h1 className="page-title">Dispatch queue</h1>
      <p className="lede">{meta.partner.note}</p>
      {error && <p className="form-error">{error}</p>}
      {queue == null && <p className="loading">Loading referred homes…</p>}
      {queue && queue.length === 0 && <p className="empty">Dispatch is clear. No referred tune-ups or open aerial flags.</p>}
      <div className="home-grid">
        {(queue || []).map((home) => (
          <article key={home.id} className="queue-card">
            <div className="queue-top">
              <GradeBadge grade={home.grade} words={meta.gradeWords} />
              <div>
                <strong>{home.homeownerName}</strong>
                <span className="muted">{home.address}, {home.city}</span>
                <span className={`renewal renewal-${home.renewalBucket}`}>{renewalLabel(home)}</span>
              </div>
            </div>
            <ul className="reason-list">
              {home.reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
            <div className="queue-actions">
              <button type="button" className="btn btn-primary" onClick={() => onInspect(home.id)}>
                Open 20-point form
              </button>
              {home.certificateNumber && (
                <button type="button" className="btn btn-ghost" onClick={() => onCertificate(home.id)}>
                  Certificate
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function InspectionForm({ meta, bundle, onBack, onDone }) {
  const home = bundle.home;
  const groups = useMemo(() => groupChecklist(meta.checklist), [meta.checklist]);
  const [ratings, setRatings] = useState({});
  const [age, setAge] = useState(home.roofAgeYears ?? '');
  const [material, setMaterial] = useState(home.material || 'architectural');
  const [tasks, setTasks] = useState([]);
  const [customTask, setCustomTask] = useState('');
  const [notes, setNotes] = useState('');
  const [resolved, setResolved] = useState({});
  const [photoKind, setPhotoKind] = useState('before');
  const [photos, setPhotos] = useState([]);
  const [quoteOn, setQuoteOn] = useState(false);
  const [quoteKind, setQuoteKind] = useState('repair');
  const [quoteSummary, setQuoteSummary] = useState('');
  const [lines, setLines] = useState([{ description: '', quantity: '1', unitDollars: '' }]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const marked = meta.checklist.filter((item) => ratings[item.key]).length;
  const checklist = meta.checklist.map((item) => ({ key: item.key, rating: ratings[item.key] })).filter((item) => item.rating);
  const complete = marked === meta.checklist.length;
  const ageNumber = Number(age);
  const ageOk = age !== '' && Number.isInteger(ageNumber);
  let preview = null;
  let previewError = '';
  if (complete && ageOk) {
    try {
      preview = calculateGrade({ checklist, roofAgeYears: ageNumber, material });
    } catch (err) {
      previewError = err.message;
    }
  }
  const canQuote = Boolean(preview) && wearFound(checklist);
  const openFlags = bundle.flags.filter((flag) => flag.status === 'open');

  function toggleTask(task) {
    setTasks((current) => (current.includes(task) ? current.filter((item) => item !== task) : [...current, task]));
  }

  function addCustomTask() {
    const text = customTask.trim();
    if (!text) return;
    setTasks((current) => (current.includes(text) ? current : [...current, text]));
    setCustomTask('');
  }

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('photo', file);
      form.append('kind', photoKind);
      form.append('caption', file.name.replace(/\.[^.]+$/, ''));
      const data = await api(`/api/homes/${home.id}/photos`, { method: 'POST', body: form });
      setPhotos((current) => [...current, data.photo]);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  function addPreset(preset) {
    setLines((current) => [
      ...current,
      {
        description: preset.description,
        quantity: String(preset.quantity),
        unitDollars: (preset.unitCents / 100).toFixed(2),
      },
    ]);
    setQuoteOn(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (!complete || !ageOk || previewError) return;
    setSaving(true);
    setError('');
    try {
      let quote = null;
      if (quoteOn) {
        const items = lines
          .filter((line) => line.description.trim())
          .map((line) => ({
            description: line.description.trim(),
            quantity: Number(line.quantity),
            unitCents: Math.round(Number(line.unitDollars) * 100),
          }));
        if (!items.length) throw new Error('Add at least one price line, or turn the quote off.');
        quote = { kind: quoteKind, summary: quoteSummary.trim(), items };
      }
      const saved = await api('/api/inspections', {
        method: 'POST',
        body: {
          homeId: home.id,
          material,
          roofAgeYears: Number(age),
          checklist,
          tuneupTasks: tasks,
          notes,
          resolvedFlagIds: openFlags.filter((flag) => resolved[flag.id] && !flag.locked).map((flag) => flag.id),
          photoIds: photos.map((photo) => photo.id),
          quote,
        },
      });
      setResult(saved);
      onDone(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <div className="column">
        <article className="success-panel">
          <p className="eyebrow">Filed just now</p>
          <h1>Grade {result.home.grade} is on the file</h1>
          <p>
            {result.certificates[0].number} is visible to {home.homeownerName} and {meta.agency.name}.
            Adjusted score {result.inspection.adjustedScore}/100.
          </p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => onDone(result, { openCertificate: true })}>
            View Roof Health Certificate
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={onBack}>Back to dispatch</button>
        </article>
      </div>
    );
  }

  return (
    <form className="column inspection" data-testid="inspection-form" onSubmit={submit}>
      <button type="button" className="btn btn-ghost" onClick={onBack}>Back to dispatch</button>
      <p className="eyebrow">20-point roof health inspection</p>
      <h1 className="page-title">{home.homeownerName}</h1>
      <p className="lede">{home.address}, {home.city}, {home.state} {home.zip}</p>
      <div className="current-grade">
        <span>On file now</span>
        <GradeBadge grade={home.grade} words={meta.gradeWords} />
      </div>
      <div className="progress-block">
        <div className="progress" aria-hidden="true"><span style={{ width: `${(marked / meta.checklist.length) * 100}%` }} /></div>
        <p>{marked} of {meta.checklist.length} points marked</p>
      </div>
      <div className="form-grid">
        <label className="field"><span>Age, years</span>
          <input required inputMode="numeric" value={age} onChange={(event) => setAge(event.target.value)} />
        </label>
        <label className="field"><span>Material</span>
          <select value={material} onChange={(event) => setMaterial(event.target.value)}>
            {meta.materials.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Jump to a section</span>
        <select value="" onChange={(event) => document.getElementById(event.target.value)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          <option value="">Choose a group</option>
          {groups.map((group) => <option key={group.name} value={`group-${group.name}`}>{group.name}</option>)}
        </select>
      </label>
      {groups.map((group) => (
        <fieldset key={group.name} id={`group-${group.name}`} className="point-group">
          <legend>{group.name}</legend>
          {group.items.map((item) => (
            <div key={item.key} className="point">
              <p>{item.label}</p>
              <div className="ratings">
                {['good', 'fair', 'poor', 'na'].map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    data-rating={rating}
                    aria-pressed={ratings[item.key] === rating}
                    onClick={() => setRatings((current) => ({ ...current, [item.key]: rating }))}
                  >
                    {rating === 'na' ? 'N/A' : rating[0].toUpperCase() + rating.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
      ))}
      <fieldset className="point-group">
        <legend>Tune-up tasks included</legend>
        <div className="task-list">
          {meta.tuneupPresets.map((task) => (
            <button key={task} type="button" className="chip" aria-pressed={tasks.includes(task)} onClick={() => toggleTask(task)}>
              {task}
            </button>
          ))}
        </div>
        <div className="inline-add">
          <input value={customTask} onChange={(event) => setCustomTask(event.target.value)} placeholder="Add a task" aria-label="Custom tune-up task" />
          <button type="button" className="btn btn-dark" onClick={addCustomTask}>Add</button>
        </div>
      </fieldset>
      <fieldset className="point-group">
        <legend>Aerial flags</legend>
        {openFlags.length === 0 && <p>No open aerial flags on this home.</p>}
        {openFlags.map((flag) => (
          <label key={flag.id} className="flag-toggle">
            <input
              type="checkbox"
              disabled={flag.locked}
              checked={flag.locked ? false : Boolean(resolved[flag.id])}
              onChange={(event) => setResolved((current) => ({ ...current, [flag.id]: event.target.checked }))}
            />
            <span>
              <strong>{flag.title}</strong>
              <small>
                {flag.locked
                  ? 'Stays open until the roof is replaced. A tune-up does not clear age and wear risk.'
                  : `Resolved on this visit. ${flag.detail}`}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="point-group">
        <legend>Photos</legend>
        <div className="form-grid">
          <label className="field"><span>Kind</span>
            <select value={photoKind} onChange={(event) => setPhotoKind(event.target.value)}>
              <option value="before">Before</option>
              <option value="after">After</option>
              <option value="aerial">Aerial</option>
            </select>
          </label>
          <label className="btn btn-ghost file-btn">
            {uploading ? 'Uploading…' : 'Add photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={uploading} />
          </label>
        </div>
        {photos.length > 0 && (
          <ul className="plain-list">{photos.map((photo) => <li key={photo.id}>{photo.caption}</li>)}</ul>
        )}
      </fieldset>
      <fieldset className="point-group">
        <legend>Retail repair or replacement price</legend>
        {!canQuote && (
          <p>The price builder stays off until the inspection records real wear or damage. A clean roof does not get a quote.</p>
        )}
        {canQuote && !quoteOn && (
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => {
              const poor = checklist.filter((item) => item.rating === 'poor').length;
              setQuoteKind(Number(age) >= 18 || (material === '3-tab' && Number(age) >= 15 && poor >= 2) ? 'replacement' : 'repair');
              setQuoteOn(true);
            }}
          >
            Add a retail price
          </button>
        )}
        {quoteOn && (
          <div className="stack">
            <label className="field"><span>Kind</span>
              <select value={quoteKind} onChange={(event) => setQuoteKind(event.target.value)}>
                <option value="repair">Repair</option>
                <option value="replacement">Replacement</option>
              </select>
            </label>
            <div className="task-list">
              {meta.quotePresets.map((preset) => (
                <button key={preset.description} type="button" className="chip" onClick={() => addPreset(preset)}>
                  {preset.description}
                </button>
              ))}
            </div>
            {lines.map((line, index) => (
              <div key={index} className="quote-edit">
                <input
                  aria-label="Line description"
                  value={line.description}
                  placeholder="Description"
                  onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, description: event.target.value } : item))}
                />
                <input
                  aria-label="Quantity"
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, quantity: event.target.value } : item))}
                />
                <input
                  aria-label="Unit price in dollars"
                  inputMode="decimal"
                  value={line.unitDollars}
                  placeholder="0.00"
                  onChange={(event) => setLines((current) => current.map((item, i) => i === index ? { ...item, unitDollars: event.target.value } : item))}
                />
              </div>
            ))}
            <button type="button" className="btn btn-ghost" onClick={() => setLines((current) => [...current, { description: '', quantity: '1', unitDollars: '' }])}>
              Add a line
            </button>
            <label className="field"><span>Note to the homeowner</span>
              <textarea rows="3" value={quoteSummary} onChange={(event) => setQuoteSummary(event.target.value)} />
            </label>
            <p className="disclaimer">{meta.compliance.quote}</p>
            <p className="fine">
              Draft total {money(lines.reduce((sum, line) => sum + Math.round(Number(line.quantity || 0) * Number(line.unitDollars || 0) * 100), 0))}
            </p>
          </div>
        )}
      </fieldset>
      <label className="field"><span>Visit notes</span>
        <textarea rows="3" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </label>
      {previewError && <p className="form-error">{previewError}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="submit-bar">
        {preview && (
          <p className="preview-grade">
            Preview grade <strong>{preview.grade}</strong> · {preview.conditionScore} − {preview.agePenalty} age = {preview.adjustedScore}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={!complete || !ageOk || Boolean(previewError) || saving}>
          {saving ? 'Filing…' : complete ? 'File inspection and certificate' : `Mark the remaining ${meta.checklist.length - marked} points`}
        </button>
      </div>
    </form>
  );
}
