import { useEffect, useRef, useState } from 'react';
import { NEUTRAL, asksServings, litFact, portions } from '../../utils/knowledge/products.mjs';
import { Opening, Product, TopicIcon, preloadOpened } from './Art';
import { cx } from './Shell';
import s from './knowledge.module.css';

const LETTERS = ['A', 'B', 'C', 'D'];

export function Progress({ round, position }) {
  return (
    <div className={s.progress} role="progressbar" aria-label="Round progress" aria-valuemin={0} aria-valuemax={round.total} aria-valuenow={round.answered} aria-valuetext={`Question ${position} of ${round.total}`}>
      {Array.from({ length: round.total }, (_, index) => <span key={index} className={cx(index < round.answered && s.isDone, index === position - 1 && s.isNow)} />)}
    </div>
  );
}

function Options({ question, choice, busy, onChoose, inPack = false }) {
  return (
    <ol className={cx(s.options, inPack && s.optionsInPack)} aria-label={inPack ? `${listTitle(question.options)}. Choose one.` : 'Choose an answer'}>
      {LETTERS.map((letter) => (
        <li key={letter}>
          <button type="button" className={cx(s.option, choice === letter && s.isChosen)} aria-disabled={busy || undefined} aria-pressed={choice === letter} onClick={() => { if (!busy) onChoose(letter); }}>
            <span className={s.letter}>{letter}</span><span>{question.options[letter]}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// A printed panel: nutrition figures, ingredients or small print. The words
// are always live text from the question. `lit` marks one line after an answer.
export const Facts = ({ facts, lit = -1 }) => (
  <dl className={s.facts}>{facts.map(([name, value], index) => <div key={index} className={cx(!value && s.isHeading, index === lit && s.isLit)}>{name && <dt>{name}</dt>}{value && <dd>{value}</dd>}{index === lit && <span className="sr-only"> (the line to look at)</span>}</div>)}</dl>
);

function TurnPack({ visual }) {
  const [back, setBack] = useState(false);
  return (
    <div className={s.turn}>
      <div className={cx(s.turnCard, back && s.isTurned)}>
        <div className={s.turnFront} aria-hidden={back}><Product kind={visual.asset} /></div>
        <div className={s.turnBack} aria-hidden={!back}><Facts facts={visual.facts} /></div>
      </div>
      <button type="button" className={s.pill} aria-pressed={back} onClick={() => setBack(!back)}>{back ? 'Show the front' : 'Turn the pack around'}</button>
    </div>
  );
}

// Counts out servings without ever saying how many the pack holds: the limit
// is the same for every question and nothing is added up before an answer.
const MOST = 20;
function Portion({ visual }) {
  const [count, setCount] = useState(1);
  const sizes = portions(visual.facts);
  if (!sizes) return <div className={s.single}><Product kind={visual.asset} /><Facts facts={visual.facts} /></div>;
  return (
    <div className={s.portion}>
      <Product kind={visual.asset} />
      <div>
        <dl className={s.portionFacts}><div><dt>Whole pack</dt><dd>{sizes.pack}</dd></div><div><dt>One serving</dt><dd>{sizes.serving}</dd></div></dl>
        <div className={s.stepper} role="group" aria-label="Try some servings">
          <button type="button" aria-label="One serving fewer" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button>
          <output aria-live="polite"><strong>{count} × {sizes.serving}</strong></output>
          <button type="button" aria-label="One serving more" disabled={count >= MOST} onClick={() => setCount(count + 1)}>+</button>
        </div>
        <div className={s.tiles} aria-hidden="true">{Array.from({ length: count }, (_, index) => <span key={index} />)}</div>
      </div>
    </div>
  );
}

// After an answer: the whole pack, shared out.
function Servings({ sizes }) {
  if (!sizes?.count) return null;
  return (
    <div className={s.servings}>
      {sizes.count <= 24 && <div className={s.tiles} aria-hidden="true">{Array.from({ length: sizes.count }, (_, index) => <span key={index} />)}</div>}
      <p>{sizes.pack} {sizes.whole ? 'is' : 'holds'} <strong>{sizes.count} {sizes.whole ? '' : 'full '}{sizes.count === 1 ? 'serving' : 'servings'}</strong> of {sizes.serving}</p>
    </div>
  );
}

const needsFacts = ['turn_pack', 'compare_products', 'portion', 'claim'];
const designOf = (visual) => (needsFacts.includes(visual.type) && !visual.facts?.length ? 'open_wrapper' : visual.type);
// Both sides of a comparison get the same size, angle and light.
const sides = (visual) => visual.facts.slice(0, 2).map(([name, value], index) => ({ name, value, kind: visual.pair?.[index] || visual.asset }));

export function Visual({ question }) {
  const { visual } = question;
  const type = designOf(visual);
  if (type === 'compare_products') return <div className={s.compare}>{sides(visual).map((side, index) => <div key={index}><Product kind={side.kind} /><p><strong>{side.name}</strong>{side.value}</p></div>)}</div>;
  if (type === 'turn_pack') return <TurnPack visual={visual} />;
  if (type === 'portion') return <Portion visual={visual} />;
  if (type === 'claim') {
    const shown = visual.asset !== NEUTRAL;
    return (
      <div className={cx(s.claimRow, shown && s.hasProduct)}>
        {shown && <Product kind={visual.asset} />}
        <figure className={s.claim}><figcaption>{visual.facts[0][0] || 'The claim'}</figcaption><blockquote>“{visual.facts[0][1]}”</blockquote><p>Fact or fiction?</p></figure>
      </div>
    );
  }
  return <div className={cx(s.single, visual.asset === NEUTRAL && s.isWide)}><Product kind={visual.asset} /></div>;
}

// A list is headed “Ingredients” only when the choices could be ingredients.
const listTitle = (options) => (Object.values(options).every((text) => text.trim().split(/\s+/).length <= 3) ? 'Ingredients' : 'On the label');

// One question. Choosing an answer locks it straight away; the mark comes
// from the server.
// A message under the answers can start below the fold on a small phone.
const intoView = (node) => node?.scrollIntoView({ block: 'nearest' });

export function Question({ round, question, busy, choice, error, onChoose, onRetry }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [question.v]);
  const { asset, pair } = question.visual;
  useEffect(() => { (pair || [asset]).forEach(preloadOpened); }, [asset, pair]);
  const spot = question.visual.type === 'spot_ingredient';
  const choose = <Options question={question} choice={choice} busy={busy} onChoose={onChoose} inPack={spot} />;
  return (
    <section className={s.play} aria-labelledby="kc-question">
      <RoundHead round={round} position={question.position} />
      <div className={s.playGrid}>
        <div className={s.ask}>
          <p className={s.category}><TopicIcon category={question.category} size={20} />{question.category}</p>
          <h1 id="kc-question" ref={heading} tabIndex={-1} className={cx(s.question, question.question.length > 150 && s.isLong)}>{question.question}</h1>
        </div>
        <div className={s.visual}>
          {spot ? <>{asset !== NEUTRAL && <div className={s.labelPack}><Product kind={asset} /></div>}<div className={s.label}><p>{listTitle(question.options)}<small>Tap the one you choose</small></p>{choose}</div></> : <Visual question={question} key={question.v} />}
        </div>
        <div className={s.answers}>
          {!spot && choose}
          {error && <div className={s.error} role="alert" ref={intoView}><p>{error}</p>{choice && <button type="button" className={s.pill} onClick={onRetry}>Send my answer again</button>}</div>}
          <p className={s.waiting} role="status">{busy && !error ? 'Checking your answer…' : ''}</p>
        </div>
      </div>
    </section>
  );
}

export function RoundHead({ round, position }) {
  const name = { daily: 'The Daily Unbox', practice: 'Practice', friend: 'Friend challenge', draft: round.batch ? `Batch ${round.batch}` : `Level ${round.level} draft` }[round.mode] || `Level ${round.level}`;
  return <div className={s.roundHead}><div><strong>{name}</strong><span>{position} of {round.total}</span></div><Progress round={round} position={position} /></div>;
}

export function Evidence({ reveal }) {
  return (
    <>
      {reveal.didYouKnow && <details className={s.more}><summary>Did you know?</summary><p>{reveal.didYouKnow}</p></details>}
      {reveal.links.length > 0 && (
        <details className={s.more}><summary>Explore the evidence</summary>
          {reveal.evidenceType && <p>Evidence type: {reveal.evidenceType}</p>}
          <ul>{reveal.links.map((link) => <li key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.host}<span className="sr-only"> (opens in a new tab)</span> ↗</a></li>)}</ul>
        </details>
      )}
    </>
  );
}

const Answer = ({ text, className }) => <p className={className}><span className="sr-only">The answer is </span><mark>{text}</mark></p>;

// The same product as the question, opened. Long answers go in a panel
// underneath so they can always be read in full.
function Opened({ question, reveal }) {
  const { visual } = question;
  const type = designOf(visual);
  const { answer } = reveal;
  const neutral = visual.asset === NEUTRAL;
  const long = answer.length > (neutral ? 56 : 46);
  const below = long && <Answer text={answer} className={s.longAnswer} />;
  if (type === 'compare_products') {
    return (
      <>
        <Answer text={answer} className={cx(s.longAnswer, s.above)} />
        <div className={s.compare}>{sides(visual).map((side, index) => <div key={index}><Opening kind={side.kind} /><p className={cx(side.name.toLowerCase() === answer.toLowerCase() && s.isLit)}><strong>{side.name}</strong>{side.value}</p></div>)}</div>
      </>
    );
  }
  if (type === 'spot_ingredient') {
    const list = <ul className={s.litList} aria-label={listTitle(question.options)}>{LETTERS.map((letter) => <li key={letter} className={cx(letter === reveal.key && s.isLit)}>{question.options[letter]}{letter === reveal.key && <span className="sr-only"> (the answer)</span>}</li>)}</ul>;
    if (!neutral) return <div className={s.opened}><Opening kind={visual.asset} />{list}</div>;
  }
  const extra = type === 'portion' ? asksServings(question.question) && <Servings sizes={portions(visual.facts)} /> : type === 'turn_pack' ? <Facts facts={visual.facts} lit={litFact(visual.facts, reveal)} /> : null;
  return (
    <>
      {neutral
        ? <div className={s.neutral}><Opening kind={visual.asset}>{!long && <Answer text={answer} className={cx(s.inside, answer.length > 32 ? s.isSmall : answer.length > 18 && s.isMedium)} />}</Opening></div>
        : <div className={cx(s.opened, long && s.isAlone)}><Opening kind={visual.asset} />{!long && <Answer text={answer} className={cx(s.beside, answer.length > 16 && s.isMedium)} />}</div>}
      {below}
      {extra && <div className={s.extra}>{extra}</div>}
    </>
  );
}

export function Reveal({ round, question, reveal, onNext, nextLabel, busy = false, error = '' }) {
  const heading = useRef(null);
  useEffect(() => { window.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }); }, [reveal.position]);
  return (
    <section className={s.play} aria-labelledby="kc-result">
      <RoundHead round={round} position={reveal.position} />
      <div className={cx(s.playGrid, s.revealGrid)}>
        <div className={s.ask}>
          <h1 id="kc-result" ref={heading} tabIndex={-1} className={cx(s.result, reveal.correct && s.isRight)}>{reveal.correct ? 'You spotted it!' : 'A good one to know'}</h1>
          <p className={s.asked}>{question.question}</p>
        </div>
        <div className={s.visual}>
          <Opened question={question} reveal={reveal} />
        </div>
        <div className={s.answers}>
          <ul className={s.verdict}>
            {!reveal.correct && <li className={s.wasWrong}><span className={s.letter}>{reveal.choice}</span><span><small>You chose</small>{question.options[reveal.choice]}</span></li>}
            <li className={s.wasRight}><span className={s.letter}>{reveal.key}</span><span><small>{reveal.correct ? 'You chose, and it’s right' : 'Correct answer'}</small>{reveal.answer}</span></li>
          </ul>
          <h2 className={s.unbox}>Let’s Unbox It</h2>
          <p className={s.explain}>{reveal.explanation}</p>
          <Evidence reveal={reveal} />
          {error && <p className={s.error} role="alert">{error}</p>}
          <div className={s.nextBar}><button type="button" className={s.cta} onClick={onNext} disabled={busy}>{busy ? 'One moment…' : nextLabel}<span aria-hidden="true">→</span></button></div>
        </div>
      </div>
    </section>
  );
}
