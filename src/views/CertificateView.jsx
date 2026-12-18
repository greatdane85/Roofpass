import { mediumDate, mediumDateTime, RATING_LABEL } from '../format.js';
import { groupChecklist } from '../../server/grade.js';
import { GradeMedallion } from '../ui.jsx';

export default function CertificateView({ bundle, meta, role, onBack }) {
  const certificate = bundle.certificates[0];
  const inspection = bundle.inspection;
  const home = bundle.home;
  const openFlags = bundle.flags.filter((flag) => flag.status === 'open');
  const groups = groupChecklist();
  const ratings = Object.fromEntries((inspection?.checklist || []).map((item) => [item.key, item.rating]));

  return (
    <div className="column">
      <div className="toolbar no-print">
        <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>
        <div className="toolbar-actions">
          <button type="button" className="btn btn-dark" onClick={() => window.print()}>Print / Save PDF</button>
          <a className="btn btn-primary" href={`/api/homes/${home.id}/certificate.pdf`}>Download PDF</a>
        </div>
      </div>
      <article className="certificate-sheet" data-testid="certificate">
        <p className="certificate-kicker">RoofPass · working title</p>
        <h1 className="certificate-title">Roof Health Certificate</h1>
        <p className="certificate-sub">
          {role === 'agent' ? 'Underwriting proof of roof age and condition' : 'Your roof’s maintenance record'}
        </p>
        <div className="certificate-grade">
          <GradeMedallion grade={certificate.grade} words={meta.gradeWords} />
          <div>
            <p className="certificate-meta">
              <strong>{certificate.number}</strong>
              <span>Issued {mediumDateTime(certificate.issuedAt)}</span>
            </p>
            <p className="grade-label">{meta.gradeLabels[certificate.grade]}</p>
            {inspection && (
              <p className="score-line">
                Condition {inspection.conditionScore}/100, age adjustment −{inspection.agePenalty}, adjusted {inspection.adjustedScore}.
              </p>
            )}
          </div>
        </div>
        <div className="certificate-parties">
          <p>
            <span>Prepared for</span>
            <strong>{meta.agency.name}</strong>
            {meta.agency.area}
          </p>
          <p>
            <span>Inspected by</span>
            <strong>{meta.partner.name}</strong>
            {meta.partner.area}
          </p>
        </div>
        <h2>Property</h2>
        <p className="certificate-address">
          <strong>{home.homeownerName}</strong><br />
          {home.address}<br />
          {home.city}, {home.state} {home.zip}<br />
          {home.parish} Parish
        </p>
        <h2>Roof system</h2>
        <p>
          {home.materialLabel}
          {inspection ? ` · ${inspection.roofAgeYears} years` : ''}
          {home.yearInstalled ? ` · installed ${home.yearInstalled}` : ''}
          {home.lastTuneupAt ? ` · tune-up ${mediumDate(home.lastTuneupAt)}` : ''}
        </p>
        <h2>Tune-up on this visit</h2>
        {inspection?.tuneupTasks?.length ? (
          <ul className="plain-list">
            {inspection.tuneupTasks.map((task) => <li key={task}>{task}</li>)}
          </ul>
        ) : <p>No repair tasks were required.</p>}
        <h2>Open aerial-risk items</h2>
        {openFlags.length ? (
          <ul className="plain-list">
            {openFlags.map((flag) => (
              <li key={flag.id}><strong>{flag.title}.</strong> {flag.detail}</li>
            ))}
          </ul>
        ) : <p>None open.</p>}
        {inspection && (
          <>
            <h2>20-point record</h2>
            {groups.map((group) => (
              <div key={group.name} className="cert-group">
                <h3>{group.name}</h3>
                <ul className="rating-lines">
                  {group.items.map((item) => (
                    <li key={item.key}>
                      <span>{item.label}</span>
                      <b className={`rating-pill rating-${ratings[item.key] || 'na'}`}>{RATING_LABEL[ratings[item.key]] || '—'}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
        <h2>What this certificate is</h2>
        <p className="disclaimer">{meta.compliance.certificate}</p>
        <p className="service-line">{meta.compliance.service}</p>
        {bundle.certificates.length > 1 && (
          <p className="earlier no-print">
            Earlier certificates: {bundle.certificates.slice(1).map((item) => item.number).join(', ')}
          </p>
        )}
      </article>
    </div>
  );
}
