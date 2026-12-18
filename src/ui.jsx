export function GradeBadge({ grade, words, size = 'md' }) {
  if (!grade) {
    return (
      <span className={`badge badge-${size} grade-pending`}>
        <span className="badge-letter">–</span>
        <span className="badge-word">Invite</span>
      </span>
    );
  }
  return (
    <span className={`badge badge-${size} grade-${grade}`}>
      <span className="badge-letter">{grade}</span>
      <span className="badge-word">{words?.[grade] || grade}</span>
    </span>
  );
}

export function GradeMedallion({ grade, words }) {
  if (!grade) {
    return (
      <div className="medallion grade-pending">
        <div>
          <div className="letter">–</div>
          <div className="word">Grade pending</div>
        </div>
      </div>
    );
  }
  return (
    <div className={`medallion grade-${grade}`}>
      <div>
        <div className="letter">{grade}</div>
        <div className="word">{words?.[grade] || grade}</div>
      </div>
    </div>
  );
}

export function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
