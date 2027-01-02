import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { BREAK_EVERY } from '../../utils/knowledge/config.mjs';
import { chooseView, kcGet, kcPost, newRequestId, rememberLevel, useKnowledge, useView } from '../../utils/knowledge/client';
import { useAuth } from '../auth/auth-context';
import Home, { MyKnowledge, PreviewBar } from './Home';
import { Question, Reveal, RoundHead } from './Question';
import { BadgeReveal, Complete, Receipt, Review, ShareSheet, shareCard, useFocus } from './Results';
import Shell from './Shell';
import s from './knowledge.module.css';

const Waiting = ({ error, onRetry, onHome, children = 'One moment…' }) => (
  <div className={s.page}>
    {error ? <div className={s.error} role="alert"><p>{error.message}</p><button type="button" className={s.pill} onClick={onRetry}>Try again</button> <button type="button" className={s.pill} onClick={onHome}>Back to the start</button></div> : <p className={s.wait} role="status">{children}</p>}
  </div>
);

function Pause({ round, onResume, onExit }) {
  const heading = useFocus(`pause-${round.answered}`);
  return (
    <section className={s.play}>
      <RoundHead round={round} position={round.answered} />
      <div className={s.pause}>
        <h1 ref={heading} tabIndex={-1}>Time for a breather?</h1>
        <p>{round.answered} of {round.total} answered. Your place is saved, so you can carry on now or come back another day.</p>
        <button type="button" className={s.cta} onClick={onResume}>Keep going<span aria-hidden="true">→</span></button>
        <button type="button" className={s.textButton} onClick={onExit}>Take a break</button>
      </div>
    </section>
  );
}

// Plays one round from wherever it was left.
export function Round({ id, query, first = null, onDone, onHome }) {
  const [state, setState] = useState({ round: first?.round || null, question: first?.question || null, reveal: null, choice: null, busy: false, error: '', notice: first?.replaced ? 'swapped' : '', failed: null, pause: false });
  const patch = (next) => setState((now) => ({ ...now, ...next }));
  const load = () => kcGet('round', { ...query, id }).then((data) => {
    if (data.round.status === 'finished') { onDone(id); return; }
    patch({ round: data.round, question: data.question, reveal: null, choice: null, busy: false, error: '', failed: null, notice: data.replaced ? 'swapped' : '', pause: false });
  }).catch((error) => patch({ failed: error, busy: false }));
  const begin = useRef(load);
  const ready = Boolean(first?.question);
  useEffect(() => { if (!ready) begin.current(); }, [ready]);

  const send = async (choice) => {
    const { round, question } = state;
    patch({ choice, busy: true, error: '' });
    try {
      const data = await kcPost('answer', { ...query, id: round.id, position: question.position, v: question.v, choice });
      patch({ round: data.round, reveal: data.reveal, choice: data.reveal.choice, busy: false });
    } catch (error) {
      if (['replaced', 'interrupted', 'order'].includes(error.code)) { await load(); return; }
      patch({ busy: false, error: error.message });
    }
  };
  const next = async () => {
    if (state.round.status === 'finished') { onDone(id); return; }
    if (state.round.total > 20 && state.round.answered % BREAK_EVERY === 0 && !state.pause) { patch({ pause: true }); return; }
    patch({ busy: true, error: '' });
    try {
      const data = await kcGet('round', { ...query, id });
      patch({ round: data.round, question: data.question, reveal: null, choice: null, busy: false, pause: false, notice: data.replaced ? 'swapped' : '' });
    } catch (error) { patch({ busy: false, pause: false, error: error.message }); }
  };

  const { round, question, reveal, failed } = state;
  if (failed) return <Waiting error={failed} onRetry={() => { patch({ failed: null }); load(); }} onHome={onHome} />;
  if (!round) return <Waiting>Opening your round…</Waiting>;
  if (round.status === 'interrupted') {
    return <div className={s.page}><h1 className={s.big}>This round has stopped</h1><p>One of its questions was withdrawn by our team and there was no replacement on the same topic. Everything you had already earned is safe.</p><button type="button" className={s.cta} onClick={onHome}>Back to my levels</button></div>;
  }
  if (state.pause) return <Pause round={round} onResume={next} onExit={onHome} />;
  if (reveal) return <Reveal round={round} question={question} reveal={reveal} onNext={next} busy={state.busy} error={state.error} nextLabel={round.status === 'finished' ? 'Print my receipt' : 'Next question'} />;
  if (!question) return <Waiting>Opening your round…</Waiting>;
  return (
    <>
      {state.notice && <p className={s.note} role="status">That question was withdrawn by our team, so here is a different one on the same topic.</p>}
      <Question round={round} question={question} choice={state.choice} busy={state.busy || Boolean(state.choice && !state.error)} error={state.error} onChoose={send} onRetry={() => send(state.choice)} />
    </>
  );
}

function ReceiptScreen({ id, query, summary, onStart, onOpen, onReload }) {
  const { data: slip, error, reload } = useKnowledge('receipt', { ...query, id });
  const [sharing, setSharing] = useState(false);
  const card = useMemo(() => (slip ? shareCard(slip) : null), [slip]);
  const loaded = Boolean(slip);
  const refresh = useRef(onReload);
  useEffect(() => { if (loaded) refresh.current(); }, [loaded]);
  if (!slip) return <Waiting error={error} onRetry={reload} onHome={() => onOpen({})}>Printing your receipt…</Waiting>;
  const level = slip.mode === 'level' ? slip.level : null;
  const again = level && summary?.levels[level - 1]?.playable;
  return (
    <>
      <Receipt slip={slip} onShare={() => setSharing(true)}>
        {slip.complete ? <button type="button" className={s.ctaWhite} onClick={() => onOpen({ screen: 'complete' })}>Claim my certificate<span aria-hidden="true">→</span></button>
          : slip.badge?.isNew ? <button type="button" className={s.ctaWhite} onClick={() => onOpen({ badge: id })}>See my badge<span aria-hidden="true">→</span></button>
            : slip.unlocked ? <button type="button" className={s.ctaWhite} onClick={() => onStart({ mode: 'level', level: slip.unlocked })}>Continue to Level {slip.unlocked}<span aria-hidden="true">→</span></button>
              : level && !slip.passed && again ? <button type="button" className={s.ctaWhite} onClick={() => onStart({ mode: 'level', level })}>Try Level {level} again<span aria-hidden="true">→</span></button>
                : <button type="button" className={s.ctaWhite} onClick={() => onOpen({})}>Continue<span aria-hidden="true">→</span></button>}
        <div className={s.quietRow}>
          <button type="button" className={s.quiet} onClick={() => onOpen({ review: id })}>Review my answers</button>
          {!slip.draft && <button type="button" className={s.quiet} onClick={() => (slip.revisit ? onStart({ mode: 'practice', categories: [slip.revisit] }) : onOpen({ screen: 'knowledge' }))}>Practise</button>}
          {level && slip.passed && again && <button type="button" className={s.quiet} onClick={() => onStart({ mode: 'level', level })}>Play again</button>}
        </div>
      </Receipt>
      {sharing && <ShareSheet card={card} friend={level ? () => kcPost('friend-link', { ...query, id }) : null} onClose={() => setSharing(false)} />}
    </>
  );
}

function BadgeScreen({ id, query, summary, onStart, onOpen }) {
  const { data: slip, error, reload } = useKnowledge('receipt', { ...query, id });
  const [sharing, setSharing] = useState(false);
  const card = useMemo(() => (slip ? shareCard(slip, true) : null), [slip]);
  if (!slip?.badge) return <Waiting error={error} onRetry={reload} onHome={() => onOpen({})}>Polishing your badge…</Waiting>;
  return (
    <>
      <BadgeReveal level={slip.badge.level} unlocked={slip.unlocked} needsAccount={slip.needsAccount} passed={summary?.levels.filter((item) => item.passedAt).map((item) => item.level) || []}
        onStart={() => (slip.unlocked ? onStart({ mode: 'level', level: slip.unlocked }) : onOpen({}))} onHome={() => onOpen({})} onShare={() => setSharing(true)} />
      {sharing && <ShareSheet card={card} onClose={() => setSharing(false)} />}
    </>
  );
}

function ReviewScreen({ id, query, onOpen }) {
  const { data, error, reload } = useKnowledge('review', { ...query, id });
  return data ? <Review data={data} onBack={() => onOpen({ receipt: id })} /> : <Waiting error={error} onRetry={reload} onHome={() => onOpen({})} />;
}

const completeCard = { score: 45, total: 50, level: 10, levelName: 'Unboxed', badge: true, sample: true };
function CompleteScreen({ summary, query, name, onReload, onOpen }) {
  const [sharing, setSharing] = useState(false);
  if (!summary) return <Waiting />;
  if (!summary.complete) return <div className={s.page}><h1 className={s.big}>Your certificate is waiting</h1><p>Pass all ten levels to unlock it.</p><button type="button" className={s.cta} onClick={() => onOpen({})}>Back to my levels</button></div>;
  return <><Complete award={summary.certificate} query={query} suggestedName={name} onIssued={onReload} onShare={() => setSharing(true)} onHome={() => onOpen({})} />{sharing && <ShareSheet card={completeCard} onClose={() => setSharing(false)} />}</>;
}

// The whole experience on one page. Each screen has its own address, so the
// phone’s back button and a refresh both do what people expect.
export default function Challenge() {
  const router = useRouter();
  const { user } = useAuth();
  const current = useView();
  const query = useMemo(() => ({ bank: current.bank, view: current.view }), [current.bank, current.view]);
  const { data: access } = useKnowledge('access', { who: user?.id ? 'in' : 'out' });
  const { data: summary, error, reload } = useKnowledge(current.bank === 'draft' ? null : 'summary', query);
  const [opened, setOpened] = useState(null);
  const [starting, setStarting] = useState({ busy: false, error: '' });
  const level = summary?.complete ? 10 : summary?.currentLevel;
  const started = Boolean(summary?.started);
  useEffect(() => { if (level) rememberLevel(level, started); }, [level, started]);

  const at = (key) => (router.isReady && typeof router.query[key] === 'string' ? router.query[key] : '');
  const open = (next) => router.push({ pathname: router.pathname, query: next }, undefined, { shallow: true });
  const start = async (what) => {
    if (starting.busy) return;
    setStarting({ busy: true, error: '' });
    try {
      const data = await kcPost('start', { ...query, ...what, requestId: newRequestId() });
      setOpened(data);
      await open(data.round.status === 'finished' ? { receipt: data.round.id } : { round: data.round.id });
      setStarting({ busy: false, error: '' });
    } catch (problem) {
      setStarting({ busy: false, error: problem.message });
      if (router.asPath.includes('?')) await open(at('screen') === 'knowledge' ? { screen: 'knowledge' } : {});
      else window.scrollTo({ top: 0 });
    }
  };
  const home = () => { reload(); open({}); };
  const registered = () => { chooseView({ ...current, view: 'member' }); window.scrollTo({ top: 0 }); };

  const banner = <PreviewBar current={current} access={access} />;
  const shared = { query, summary, onStart: start, onOpen: open, onReload: reload };
  let tone = 'white';
  let title = '';
  let body;
  let exit = null;
  if (at('round')) {
    title = 'Playing'; exit = home;
    body = <Round key={`${at('round')}-${current.bank}-${current.view}`} id={at('round')} query={query} first={opened?.round.id === at('round') ? opened : null} onDone={(id) => { setOpened(null); router.replace({ pathname: router.pathname, query: { receipt: id } }, undefined, { shallow: true }); }} onHome={home} />;
  } else if (at('receipt')) { tone = 'blue'; title = 'Your receipt'; body = <ReceiptScreen key={at('receipt')} id={at('receipt')} {...shared} />; }
  else if (at('badge')) { title = 'Your badge'; body = <BadgeScreen id={at('badge')} {...shared} />; }
  else if (at('review')) { title = 'Review my answers'; body = <ReviewScreen id={at('review')} {...shared} />; }
  else if (at('screen') === 'complete') { tone = 'blue'; title = 'You did it!'; body = <CompleteScreen {...shared} name={current.bank === 'approved' ? user?.name || '' : ''} />; }
  else if (at('screen') === 'knowledge') { title = 'My Knowledge'; body = summary ? <MyKnowledge summary={summary} busy={starting.busy} error={starting.error} onStart={start} onOpen={open} /> : <Waiting error={error} onRetry={reload} onHome={home} />; }
  else {
    tone = current.bank === 'draft' ? 'white' : 'blue';
    body = <Home summary={summary} error={error} query={query} current={current} busy={starting.busy} startError={starting.error} onStart={start} onOpen={open} onRetry={reload} onRegistered={registered} />;
  }
  return <Shell tone={tone} title={title} banner={banner} onExit={exit}>{body}</Shell>;
}
