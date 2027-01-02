import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Shell from '../../components/knowledge/Shell';
import { Badge, Opening, Picture, Product } from '../../components/knowledge/Art';
import { Facts, Question, Reveal } from '../../components/knowledge/Question';
import { BadgeReveal, Complete, Receipt, ShareSheet, shareCard } from '../../components/knowledge/Results';
import { VISUALS } from '../../utils/knowledge/config.mjs';
import { PRODUCTS, PRODUCT_KEYS } from '../../utils/knowledge/products.mjs';
import { sampleDesigns, sampleProducts, sampleReceipts } from '../../utils/knowledge/samples';
import { previewOnly } from '../../utils/knowledge/preview-page';
import s from '../../components/knowledge/knowledge.module.css';

export const getStaticProps = () => previewOnly();

const cards = {
  pass: shareCard(sampleReceipts['receipt-pass']), retry: shareCard(sampleReceipts['receipt-retry']), badge: shareCard(sampleReceipts['receipt-pass'], true),
  complete: { score: 45, total: 50, level: 10, levelName: 'Unboxed', badge: true, sample: true },
};
const samples = [
  ['receipt-pass', 'Passing receipt', '9 out of 10 at Level 1'], ['receipt-retry', 'Retry receipt', '7 out of 10 at Level 1'], ['badge', 'Badge reveal', 'Level 1 passed, Level 2 unlocked'],
  ['complete', 'You did it! and the certificate', 'With a sample PDF to download'], ['designs', 'The six question designs', 'Try each one, before and after answering'], ['matched', 'Products matched to questions', 'The picture is chosen from the wording'],
  ['products', 'The product library', 'Open and close every product'],
];

function Design({ item, answered }) {
  const [choice, setChoice] = useState(answered === 'right' ? item.reveal.key : answered ? 'ABCD'.replace(item.reveal.key, '')[0] : null);
  const round = { mode: 'level', level: 1, total: 10, answered: choice ? 3 : 2 };
  return choice ? <Reveal round={round} question={item.question} reveal={{ ...item.reveal, choice, correct: choice === item.reveal.key }} onNext={() => setChoice(null)} nextLabel="Try it again" />
    : <Question round={round} question={item.question} choice={null} busy={false} onChoose={setChoice} />;
}

const panels = [
  ['Nutrition label', [['Per 100 g', ''], ['Energy', '1500 kJ'], ['Fat', '6 g'], ['of which saturates', '1 g'], ['Salt', '0.5 g']], 2],
  ['Ingredient label', [['Ingredients', ''], ['', 'Oats'], ['', 'Honey'], ['', 'Salt']], 1],
];
function Tile({ name, detail, all, closed, opened, wide = false }) {
  const [own, setOwn] = useState(null);
  const open = own ?? all;
  return <li className={wide ? s.isWideTile : undefined}>{open ? opened : closed}<span><strong>{name}</strong><small>{detail}</small></span><button type="button" className={s.pill} onClick={() => setOwn(!open)}>{open ? 'Close' : 'Open'}<span className="sr-only"> {name}</span></button></li>;
}
// Every product, closed and opened, without playing a round.
function Library({ opened }) {
  const [all, setAll] = useState({ open: opened, turn: 0 });
  return (
    <div className={s.page}>
      <h1 className={s.big}>The product library</h1>
      <p>Each one can be used by any number of questions. The name in grey is what to type in an optional asset_key column. Words and figures are never part of a picture.</p>
      <div className={s.libraryBar}><button type="button" className={s.pill} onClick={() => setAll({ open: true, turn: all.turn + 1 })}>Open all</button><button type="button" className={s.pill} onClick={() => setAll({ open: false, turn: all.turn + 1 })}>Close all</button></div>
      <ul className={s.library} key={all.turn}>
        {PRODUCT_KEYS.map((key) => <Tile key={key} name={PRODUCTS[key].name} detail={key} all={all.open} wide={['pack', 'fruit', 'vegetables'].includes(key)} closed={<Product kind={key} eager={false} />} opened={<Opening kind={key} eager={false} />} />)}
        {panels.map(([name, facts, lit]) => <Tile key={name} name={name} detail="live text, drawn by the page" all={all.open} closed={<Facts facts={facts} />} opened={<Facts facts={facts} lit={lit} />} />)}
      </ul>
    </div>
  );
}

const never = () => () => {};

// Shortcuts to the finished screens. Everything here is made up, and nothing
// on this page can change a score, a level or an award.
export default function ReviewSamples() {
  const router = useRouter();
  const [sharing, setSharing] = useState(null);
  // The page is built without its query, so the first paint has to wait too.
  const ready = useSyncExternalStore(never, () => true, () => false) && router.isReady;
  const show = ready ? router.query.show : undefined;
  const set = show === 'matched' ? sampleProducts : sampleDesigns;
  const design = set[Number(router.query.design) || 0] || set[0];
  const answered = ['right', 'wrong'].includes(router.query.answer) ? router.query.answer : null;
  const open = (query) => router.push({ pathname: router.pathname, query }, undefined, { shallow: true });
  const banner = <div className={s.sampleBar}><strong>SAMPLE • PREVIEW</strong><span>{show ? <Link href="/knowledge-challenge/review">All samples</Link> : 'Nothing here changes a score'}</span></div>;
  let body;
  let tone = 'white';
  if (sampleReceipts[show]) {
    const slip = sampleReceipts[show];
    tone = 'blue';
    body = (
      <Receipt slip={slip} onShare={() => setSharing(slip.passed ? cards.pass : cards.retry)}>
        <button type="button" className={s.ctaWhite} onClick={() => open(slip.passed ? { show: 'badge' } : { show: 'receipt-pass' })}>{slip.passed ? 'See my badge' : 'See a passing receipt'}<span aria-hidden="true">→</span></button>
      </Receipt>
    );
  } else if (show === 'badge') body = <BadgeReveal level={1} unlocked={2} onStart={() => router.push('/knowledge-challenge')} onHome={() => open({})} onShare={() => setSharing(cards.badge)} />;
  else if (show === 'complete') { tone = 'blue'; body = <Complete sampleOnly award={null} onShare={() => setSharing(cards.complete)} />; }
  else if (show === 'products') body = <Library opened={router.query.open === 'all'} />;
  else if (show === 'designs' || show === 'matched') {
    body = (
      <>
        <nav className={s.designNav} aria-label="Question designs">{set.map((item, index) => <button type="button" key={index} className={s.pill} aria-pressed={item === design} onClick={() => open({ show, design: index })}>{show === 'matched' ? PRODUCTS[item.question.visual.asset].name : VISUALS[item.question.v]}</button>)}</nav>
        <Design key={`${show}-${set.indexOf(design)}-${answered}`} item={design} answered={answered} />
      </>
    );
  } else {
    body = (
      <div className={s.page}>
        <h1 className={s.big}>See the finished screens</h1>
        <p>Jump straight to each result without playing ten levels. All names, scores and products are made up.</p>
        <ul className={s.sampleList}>{samples.map(([key, name, detail], index) => <li key={key}><Link href={`/knowledge-challenge/review?show=${key}`}>{key === 'complete' ? <Picture name="rosette" width={80} height={101} /> : ['designs', 'matched', 'products'].includes(key) ? <span className={s.sampleShot}><Product kind={{ designs: 'bar', matched: 'yoghurt', products: 'cereal_box' }[key]} eager={false} /></span> : <Badge level={index + 1} size={80} />}<span><strong>{name}</strong>{detail}</span><span aria-hidden="true">→</span></Link></li>)}</ul>
        <p><Link className={s.cta} href="/knowledge-challenge">Play the demo<span aria-hidden="true">→</span></Link></p>
      </div>
    );
  }
  return <Shell tone={tone} title="Samples" banner={banner}>{ready ? body : <p className={s.wait} role="status">One moment…</p>}{sharing && <ShareSheet card={sharing} onClose={() => setSharing(null)} />}</Shell>;
}
