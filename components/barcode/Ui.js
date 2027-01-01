import { createContext, useContext } from 'react';

// Sources arrive from the server with the section that cites them.
export const ReferenceContext = createContext({ references: {}, referenceTypes: {} });

export const evidenceLevels = {
  established: { label: 'Established evidence', short: 'Established', description: 'Supported by established scientific knowledge, authoritative guidance or consistent high-quality research.' },
  emerging: { label: 'Emerging research', short: 'Emerging', description: 'An area of active investigation; findings may be promising but are not yet definitive.' },
  unanswered: { label: 'Unanswered questions', short: 'Unanswered', description: 'Evidence is limited, inconsistent or more research is needed.' },
};

export function EvidenceBadge({ level, children }) {
  const info = evidenceLevels[level];
  if (!info) return null;
  return (
    <span className={`bc-evidence is-${level}`}>
      <span className="bc-evidence__dot" aria-hidden="true" />
      <span className="sr-only">Evidence level: </span>{info.short}{children ? <span className="bc-evidence__text">{children}</span> : null}
    </span>
  );
}

export function EvidenceList({ items = [] }) {
  if (!items.length) return null;
  return (
    <ul className="bc-evidence-list" aria-label="What the evidence says">
      {items.map((item) => <li key={item.text}><EvidenceBadge level={item.level} /> <span>{item.text}</span></li>)}
    </ul>
  );
}

export function References({ keys = [], label = 'References and further reading' }) {
  const { references, referenceTypes } = useContext(ReferenceContext);
  const items = keys.map((key) => references[key]).filter(Boolean);
  if (!items.length) return null;
  return (
    <div className="bc-refs">
      <p className="bc-refs__label">{label}</p>
      <ul>
        {items.map((ref) => (
          <li key={ref.url}>
            <a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.title}</a>
            <span className="bc-refs__meta"> — {ref.publisher} · <span className={`bc-ref-type is-${ref.type}`}>{referenceTypes[ref.type]}</span></span>
            <span className="sr-only"> (opens in a new tab)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Native <details>/<summary>: keyboard and screen-reader friendly, works without JavaScript.
export function Expand({ title, children, icon = null, badge = null, open = false, className = '', level = 3, subtitle = null }) {
  const Heading = `h${level}`;
  return (
    <details className={`bc-expand ${className}`} open={open || undefined}>
      <summary>
        {icon && <span className="bc-expand__icon" aria-hidden="true"><Icon name={icon} /></span>}
        <span className="bc-expand__title">
          <Heading className="bc-expand__heading">{title}</Heading>
          {subtitle && <span className="bc-expand__subtitle">{subtitle}</span>}
        </span>
        {badge}
        <span className="bc-expand__chevron" aria-hidden="true" />
      </summary>
      <div className="bc-expand__body">{children}</div>
    </details>
  );
}

export function SectionHeading({ id, kicker, title, intro, children, centred = false }) {
  return (
    <header className={`bc-section-heading ${centred ? 'is-centred' : ''}`}>
      {kicker && <p className="bc-kicker">{kicker}</p>}
      <h2 id={id}>{title}</h2>
      {intro && <p className="bc-section-intro">{intro}</p>}
      {children}
    </header>
  );
}

const paths = {
  protein: <><path d="M12 3c-3.5 0-6 3-6 7 0 3.2 1.6 5.6 3.6 6.8L9 21h6l-.6-4.2C16.4 15.6 18 13.2 18 10c0-4-2.5-7-6-7z" /><circle cx="12" cy="10" r="2.5" /></>,
  carbs: <><path d="M12 21V8" /><path d="M12 8c0-2.5 1.5-4 4-5-0.2 2.6-1.6 4.4-4 5zM12 8C12 5.5 10.5 4 8 3c.2 2.6 1.6 4.4 4 5z" /><path d="M12 13c0-2.2 1.5-3.6 4-4.4-.2 2.4-1.6 3.9-4 4.4zM12 13c0-2.2-1.5-3.6-4-4.4.2 2.4 1.6 3.9 4 4.4zM12 18c0-2.2 1.5-3.6 4-4.4-.2 2.4-1.6 3.9-4 4.4zM12 18c0-2.2-1.5-3.6-4-4.4.2 2.4 1.6 3.9 4 4.4z" /></>,
  fats: <><path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z" /><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5" /></>,
  oils: <><path d="M10 3h4v3l2 2v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8l2-2z" /><path d="M8 12h8" /></>,
  fibre: <><path d="M4 18c4-1 6-4 8-8s4-6 8-7" /><path d="M6 13c2 0 3 1 3.5 3M10 8.5c2 .2 3 1.3 3.2 3.3M14 5c1.8.3 2.6 1.4 2.6 3" /></>,
  water: <><path d="M7 3h10l-1.2 16.2a2 2 0 0 1-2 1.8h-3.6a2 2 0 0 1-2-1.8z" /><path d="M7.5 9h9" /></>,
  vitamins: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><circle cx="12" cy="15.5" r="3.5" /><path d="M12 13.5v4M10 15.5h4" /></>,
  minerals: <><path d="M12 3l7 5-2.7 9H7.7L5 8z" /><path d="M5 8h14M12 3l-2 5 2 9 2-9z" /></>,
  sugar: <><rect x="5" y="5" width="6" height="6" rx="1" /><rect x="13" y="9" width="6" height="6" rx="1" /><rect x="7" y="13" width="6" height="6" rx="1" /></>,
  gut: <><path d="M8 3v3c0 1.5 1 2 2.5 2h3c2 0 3.5 1.5 3.5 3.5S15.5 15 13.5 15h-3C9 15 8 16 8 17.5S9 20 10.5 20H16" /></>,
  soil: <><path d="M3 15h18M3 19h18" /><path d="M12 15V8M12 8c0-2.5 2-4 4.5-4.5C16.3 6 14.6 7.6 12 8zM12 10c0-2-1.6-3.3-4-3.8.3 2.2 1.8 3.4 4 3.8z" /></>,
  plate: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /></>,
  label: <><path d="M4 4h10l6 6-10 10-6-6z" /><circle cx="9" cy="9" r="1.5" /></>,
  map: <><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z" /><circle cx="12" cy="11" r="2.3" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  people: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.4" /><path d="M3.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5M14.5 14.6c2.6-.4 5 1 5.8 4.4" /></>,
  barcode: <><path d="M4 5v14M7 5v14M9.5 5v14M13 5v14M15 5v14M18 5v14M20 5v14" /></>,
  download: <><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></>,
  print: <><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2" /><path d="M7 14h10v6H7z" /></>,
  share: <><circle cx="17" cy="5.5" r="2.3" /><circle cx="6.5" cy="12" r="2.3" /><circle cx="17" cy="18.5" r="2.3" /><path d="M8.6 10.9 15 7M8.6 13.1 15 17" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  leaf: <><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" /><path d="M5 19l7-7" /></>,
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z" />,
  book: <><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></>,
  farmer: <><path d="M5 10h14M7 10c0-3 2-5.5 5-5.5s5 2.5 5 5.5" /><circle cx="12" cy="13.5" r="3" /><path d="M6 21c.8-2.8 3.2-4.5 6-4.5s5.2 1.7 6 4.5" /></>,
};

export function Icon({ name, size = 28 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {paths[name] || paths.leaf}
    </svg>
  );
}

export function Flow({ steps, label, accentLast = true }) {
  return (
    <ol className="bc-flow" aria-label={label}>
      {steps.map((step, index) => (
        <li key={step} className={accentLast && index === steps.length - 1 ? 'is-accent' : ''}>
          <span className="bc-flow__num" aria-hidden="true">{index + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}
