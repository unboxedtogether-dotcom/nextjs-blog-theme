import { useState } from 'react';
import Link from 'next/link';
import { LEVELS } from '../../utils/knowledge/config.mjs';
import { chooseView, kcPost } from '../../utils/knowledge/client';
import { useAdminData } from '../members/AdminUi';
import { Badge, Picture } from './Art';
import { cx } from './Shell';
import s from './knowledge.module.css';

const states = { completed: 'Completed', ready: 'Ready', in_progress: 'In progress', locked: 'Locked', coming_soon: 'Coming soon' };
const bankNames = { demo: 'DEMO • FICTIONAL QUESTIONS', approved: 'PREVIEW • APPROVED QUESTIONS ONLY', draft: 'PREVIEW • DRAFT' };

const Pick = ({ active, onClick, children }) => <button type="button" className={cx(active && s.isOn)} aria-pressed={active} onClick={onClick}>{children}</button>;

// Always on screen in a preview. It opens to let a reviewer switch views;
// the real question sets appear only once the server has confirmed the team.
export function PreviewBar({ current, access }) {
  const set = (bank, view) => chooseView({ bank, view });
  return (
    <details className={cx(s.preview, current.bank === 'draft' && s.isDraft)}>
      <summary><strong>{bankNames[current.bank]}</strong><span>{current.bank === 'draft' ? 'Test options' : `${current.view === 'member' ? 'Member' : 'Visitor'} view · change`}</span></summary>
      <div>
        {access?.team && <div className={s.picks} role="group" aria-label="Questions"><Pick active={current.bank === 'demo'} onClick={() => set('demo', current.view)}>Demo</Pick><Pick active={current.bank === 'approved'} onClick={() => set('approved', current.view)}>Approved questions only</Pick><Pick active={current.bank === 'draft'} onClick={() => set('draft', 'member')}>Test draft questions</Pick></div>}
        {current.bank !== 'draft' && <div className={s.picks} role="group" aria-label="View as"><Pick active={current.view === 'visitor'} onClick={() => set(current.bank, 'visitor')}>Visitor view</Pick><Pick active={current.view === 'member'} onClick={() => set(current.bank, 'member')}>Member view</Pick></div>}
        <p>{current.bank === 'demo' ? 'Every product and label in the demo is made up. Nothing here is a real account or a real award.' : current.bank === 'approved' ? 'Team only. Uses only questions with all three approvals. Awards are samples.' : 'Team only. These questions are not approved. Results are kept apart and cannot be shared.'}</p>
        <p className={s.previewLinks}><Link href="/knowledge-challenge/review">See the receipt, badge and certificate samples</Link>{access?.team && <Link href="/members/admin?tab=knowledge">Open the sync panel</Link>}{!access?.signedIn && <Link href="/login?next=%2Fknowledge-challenge">Team sign in</Link>}</p>
      </div>
    </details>
  );
}

function Path({ summary, onStart, busy }) {
  return (
    <ol className={s.path}>
      {summary.levels.map((item) => {
        const current = item.level === summary.currentLevel && item.state !== 'completed';
        return (
          <li key={item.level} className={cx(s.stop, s[`is_${item.state}`], current && s.isCurrent)}>
            <Badge level={item.level} size={230} className={s.stopBadge} locked={!['completed', 'in_progress', 'ready'].includes(item.state)} />
            <div className={s.stopBody}>
              <h3><small>Level {item.level}</small>{item.name}</h3>
              <p className={s.stopState}><span>{states[item.state]}</span>{item.active ? ` ${item.active.answered} of ${item.active.total} answered` : item.best !== null ? ` Best score ${item.best}/${item.size}` : item.state === 'ready' ? ` ${item.size} questions, ${item.passMark} to pass` : item.needsAccount ? ' Free account needed' : ''}</p>
              {item.missing?.length > 0 && item.state === 'coming_soon' && (
                <details className={s.gaps}><summary>{item.available} ready · {item.missing.length} {item.missing.length === 1 ? 'topic needs' : 'topics need'} more</summary><ul>{item.missing.map((gap) => <li key={gap.category}>{gap.category}: {gap.have} of {gap.need}</li>)}</ul></details>
              )}
            </div>
            {item.playable && <button type="button" className={current ? s.stopStart : s.pill} disabled={busy} onClick={() => onStart({ mode: 'level', level: item.level })}>{item.active ? 'Continue' : item.state === 'completed' ? 'Play again' : 'Start'}<span className="sr-only"> Level {item.level}</span></button>}
          </li>
        );
      })}
    </ol>
  );
}

// Shown once a visitor has passed both open levels. In a preview this only
// pretends to register: no account is made and no email is sent.
function Register({ query, onDone }) {
  const [state, setState] = useState({ busy: false, error: '' });
  const join = async () => {
    setState({ busy: true, error: '' });
    try { await kcPost('claim', query); onDone(); } catch (error) { setState({ busy: false, error: error.message }); }
  };
  return (
    <section className={s.register} aria-labelledby="kc-register">
      <h2 id="kc-register">Keep everything you’ve earned</h2>
      <p>Two levels down. Create a free account and your badges and scores come with you. Every level after this is free too.</p>
      <button type="button" className={s.ctaWhite} disabled={state.busy} onClick={join}>{state.busy ? 'Moving your progress…' : 'Pretend to register'}</button>
      <p className={s.small}>Preview only: this switches to the member view and moves the progress you have really earned. It does not create an account or send an email.</p>
      {state.error && <p className={s.error} role="alert">{state.error}</p>}
    </section>
  );
}

function DraftTests({ onStart, busy }) {
  const { data, error, loading } = useAdminData('/api/admin/knowledge-challenge');
  if (error) return <p className={s.error} role="alert">{error}</p>;
  if (!data) return <p className={s.wait} role="status">{loading ? 'Reading the question bank…' : ''}</p>;
  const levels = data.levels.filter((item) => item.total);
  return (
    <section className={s.page} aria-labelledby="kc-draft">
      <h1 id="kc-draft">Test draft questions</h1>
      <p>Choose a level for a full round, or a batch to go through every question that passes the checks. Nothing here counts towards progress.</p>
      {!levels.length && <p className={s.note}>There are no real questions in this preview yet. <Link href="/members/admin?tab=knowledge">Open the sync panel</Link> to connect the sheet or load an offline copy.</p>}
      <ul className={s.draftList}>
        {levels.map((item) => {
          const full = Object.values(item.categories).every((count) => count >= item.need);
          return (
            <li key={item.level}>
              <div><h2>Level {item.level}: {item.name}</h2><p>{item.valid} of {item.total} pass the checks · {item.drafts} not yet approved</p></div>
              <button type="button" className={s.stopStart} disabled={busy || !full} onClick={() => onStart({ level: item.level })}>{full ? 'Full test round' : 'More topics needed'}</button>
              <div className={s.batches}>{item.batches.map((batch) => <button type="button" key={batch.batch} className={s.pill} disabled={busy || !batch.valid} onClick={() => onStart({ batch: batch.batch })}>{batch.batch} · {batch.valid} {batch.valid === 1 ? 'question' : 'questions'}</button>)}</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function Home({ summary, error, query, current, busy, startError, onStart, onOpen, onRetry, onRegistered }) {
  if (current.bank === 'draft') return <>{startError && <p className={s.error} role="alert">{startError}</p>}<DraftTests onStart={onStart} busy={busy} /></>;
  const level = summary?.levels[summary.currentLevel - 1];
  const earned = summary?.levels.filter((item) => item.passedAt) || [];
  const daily = summary?.daily;
  const main = !summary ? null
    : summary.complete ? { label: 'See my certificate', run: () => onOpen({ screen: 'complete' }) }
      : summary.needsAccount ? { label: 'Keep going', run: () => document.getElementById('kc-register')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
        : level.playable ? { label: summary.started ? `Continue Level ${level.level}` : `Start Level ${level.level}`, run: () => onStart({ mode: 'level', level: level.level }) }
          : { label: 'See the levels', run: () => document.getElementById('kc-path')?.scrollIntoView({ behavior: 'smooth' }) };
  return (
    <>
      <section className={s.poster} aria-labelledby="kc-title">
        <div className={s.posterText}>
          <h1 id="kc-title">The Knowledge Challenge</h1>
          <p className={s.posterSub}>What’s really in your food?</p>
        </div>
        <div className={s.posterArt}><Picture name="wrapper-hero" width={1100} height={1129} eager /></div>
        <div className={s.posterEnd}>
          {summary?.started ? (
            <div className={s.returning}>
              <p><strong>Level {level.level}: {level.name}</strong>{level.active ? `${level.active.answered} of ${level.active.total} answered` : level.best !== null ? `Best so far ${level.best}/${level.size}` : `${earned.length} ${earned.length === 1 ? 'badge' : 'badges'} earned`}</p>
              {earned.length > 0 && <span className={s.miniBadges} role="img" aria-label={`Badges earned: Levels ${earned.map((item) => item.level).join(', ')}`}>{earned.slice(-3).map((item) => <Badge key={item.level} level={item.level} size={80} />)}</span>}
            </div>
          ) : <p className={s.posterNote}>10 questions • No timer</p>}
          {error ? <div className={s.posterError} role="alert"><p>{error.message}</p><button type="button" className={s.ctaWhite} onClick={onRetry}>Try again</button></div>
            : <button type="button" className={s.ctaWhite} disabled={!main || busy} onClick={() => main.run()}>{busy ? 'Opening…' : main?.label || 'Getting ready…'}<span aria-hidden="true">→</span></button>}
          {startError && <p className={s.posterError} role="alert">{startError}</p>}
        </div>
      </section>

      {summary && (
        <div className={s.page}>
          {summary.needsAccount && <Register query={query} onDone={onRegistered} />}
          <section aria-labelledby="kc-path">
            <h2 id="kc-path" className={s.big}>Your ten levels</h2>
            <p>Answer 8 of 10 to earn a badge and open the next level. We’re building towards 1,000 questions across 10 levels; {summary.questionsAvailable} {summary.questionsAvailable === 1 ? 'is' : 'are'} ready {summary.bank === 'demo' ? 'in this demo' : 'so far'}.</p>
            <Path summary={summary} onStart={onStart} busy={busy} />
          </section>
          <section className={s.daily} aria-labelledby="kc-daily">
            <div>
              <h2 id="kc-daily">The Daily Unbox</h2>
              <p>{!daily.available ? 'Today’s five are not ready yet. Come back soon.' : daily.status === 'finished' ? `You scored ${daily.score} out of ${daily.total} today. Five new questions arrive after midnight.` : daily.answered ? `${daily.answered} of ${daily.total} answered. Your place is saved.` : 'Five questions. The same five for everyone, every day.'}</p>
            </div>
            {daily.available && <button type="button" className={s.stopStart} disabled={busy} onClick={() => (daily.status === 'finished' ? onOpen({ receipt: daily.id }) : onStart({ mode: 'daily' }))}>{daily.status === 'finished' ? 'See my receipt' : daily.answered ? 'Continue' : 'Play today’s five'}</button>}
          </section>
          <button type="button" className={s.knowledgeLink} onClick={() => onOpen({ screen: 'knowledge' })}><span><strong>My Knowledge</strong>Badges, scores and the topics to practise</span><span aria-hidden="true">→</span></button>
        </div>
      )}
    </>
  );
}

// Badges, scores and topics. Also used on the member page.
export function MyKnowledge({ summary, busy = false, error = '', onStart, onOpen }) {
  const { stats, levels, recent } = summary;
  const earned = levels.filter((item) => item.passedAt);
  const played = stats.topics.filter((item) => item.attempted);
  const level = levels[summary.currentLevel - 1];
  const modes = { level: 'Level', daily: 'Daily Unbox', friend: 'Friend challenge', practice: 'Practice' };
  const practise = (categories) => onStart({ mode: 'practice', categories });
  return (
    <div className={s.page}>
      <h1 className={s.big} id="kc-mine" tabIndex={-1}>My Knowledge</h1>
      {error && <p className={s.error} role="alert">{error}</p>}
      <section className={s.now} aria-label="Current level">
        <p><small>{summary.complete ? 'All levels complete' : `Level ${level.level}`}</small><strong>{summary.complete ? 'Unboxed' : level.name}</strong></p>
        {summary.complete ? <button type="button" className={s.ctaWhite} onClick={() => onOpen({ screen: 'complete' })}>My certificate</button>
          : level.playable && <button type="button" className={s.ctaWhite} disabled={busy} onClick={() => onStart({ mode: 'level', level: level.level })}>{level.active ? `Resume at ${level.active.answered + 1} of ${level.active.total}` : `Play Level ${level.level}`}</button>}
        {!summary.complete && !level.playable && <p>{level.needsAccount ? 'Free account needed' : 'Coming soon'}</p>}
      </section>
      <section aria-labelledby="kc-badges">
        <h2 id="kc-badges">Badges</h2>
        {earned.length === 0 && <p>Your first badge arrives when you pass Level 1.</p>}
        <ul className={s.shelf}>{LEVELS.map((item) => { const state = levels[item.level - 1]; return <li key={item.level}><Badge level={item.level} size={150} locked={!state.passedAt} /><strong>{item.name}</strong><small>{state.passedAt ? `Earned · best ${state.best ?? '–'}/${state.size}` : state.best !== null ? `Best ${state.best}/${state.size}` : 'Not earned yet'}</small></li>; })}</ul>
      </section>
      <section aria-labelledby="kc-topics">
        <h2 id="kc-topics">Topics</h2>
        <p>{!played.length ? 'Play a round and your topics appear here.' : stats.strongest.length ? `Strongest so far: ${stats.strongest.join(' and ')}.` : 'Not enough answers yet to compare your topics fairly. We wait for five answers on a topic.'}</p>
        {stats.weakest.length > 0 && <div className={s.practise}><p><strong>Worth practising:</strong> {stats.weakest.join(' and ')}</p><button type="button" className={s.stopStart} disabled={busy} onClick={() => practise(stats.weakest)}>Practise up to five</button></div>}
        {played.length > 0 && (
          <ul className={s.topics}>{played.map((item) => (
            <li key={item.category}>
              <div><strong>{item.category}</strong><span>{item.correct} of {item.attempted} correct{item.enough ? ` · ${item.accuracy}%` : ' · early days'}</span><i aria-hidden="true"><b style={{ width: `${item.accuracy}%` }} /></i></div>
              <button type="button" className={s.pill} disabled={busy} onClick={() => practise([item.category])}>Practise<span className="sr-only"> {item.category}</span></button>
            </li>
          ))}</ul>
        )}
      </section>
      <section aria-labelledby="kc-recent">
        <h2 id="kc-recent">Recent rounds</h2>
        {recent.length === 0 ? <p>Finished rounds and their receipts are kept here.</p> : (
          <ul className={s.recent}>{recent.map((item) => <li key={item.id}><button type="button" onClick={() => onOpen({ receipt: item.id })}><span>{modes[item.mode]}{item.mode === 'level' ? ` ${item.level}` : ''}<small>{new Date(item.finishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })}</small></span><strong>{item.score}/{item.total}</strong><span>{item.passed === true ? 'Passed' : item.passed === false ? 'Not yet' : 'Played'} →</span></button></li>)}</ul>
        )}
      </section>
    </div>
  );
}
