import { useState } from 'react';
import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import BrandLoader from '../../components/BrandLoader';
import GuideActions from '../../components/barcode/GuideActions';
import { Icon } from '../../components/barcode/Ui';
import { ChallengeProvider, useChallenge } from '../../components/barcode/useChallenge';
import { useMemberData } from '../../utils/use-member-data';
import { scoreCategories, scoreDisclaimer } from '../../utils/progress-checkin.mjs';
import { shoppingChecklist } from '../../utils/barcode-challenge/content-food.mjs';
import {
  CHALLENGE_DAYS, MAX_START_AHEAD_DAYS, MAX_START_BEHIND_DAYS, addDays, challengeConsents, encouragement, finalAssessment, finalAssessmentText, intentionQuestions,
} from '../../utils/barcode-challenge/schedule.mjs';
import { CAMPAIGN, suggestedStartDate } from '../../utils/barcode-challenge/campaign.mjs';

const longDate = (value) => (value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '—');
const shortDate = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stateLabels = { done: 'Done', due: 'Open now', upcoming: 'Coming up', missed: 'Missed — that is fine' };
const stateTone = { done: 'green', due: 'amber', upcoming: 'grey', missed: 'grey' };

function useAction() {
  const { act } = useChallenge();
  const [status, setStatus] = useState({ busy: '', error: '', message: '' });
  const run = async (action, body, message = 'Saved.') => {
    setStatus({ busy: action, error: '', message: '' });
    try {
      await act(action, body);
      setStatus({ busy: '', error: '', message });
      return true;
    } catch (error) {
      setStatus({ busy: '', error: error.message, message: '' });
      return false;
    }
  };
  return [status, run];
}

function Feedback({ status }) {
  return <>{status.error && <p className="onboarding-error" role="alert">{status.error}</p>}{status.message && <p className="bc-success" role="status">{status.message}</p>}</>;
}

function StartDate({ data }) {
  const [status, run] = useAction();
  const [value, setValue] = useState(data.participant.startDate || suggestedStartDate(data.today));
  const beforeLaunch = data.today < CAMPAIGN.launchDate;
  const onLaunch = data.participant.startDate === CAMPAIGN.launchDate;
  const locked = data.summary.status === 'completed';
  if (locked) return null;
  return (
    <form className="bc-start" onSubmit={(event) => { event.preventDefault(); run('start_date', { startDate: value }, 'Start date saved.'); }}>
      <label htmlFor="start-date"><strong>{data.participant.startDate ? 'Change your start date' : 'Choose when you will start'}</strong></label>
      <p className="field-help">Pick any day in the next {MAX_START_AHEAD_DAYS} days, or up to {MAX_START_BEHIND_DAYS} days ago if you have already begun.</p>
      <div className="bc-start__row">
        <input id="start-date" type="date" value={value} min={addDays(data.today, -MAX_START_BEHIND_DAYS)} max={addDays(data.today, MAX_START_AHEAD_DAYS)} onChange={(event) => setValue(event.target.value)} required />
        <button className="member-button" type="submit" disabled={status.busy === 'start_date'}>{status.busy ? 'Saving…' : data.participant.startDate ? 'Update' : 'Set start date'}</button>
        {!data.participant.startDate && <button className="member-button secondary" type="button" onClick={() => { setValue(data.today); run('start_date', { startDate: data.today }, 'You start today. Good luck!'); }}>Start today</button>}
      </div>
      {beforeLaunch && !onLaunch && <p className="field-help"><button className="text-button inline" type="button" disabled={Boolean(status.busy)} onClick={() => { setValue(CAMPAIGN.launchDate); run('start_date', { startDate: CAMPAIGN.launchDate }, `You start with everyone on ${CAMPAIGN.launchLabel}.`); }}>Start with everyone on {CAMPAIGN.launchLabel}</button> — the official January start.</p>}
      {onLaunch && <p className="field-help">✓ You are starting with everyone on {CAMPAIGN.launchLabel}. {CAMPAIGN.timeNote}</p>}
      <Feedback status={status} />
    </form>
  );
}

function Calendar({ data }) {
  const start = data.participant.startDate;
  if (!start) return <p className="dashboard-note">Your 30-day calendar appears once you choose a start date.</p>;
  const markers = Object.fromEntries(data.milestones.filter((item) => item.date && item.key !== 'baseline').map((item) => [item.date, item]));
  return (
    <ol className="bc-calendar" aria-label="Your 30-day calendar">
      {Array.from({ length: CHALLENGE_DAYS }, (_, index) => {
        const date = addDays(start, index);
        const marker = markers[date];
        const when = date < data.today ? 'past' : date === data.today ? 'today' : 'future';
        return (
          <li key={date} className={`is-${when} ${marker ? `has-marker is-${marker.state}` : ''}`} aria-current={when === 'today' ? 'date' : undefined}>
            <span className="bc-calendar__day">Day {index + 1}</span>
            <span className="bc-calendar__date">{shortDate(date)}</span>
            {marker && <span className="bc-calendar__marker">{marker.label}{marker.state === 'done' ? ' ✓' : ''}</span>}
            {when === 'today' && <span className="sr-only"> (today)</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Milestones({ data }) {
  return (
    <ul className="bc-milestone-list">
      {data.milestones.map((item) => {
        const href = item.key === 'final' ? '#final' : item.key === 'baseline' ? '/members/check-in' : '/members/check-in';
        return (
          <li key={item.key} className={`is-${item.state}`}>
            <div><strong>{item.label}</strong><span className="bc-small">{item.date ? `${item.detail} · ${longDate(item.date)}` : item.detail}</span></div>
            <span className={`status-pill is-${stateTone[item.state]}`}>{stateLabels[item.state]}</span>
            {item.state === 'due' && (item.key === 'final' ? <a className="text-button inline" href={href}>Start</a> : <Link className="text-button inline" href={href}>{item.key === 'baseline' ? 'Record baseline' : 'Check in'}</Link>)}
          </li>
        );
      })}
    </ul>
  );
}

function Comparison({ data }) {
  if (!data.progressConsent) {
    return (
      <p>Progress tracking is optional. If you would like to see your baseline against your weekly check-ins, <Link href="/members/progress">turn on progress tracking</Link> (it asks for your separate consent). You can take part fully without it.</p>
    );
  }
  const { comparison } = data;
  if (!comparison?.baseline) return <p>Record your <Link href="/members/check-in">baseline</Link> to compare how you feel over the 30 days.{data.baselineDate ? '' : ' It only takes a few minutes.'}</p>;
  const rows = [{ key: 'overall', label: 'Overall' }, ...scoreCategories.map((category) => ({ key: category.key, label: category.label }))];
  const value = (scores, key) => (key === 'overall' ? scores?.overall : scores?.categories?.[key]);
  return (
    <>
      <div className="admin-table-wrap">
        <table className="bc-table bc-compare">
          <caption>Baseline ({longDate(comparison.baseline.date)}) compared with {comparison.latest ? `your latest check-in (${longDate(comparison.latest.date)})` : 'your first check-in, once you make one'}</caption>
          <thead><tr><th scope="col">Area</th><th scope="col">Baseline</th><th scope="col">Latest</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {rows.map((row) => {
              const before = value(comparison.baseline, row.key);
              const after = value(comparison.latest, row.key);
              const change = before !== null && before !== undefined && after !== null && after !== undefined ? Math.round(after - before) : null;
              return (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  <td>{before ?? <span className="bc-small">Not answered</span>}</td>
                  <td>{after ?? <span className="bc-small">{comparison.latest ? 'Not answered' : '—'}</span>}</td>
                  <td>{change === null ? '—' : <span className="bc-change"><span className="bc-change__bar" style={{ '--w': `${Math.min(100, Math.abs(change))}%` }} data-dir={change > 0 ? 'up' : change < 0 ? 'down' : 'same'} />{change > 0 ? `+${change}` : change}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="bc-small">{comparison.weeks.length} weekly {comparison.weeks.length === 1 ? 'check-in' : 'check-ins'} since your start. {scoreDisclaimer} Changes can have many causes, not just the challenge. Missing answers are left blank, never counted as zero. <Link href="/members/progress">See your full progress charts</Link>.</p>
    </>
  );
}

function ConsentBox({ kind, checked, onChange }) {
  return (
    <>
      <label className="check-row bc-consent">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span>{challengeConsents[kind].label}</span>
      </label>
      <p className="bc-small">Read how we handle this in the <Link href="/privacy#barcode-challenge">Privacy Policy</Link>.</p>
    </>
  );
}

// Deleting always takes a second, explicit press.
function DeleteAnswers({ scope, id, label, warning, onDeleted }) {
  const [status, run] = useAction();
  const [confirming, setConfirming] = useState(false);
  const remove = async () => {
    if (await run('delete_answers', { scope, id, confirm: true }, 'Deleted.')) { setConfirming(false); onDeleted?.(); }
  };
  if (!confirming) return <button className="text-button danger" type="button" onClick={() => setConfirming(true)}>{label}</button>;
  return (
    <div className="delete-confirm" role="group" aria-label={label}>
      <p>{warning} This cannot be undone.</p>
      <div>
        <button className="member-button danger-button" type="button" disabled={Boolean(status.busy)} onClick={remove}>{status.busy ? 'Deleting…' : 'Yes, delete permanently'}</button>
        <button className="text-button" type="button" onClick={() => setConfirming(false)}>Cancel</button>
      </div>
      <Feedback status={status} />
    </div>
  );
}

function Intentions({ data }) {
  const [status, run] = useAction();
  const [answers, setAnswers] = useState(data.intentions?.answers || {});
  const [consent, setConsent] = useState(data.intentionsConsent);
  const toggle = (key, option) => setAnswers((current) => {
    const list = current[key] || [];
    return { ...current, [key]: list.includes(option) ? list.filter((item) => item !== option) : [...list, option] };
  });
  return (
    <form onSubmit={(event) => { event.preventDefault(); run('intentions', { answers, consent, noticeVersion: challengeConsents.intentions.version }, 'Thank you — saved.'); }}>
      {data.intentionsNeedConsent && <p className="ci-warning" role="note">You saved these answers before we asked for separate consent. You can tick the box and save to keep them, or delete them below. The team area does not show them.</p>}
      {intentionQuestions.map((question) => (
        <fieldset key={question.key} className="bc-fieldset">
          <legend>{question.label} <span className="bc-small">(choose any)</span></legend>
          <div className="bc-chips">{question.options.map((option) => <button key={option} type="button" className="bc-chip" aria-pressed={(answers[question.key] || []).includes(option)} onClick={() => toggle(question.key, option)}>{option}</button>)}</div>
        </fieldset>
      ))}
      <label htmlFor="shopping-changes">Changes you have made to your shopping (optional)</label>
      <textarea id="shopping-changes" rows={2} maxLength={600} value={answers.shoppingChanges || ''} onChange={(event) => setAnswers({ ...answers, shoppingChanges: event.target.value })} />
      <label htmlFor="intentions-note">Anything else you want to note (optional)</label>
      <textarea id="intentions-note" rows={2} maxLength={600} value={answers.note || ''} onChange={(event) => setAnswers({ ...answers, note: event.target.value })} />
      <ConsentBox kind="intentions" checked={consent} onChange={setConsent} />
      <button className="member-button secondary" type="submit" disabled={Boolean(status.busy)}>{status.busy ? 'Saving…' : 'Save'}</button>
      <Feedback status={status} />
      {data.intentions && <DeleteAnswers scope="intentions" label="Withdraw consent and delete these answers" warning="This deletes your reasons for taking part. Your challenge carries on." onDeleted={() => { setAnswers({}); setConsent(false); }} />}
    </form>
  );
}

function FinalAssessment({ data }) {
  const [status, run] = useAction();
  const [answers, setAnswers] = useState(data.final?.answers || {});
  const [consent, setConsent] = useState(data.assessmentConsent);
  return (
    <form onSubmit={(event) => { event.preventDefault(); run('final_assessment', { answers, consent, noticeVersion: challengeConsents.final_assessment.version }, 'Your final assessment is saved. Thank you for sharing honestly.'); }}>
      <p>Answer as many or as few as you like. Better, no change and worse are all equally useful answers.</p>
      {finalAssessment.map((question) => (
        <fieldset key={question.key} className="bc-fieldset">
          <legend>{question.label}</legend>
          <div className="bc-radios">
            {question.options.map((option) => (
              <label key={option} className="bc-radio"><input type="radio" name={question.key} value={option} checked={answers[question.key] === option} onChange={() => setAnswers({ ...answers, [question.key]: option })} /><span>{option}</span></label>
            ))}
          </div>
        </fieldset>
      ))}
      {finalAssessmentText.map((question) => (
        <div key={question.key}>
          <label htmlFor={`final-${question.key}`}>{question.label}</label>
          <textarea id={`final-${question.key}`} rows={2} maxLength={600} value={answers[question.key] || ''} onChange={(event) => setAnswers({ ...answers, [question.key]: event.target.value })} />
        </div>
      ))}
      <ConsentBox kind="final_assessment" checked={consent} onChange={setConsent} />
      <button className="member-button" type="submit" disabled={Boolean(status.busy)}>{status.busy ? 'Saving…' : data.final ? 'Update my answers' : 'Save my final assessment'}</button>
      <Feedback status={status} />
      {data.final && <DeleteAnswers scope="final_assessment" label="Withdraw consent and delete my final assessment" warning="This deletes your final assessment answers. If you have completed the challenge, it stays completed." onDeleted={() => { setAnswers({}); setConsent(false); }} />}
    </form>
  );
}

function Testimonial({ data }) {
  const [status, run] = useAction();
  const [form, setForm] = useState({ body: '', displayName: '', publishConsent: false });
  const submit = async (event) => {
    event.preventDefault();
    if (await run('testimonial', form, 'Thank you! Lee and Trisha will read it. It is only ever published if you ticked the box and an admin approves it.')) setForm({ body: '', displayName: '', publishConsent: false });
  };
  return (
    <>
      <form onSubmit={submit}>
        <label htmlFor="story">Share your experience</label>
        <p className="field-help" id="story-help">Lee and Trisha read this. Please leave out any health details you would rather keep private.</p>
        <textarea id="story" aria-describedby="story-help" rows={4} minLength={10} maxLength={1500} required value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
        <label htmlFor="story-name">Name to show if published (optional, e.g. “Sam, Leeds”)</label>
        <input id="story-name" maxLength={60} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
        <label className="check-row"><input type="checkbox" checked={form.publishConsent} onChange={(event) => setForm({ ...form, publishConsent: event.target.checked })} /><span>You may publish this on the Unboxed Together website. Optional — leave unticked to share privately with the team.</span></label>
        <button className="member-button secondary" type="submit" disabled={Boolean(status.busy)}>{status.busy ? 'Sending…' : 'Send'}</button>
        <Feedback status={status} />
      </form>
      {data.testimonials.length > 0 && (
        <ul className="bc-my-stories">
          {data.testimonials.map((item) => (
            <li key={item.id}>
              <p>{item.body}</p>
              <p className="bc-small">{{ submitted: 'Waiting for review', approved: 'Published', declined: 'Not published', withdrawn: 'Withdrawn' }[item.status]} · {item.publish_consent ? 'publication allowed' : 'private'}
                {item.status !== 'withdrawn' && <button type="button" className="text-button inline" onClick={() => run('withdraw_testimonial', { id: item.id }, 'Withdrawn.')}> Withdraw</button>}
              </p>
              <DeleteAnswers scope="testimonial" id={item.id} label="Delete this experience" warning="This deletes what you wrote, and removes it from the website if it was published." />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function printChecklist() {
  const win = window.open('', '_blank', 'width=720,height=900');
  if (!win) return;
  const groups = shoppingChecklist.map((group) => `<h2>${group.group}</h2><ul>${group.items.map((item) => `<li>☐ ${item}</li>`).join('')}</ul>`).join('');
  win.document.write(`<!doctype html><html lang="en-GB"><head><title>Barcode Challenge shopping checklist</title><style>body{font-family:Arial,sans-serif;color:#14182b;padding:24px}h1{color:#1843f4;font-size:22px}h2{font-size:16px;margin:18px 0 6px;border-bottom:2px solid #ee9f27}ul{list-style:none;padding:0;columns:2}li{padding:4px 0;font-size:15px}p{font-size:12px;color:#5b5f68}</style></head><body><h1>The 30-Day Barcode Challenge — simple first shop</h1>${groups}<h2>My extras</h2><ul><li>☐ ____________</li><li>☐ ____________</li><li>☐ ____________</li><li>☐ ____________</li></ul><p>Shop where it suits your budget. Use the barcode as a cue to read the label. Unboxed Together · unboxedtogether.com</p></body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

// Also shown after withdrawing from the challenge, so answers can always be
// downloaded and deleted.
function YourAnswers({ data }) {
  const saved = [data.intentions && 'your reasons for taking part', data.final && 'your final assessment', data.testimonials.length > 0 && 'the experiences you shared'].filter(Boolean);
  return (
    <section className="dashboard-card" id="your-answers" aria-labelledby="your-answers-heading">
      <h2 id="your-answers-heading">Your answers and privacy</h2>
      <p>{saved.length ? `Saved for this challenge: ${saved.join(', ')}.` : 'You have no optional answers saved for this challenge.'} Your baseline and weekly check-ins are kept separately in <Link href="/members/progress">My Progress</Link>, where you can delete them.</p>
      <p><a href="/api/forms/export?format=json" download>Download all my data</a></p>
      {saved.length > 0 && <DeleteAnswers scope="all" label="Delete all my Barcode Challenge answers" warning={`This deletes ${saved.join(', ')} and withdraws your consent for them. Your registration and dates stay.`} onDeleted={() => window.location.reload()} />}
    </section>
  );
}

function ChallengeDashboard() {
  const { data, loading, error } = useChallenge();
  const [status, run] = useAction();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  if (loading) return <BrandLoader label="Loading your challenge…" />;
  if (error) return <p className="onboarding-error" role="alert">{error}</p>;
  if (!data?.enrolled || data.participant.status === 'withdrawn') {
    const withdrawn = data?.participant?.status === 'withdrawn';
    return (
      <>
      <section className="profile-panel">
        <h2>{withdrawn ? 'You withdrew from the challenge' : 'You have not joined the challenge yet'}</h2>
        <p>{withdrawn ? 'Your earlier records are kept. Rejoin whenever you like.' : `Joining is free and unlocks the printable guide. We start together on ${CAMPAIGN.launchLabel}, or you can choose your own date.`}</p>
        <Feedback status={status} />
        <div className="button-row">
          <button className="member-button" type="button" disabled={Boolean(status.busy)} onClick={() => run('enrol', {}, 'Welcome to the challenge!')}>{withdrawn ? 'Rejoin the challenge' : 'Join the free challenge'}</button>
          <Link className="member-button secondary" href="/barcode-challenge">Read about the challenge</Link>
        </div>
      </section>
      {withdrawn && <YourAnswers data={data} />}
      </>
    );
  }

  const { summary, participant } = data;
  const finished = summary.finished30Days || summary.status === 'completed';
  return (
    <div className="bc-member">
      <section className="bc-member__status dashboard-card" aria-labelledby="status-heading">
        <p className="bc-kicker">{summary.statusLabel}</p>
        <h2 id="status-heading">{summary.status === 'active' ? `Day ${summary.day} of ${CHALLENGE_DAYS}` : summary.status === 'completed' ? 'Challenge completed' : summary.status === 'scheduled' ? `Starting ${longDate(summary.startDate)}` : 'Registered — choose your start date'}</h2>
        <div className="bc-progress" role="progressbar" aria-label="Challenge progress" aria-valuemin={0} aria-valuemax={CHALLENGE_DAYS} aria-valuenow={summary.day} aria-valuetext={`Day ${summary.day} of ${CHALLENGE_DAYS}`}>
          <span style={{ width: `${summary.percent}%` }} />
        </div>
        <dl className="bc-stats">
          <div><dt>Start date</dt><dd>{longDate(summary.startDate)}</dd></div>
          <div><dt>Current day</dt><dd>{summary.status === 'active' ? summary.day : '—'}</dd></div>
          <div><dt>Days remaining</dt><dd>{summary.startDate ? summary.daysRemaining : '—'}</dd></div>
          <div><dt>Completion date</dt><dd>{longDate(summary.completionDate)}</dd></div>
        </dl>
        <p className="bc-encourage">{summary.status === 'registered' && data.today < CAMPAIGN.launchDate ? `We start together on ${CAMPAIGN.launchLabel}. Confirm that date below, or pick another day that suits your week.` : encouragement(summary)}</p>
        <StartDate data={data} />
      </section>

      <section className="dashboard-card" aria-labelledby="guide-heading">
        <h2 id="guide-heading">Your guide</h2>
        <p className="bc-small">{participant.guideDownloads ? `Downloaded ${participant.guideDownloads} ${participant.guideDownloads === 1 ? 'time' : 'times'}.` : 'Not downloaded yet.'}</p>
        <GuideActions compact />
      </section>

      <section className="dashboard-card bc-wide" aria-labelledby="calendar-heading">
        <h2 id="calendar-heading">Your 30 days</h2>
        <Calendar data={data} />
      </section>

      <section className="dashboard-card" aria-labelledby="checkins-heading">
        <h2 id="checkins-heading">Check-ins</h2>
        <p className="bc-small">Weekly check-ins use your usual member check-in. Each one counts for the nearest week, so a few days early or late is fine.</p>
        <Milestones data={data} />
      </section>

      <section className="dashboard-card" aria-labelledby="tools-heading">
        <h2 id="tools-heading">Tools for the week</h2>
        <ul className="bc-tool-links">
          <li><button type="button" className="text-button inline" onClick={printChecklist}><Icon name="print" size={20} /> Print the shopping checklist</button></li>
          <li><Link href="/barcode-challenge#plate"><Icon name="plate" size={20} /> Meal ideas and the plate builder</Link></li>
          <li><Link href="/barcode-challenge#recipes"><Icon name="leaf" size={20} /> Recipes and Sunday prep</Link></li>
          <li><Link href="/local-food-network"><Icon name="map" size={20} /> Find local food suppliers</Link></li>
          <li><Link href="/barcode-challenge#labels"><Icon name="label" size={20} /> How to read a label</Link></li>
          <li><Link href="/members/library"><Icon name="book" size={20} /> Your guides in My Library</Link></li>
          <li><Link href="/members#contact"><Icon name="people" size={20} /> Ask Lee and Trisha</Link></li>
          <li><Link href="/community"><Icon name="heart" size={20} /> Community</Link></li>
        </ul>
        <label className="check-row">
          <input type="checkbox" checked={participant.remindersOptIn} onChange={(event) => run('reminders', { value: event.target.checked }, event.target.checked ? 'Reminders on.' : 'Reminders off.')} />
          <span>Email me a gentle reminder when a check-in opens. Respects your <Link href="/members/profile#settings-communication">reminder settings</Link>.</span>
        </label>
        <Feedback status={status} />
      </section>

      <section className="dashboard-card bc-wide" aria-labelledby="compare-heading">
        <h2 id="compare-heading">Baseline and progress</h2>
        <Comparison data={data} />
      </section>

      <section className="dashboard-card" aria-labelledby="why-heading">
        <h2 id="why-heading">Why are you taking part? <span className="bc-small">(optional)</span></h2>
        <Intentions data={data} />
      </section>

      <section className="dashboard-card" id="final" aria-labelledby="final-heading">
        <h2 id="final-heading">Final assessment <span className="bc-small">(optional)</span></h2>
        {finished ? <FinalAssessment data={data} /> : <p>Your final assessment opens on Day 30{summary.completionDate ? ` (${longDate(summary.completionDate)})` : ''}. Completing the challenge never depends on it.</p>}
      </section>

      {finished && (
        <section className="dashboard-card bc-wide bc-finish" aria-labelledby="finish-heading">
          <h2 id="finish-heading">{summary.status === 'completed' ? 'Your 30-day summary' : 'Ready to finish?'}</h2>
          {summary.status === 'completed' ? (
            <>
              <p>You completed the challenge on {new Date(participant.completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. {data.milestones.filter((item) => item.state === 'done').length} of {data.milestones.length} check-points recorded.</p>
              {data.final && (
                <ul className="bc-summary">
                  {finalAssessment.filter((question) => data.final.answers[question.key]).map((question) => <li key={question.key}><span>{question.label}</span><strong>{data.final.answers[question.key]}</strong></li>)}
                </ul>
              )}
              <div className="button-row">
                <a className="member-button" href="/api/barcode-challenge/certificate" download>Download your certificate</a>
                <Link className="member-button secondary" href="/members/progress">See all my progress</Link>
              </div>
              <p className="bc-small">The certificate recognises taking part and completing the challenge. It is not a medical achievement.</p>
            </>
          ) : (
            <>
              <p>You have reached Day 30. Mark the challenge as complete whenever you are ready — with or without the final assessment.</p>
              <button className="member-button" type="button" disabled={Boolean(status.busy)} onClick={() => run('complete', {}, 'Congratulations on completing the challenge!')}>Mark as complete</button>
            </>
          )}
        </section>
      )}

      <section className="dashboard-card" id="share" aria-labelledby="share-heading">
        <h2 id="share-heading">Share your experience</h2>
        <Testimonial data={data} />
      </section>

      <section className="dashboard-card" aria-labelledby="withdraw-heading">
        <h2 id="withdraw-heading">Taking a break?</h2>
        <p>You can withdraw at any time. Your guide downloads, dates and saved answers are kept so you can rejoin later, unless you delete your answers below.</p>
        <Feedback status={status} />
        {confirmWithdraw ? (
          <div className="button-row">
            <button className="member-button secondary" type="button" disabled={Boolean(status.busy)} onClick={async () => { if (await run('withdraw', { confirm: true }, 'You have withdrawn from the challenge.')) setConfirmWithdraw(false); }}>Yes, withdraw me</button>
            <button className="text-button inline" type="button" onClick={() => setConfirmWithdraw(false)}>Cancel</button>
          </div>
        ) : <button className="text-button danger" type="button" onClick={() => setConfirmWithdraw(true)}>Withdraw from the challenge</button>}
      </section>

      <YourAnswers data={data} />
    </div>
  );
}

export default function MyBarcodeChallenge() {
  // Reuses the member session check: signed-out visitors are sent to log in.
  const { loading, error } = useMemberData('/api/member?summary=1');
  return (
    <Layout>
      <SEO title="My Barcode | Unboxed Together" description="Your private 30-Day Barcode Challenge dashboard." path="/members/barcode-challenge" noindex />
      <div className="member-page">
        <header className="member-hero compact">
          <p className="member-kicker">Your member space</p>
          <h1>My Barcode</h1>
          <p>Your 30-Day Barcode Challenge: registration, start date, guide, check-ins and progress. <Link href="/members">← Back to my dashboard</Link></p>
        </header>
        {error ? <p className="onboarding-error" role="alert">{error}</p> : loading ? <BrandLoader label="Checking your membership…" /> : <ChallengeProvider><ChallengeDashboard /></ChallengeProvider>}
      </div>
    </Layout>
  );
}
