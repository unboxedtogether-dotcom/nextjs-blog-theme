import Link from 'next/link';
import { Change } from '../progress/ScoreChart';
import { scoreDisclaimer } from '../../utils/progress-checkin.mjs';
import { weekLabel } from '../../utils/progress-timeline.mjs';

const longDate = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const prompts = {
  needs_consent: ['Start your health journey', 'A short weekly check-in about sleep, mood, energy and focus, food habits and movement. You choose whether to take part.', 'See how it works'],
  needs_baseline: ['Set your starting point', 'Your baseline is Week 0. It takes about 3 minutes, and every later week is compared with it.', 'Start my baseline'],
  due: ['This week’s check-in is ready', 'Around 2 to 3 minutes, mostly tapping answers.', 'Start my weekly check-in'],
  done: ['This week’s check-in is done', 'Thank you. See how this week compares with your earlier weeks.'],
};
const steps = [
  ['Choose', 'Read what is stored and decide whether to give your consent.'],
  ['Baseline', 'Answer the questions once to set your starting point.'],
  ['Weekly check-in', 'Answer the same questions each week and see your own pattern.'],
];

function CategoryScores({ categories }) {
  return (
    <ul className="journey-areas" aria-label="Latest score in each area, out of 100">
      {categories.map((area) => (
        <li key={area.key}>
          <span className="journey-areas__label">{area.label}</span>
          {area.score === null ? <strong className="is-empty">No score yet</strong> : <strong>{Math.round(area.score)}<em>/100</em></strong>}
          <span className="journey-areas__track" aria-hidden="true">{area.score !== null && <span style={{ width: `${area.score}%` }} />}</span>
          <small>{area.score === null ? 'Needs all its questions answered' : <>{weekLabel(area.weekNumber)}{area.change !== null && <> · <Change delta={area.change} comparedWeek={area.previousWeekNumber} compact /></>}</>}</small>
        </li>
      ))}
    </ul>
  );
}

// The way into My Health Journey from the dashboard: what to do next, the
// latest scores, and links to the existing progress, check-in and forms pages.
export default function HealthJourneyCard({ progress }) {
  const { summary, state, categories = [] } = progress;
  const [title, text, action] = state === 'waiting'
    ? ['Your baseline is saved', `Your first weekly check-in opens on ${progress.nextCheckInOpens ? longDate(progress.nextCheckInOpens) : 'Monday'}.`]
    : prompts[state];
  const hasScores = categories.some((area) => area.score !== null);
  const draft = progress.hasDraft && Boolean(action) && state !== 'needs_consent';
  return (
    <section className="dashboard-card journey-card" id="my-health-journey" aria-labelledby="my-health-journey-heading">
      <div className="journey-card__head">
        <div>
          <span className="journey-card__kicker">My Health Journey</span>
          <h2 id="my-health-journey-heading">{title}</h2>
          <p>{draft ? 'You have saved answers waiting. Pick up where you left off.' : text}</p>
        </div>
        <div className="card-actions">
          {action && <Link className="member-button" href="/members/check-in">{draft ? 'Continue my answers' : action}</Link>}
          <Link className={`member-button${action ? ' secondary' : ''}`} href="/members/progress">Open My Progress</Link>
        </div>
      </div>
      {hasScores ? (
        <>
          <dl className="progress-mini">
            <div><dt>Latest score</dt><dd>{summary.currentScore === null ? '—' : `${Math.round(summary.currentScore)}/100`}</dd></div>
            <div><dt>Change</dt><dd>{summary.change === null ? '—' : <Change delta={summary.change} comparedWeek={summary.previousWeekNumber} compact />}</dd></div>
            <div><dt>Baseline</dt><dd>{summary.baselineScore === null ? '—' : `${Math.round(summary.baselineScore)}/100`}</dd></div>
          </dl>
          <CategoryScores categories={categories} />
          <p className="dashboard-note">{scoreDisclaimer}</p>
        </>
      ) : (
        <ol className="journey-steps">
          {steps.map(([name, detail]) => <li key={name}><strong>{name}</strong><span>{detail}</span></li>)}
        </ol>
      )}
      <p className="journey-card__links"><Link href="/members/forms">My forms, assessments and downloads</Link><Link href="/members/barcode-challenge">My Barcode Challenge</Link></p>
    </section>
  );
}
