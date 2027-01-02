import { useEffect, useRef, useState } from 'react';
import { BrandImage } from '../BrandLogo';
import { LEVELS, levelName, ukLongDate } from '../../utils/knowledge/config.mjs';
import { kcFile, kcPost, saveBlob } from '../../utils/knowledge/client';
import { receiptImage, receiptLines, shareImage } from '../../utils/knowledge/images';
import { Badge, Barcode, Picture } from './Art';
import { Evidence } from './Question';
import { cx } from './Shell';
import s from './knowledge.module.css';

export function useFocus(key) {
  const ref = useRef(null);
  useEffect(() => { window.scrollTo({ top: 0 }); ref.current?.focus({ preventScroll: true }); }, [key]);
  return ref;
}

// A small button that runs something and says if it did not work.
function Action({ children, onRun, className = s.quiet, doing = 'One moment…' }) {
  const [state, setState] = useState({ busy: false, error: '' });
  const run = async () => {
    setState({ busy: true, error: '' });
    try { await onRun(); setState({ busy: false, error: '' }); } catch (error) { setState({ busy: false, error: error.message || 'That did not work. Please try again.' }); }
  };
  return <><button type="button" className={className} disabled={state.busy} onClick={run}>{state.busy ? doing : children}</button>{state.error && <span className={s.actionError} role="alert">{state.error}</span>}</>;
}

export function Receipt({ slip, onShare, children }) {
  const heading = useFocus(slip.id);
  const { rows, notes, stamp } = receiptLines(slip);
  return (
    <section className={s.receiptScreen} aria-labelledby="kc-receipt">
      <h1 id="kc-receipt" ref={heading} tabIndex={-1}>Your receipt</h1>
      <div className={s.printer}>
        <div className={s.slot} aria-hidden="true" />
        <div className={s.paperWindow}>
          <article className={s.paper} aria-label="Receipt">
            <BrandImage alt="Unboxed Together" className={s.paperLogo} sizes="110px" />
            <h2>The Knowledge Challenge</h2>
            <p className={s.stamp}>{stamp}</p>
            <dl className={s.paperRows}>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <p className={s.score}><span className="sr-only">Score: {slip.score} out of {slip.total}</span><span aria-hidden="true">{slip.score}<i>/</i>{slip.total}</span></p>
            <p className={s.headline}>{slip.headline}</p>
            <dl className={s.paperNotes}>{notes.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <Barcode className={s.paperBarcode} />
            <p className={s.paperFoot}>unboxedtogether.com</p>
          </article>
        </div>
      </div>
      <div className={s.receiptActions}>
        {children}
        <div className={s.quietRow}>
          {slip.canShare && <button type="button" className={s.quiet} onClick={onShare}>Share my score</button>}
          {slip.canShare && <Action onRun={async () => saveBlob(await receiptImage(slip), 'knowledge-challenge-receipt.png')} doing="Drawing…">Download receipt</Action>}
        </div>
      </div>
    </section>
  );
}

// The badge belongs to the level just passed. What it unlocks is the next one.
export function BadgeReveal({ level, unlocked = null, passed = [], needsAccount = false, onStart, onHome, onShare }) {
  const heading = useFocus(`badge-${level}`);
  const from = Math.max(1, Math.min(level, 8));
  return (
    <section className={s.badgeScreen} aria-labelledby="kc-badge">
      <h1 id="kc-badge" ref={heading} tabIndex={-1}>{unlocked ? `Level ${unlocked} unlocked` : `Level ${level} passed`}</h1>
      <div className={s.medal}><Badge level={level} /></div>
      <p className={s.badgeLabel}>Badge earned</p>
      <p className={s.badgeName}>{levelName(level)}</p>
      <ol className={s.steps} aria-label="Your progress">
        {LEVELS.slice(from - 1, from + 2).map((item) => {
          const done = passed.includes(item.level) || item.level === level;
          return <li key={item.level} className={cx(done && s.isDone, item.level === unlocked && s.isNext)}><span aria-hidden="true">{done ? '✓' : item.level}</span><div><strong>{item.name}</strong><small>Level {item.level} · {done ? 'Badge earned' : item.level === unlocked ? 'Unlocked' : 'To come'}</small></div></li>;
        })}
      </ol>
      {!unlocked && !needsAccount && level < 10 && <p className={s.note}>Level {level + 1} is still being written. Your badge is saved and waiting.</p>}
      <button type="button" className={s.cta} onClick={unlocked || needsAccount ? onStart : onHome}>{unlocked ? `Start Level ${unlocked}` : needsAccount ? 'Keep going' : 'Back to my levels'}<span aria-hidden="true">→</span></button>
      <button type="button" className={s.textButton} onClick={onShare}>Share my badge</button>
    </section>
  );
}

export function Review({ data, onBack }) {
  const heading = useFocus(data.round.id);
  return (
    <section className={s.page} aria-labelledby="kc-review">
      <button type="button" className={s.textButton} onClick={onBack}>← Back to my receipt</button>
      <h1 id="kc-review" ref={heading} tabIndex={-1}>Review my answers</h1>
      <ol className={s.reviewList}>
        {data.items.map((item) => (
          <li key={item.position} className={cx(item.correct && s.isRight)}>
            <p className={s.category}>{item.position}. {item.category} · {item.correct ? 'Correct' : 'Missed'}</p>
            <h2>{item.question}</h2>
            {!item.correct && <p className={s.reviewWrong}><strong>You chose {item.choice}:</strong> {item.options[item.choice]}</p>}
            <p className={s.reviewRight}><strong>{item.correct ? 'You chose' : 'Correct answer'} {item.key}:</strong> {item.answer}</p>
            <p>{item.explanation}</p>
            <Evidence reveal={item} />
          </li>
        ))}
      </ol>
      <button type="button" className={s.cta} onClick={onBack}>Back to my receipt</button>
    </section>
  );
}

// ---- Certificate -----------------------------------------------------------

export function Certificate({ name, completedAt, number, sample }) {
  return (
    <article className={s.certificate} aria-label={`Certificate of Achievement${sample ? ', sample' : ''}`}>
      <div className={s.certFrame}>
        {sample && <p className={s.certSample}>SAMPLE • PREVIEW</p>}
        <BrandImage alt="Unboxed Together" className={s.certLogo} sizes="90px" />
        <p className={s.certBrand}>The Knowledge Challenge</p>
        <h2>Certificate of Achievement</h2>
        <p>Presented to</p>
        <p className={cx(s.certName, name.length > 26 && s.isLong)}>{name}</p>
        <p className={s.certFor}>For completing all 10 levels</p>
        <Picture name="rosette" width={640} height={810} className={s.rosette} />
        <dl><div><dt>Completed</dt><dd>{ukLongDate(completedAt)}</dd></div><div><dt>Achievement number</dt><dd>{number}</dd></div></dl>
        <p className={s.certSmall}>This recognises completion of an educational challenge. It is not an accredited, clinical or professional qualification.</p>
      </div>
      <span className={s.certCorner} aria-hidden="true" />
    </article>
  );
}

// Prints the real PDF. Phones that cannot print a hidden page open it instead.
async function printPdf(load) {
  const url = URL.createObjectURL(await load());
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch) { window.location.assign(url); return; }
  const frame = Object.assign(document.createElement('iframe'), { src: url, title: 'Certificate to print' });
  frame.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;border:0;right:0;bottom:0';
  frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { window.open(url, '_blank', 'noopener'); } };
  document.body.appendChild(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120000);
}

// `award` is the saved certificate, or null before the name is confirmed.
// `sampleOnly` shows the finished screen without any record behind it.
export function Complete({ award, query, sampleOnly = false, suggestedName = '', onIssued, onShare, onHome }) {
  const heading = useFocus('complete');
  const [name, setName] = useState(suggestedName);
  const [state, setState] = useState({ busy: false, error: '' });
  const shown = sampleOnly ? { name: name.trim() || 'Alex Example', completedAt: '2027-01-31T12:00:00Z', number: 'DEMO-2027-SAMPLE01', sample: true } : award;
  const load = () => (sampleOnly ? kcFile('sample-certificate', { name: shown.name }) : kcFile('certificate', query));
  const confirm = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: '' });
    try { onIssued(await kcPost('certificate', { ...query, name })); } catch (error) { setState({ busy: false, error: error.message }); }
  };
  return (
    <section className={s.complete} aria-labelledby="kc-complete">
      <h1 id="kc-complete" ref={heading} tabIndex={-1}>You did it!</h1>
      <p>All 10 levels complete. You are officially Unboxed.</p>
      {(sampleOnly || !award) && (
        <form className={s.nameForm} onSubmit={sampleOnly ? (event) => event.preventDefault() : confirm}>
          <label htmlFor="kc-name">{sampleOnly ? 'Try a name on the sample' : 'Name to print on your certificate'}</label>
          <input id="kc-name" value={name} maxLength={80} autoComplete="name" placeholder={sampleOnly ? 'Alex Example' : ''} onChange={(event) => setName(event.target.value)} required={!sampleOnly} />
          {!sampleOnly && <><p>Check the spelling. It is printed exactly like this and cannot be changed later.</p><button type="submit" className={s.ctaWhite} disabled={state.busy}>{state.busy ? 'Making your certificate…' : 'Confirm my name'}</button></>}
          {state.error && <p className={s.error} role="alert">{state.error}</p>}
        </form>
      )}
      {shown && (
        <>
          <Certificate {...shown} />
          <div className={s.receiptActions}>
            <Action className={s.ctaWhite} doing="Preparing your PDF…" onRun={async () => saveBlob(await load(), shown.sample ? 'sample-knowledge-challenge-certificate.pdf' : 'knowledge-challenge-certificate.pdf')}>Download PDF</Action>
            <div className={s.quietRow}><Action onRun={() => printPdf(load)}>Print</Action><button type="button" className={s.quiet} onClick={onShare}>Share my badge</button>{onHome && <button type="button" className={s.quiet} onClick={onHome}>Back to my levels</button>}</div>
          </div>
        </>
      )}
    </section>
  );
}

// ---- Sharing ---------------------------------------------------------------

// Shows exactly what will be shared before anything leaves the page.
export function ShareSheet({ card, friend = null, onClose }) {
  const dialog = useRef(null);
  const [image, setImage] = useState({ url: '', file: null, error: '' });
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [making, setMaking] = useState(false);
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current.showModal();
    return () => opener?.focus?.();
  }, []);
  useEffect(() => {
    let url = '';
    let open = true;
    shareImage(card).then((blob) => { if (!open) return; url = URL.createObjectURL(blob); setImage({ url, file: new File([blob], 'my-knowledge-challenge-score.png', { type: 'image/png' }), error: '' }); })
      .catch(() => { if (open) setImage({ url: '', file: null, error: 'The picture could not be drawn on this device. You can still copy the link.' }); });
    return () => { open = false; if (url) URL.revokeObjectURL(url); };
  }, [card]);
  const address = link || `${window.location.origin}/knowledge-challenge`;
  const words = card.badge ? (card.level === 10 ? 'I completed all 10 levels of The Knowledge Challenge.' : `I passed Level ${card.level} of The Knowledge Challenge.`) : `I scored ${card.score} out of ${card.total} in The Knowledge Challenge. Your turn.`;
  const share = async () => {
    const withImage = image.file && navigator.canShare?.({ files: [image.file] }) ? { files: [image.file] } : {};
    try { await navigator.share({ title: 'The Knowledge Challenge', text: words, url: address, ...withImage }); setMessage('Shared.'); } catch (error) { if (error.name !== 'AbortError') setMessage('Your device could not open sharing. Copy the link or save the picture instead.'); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setMessage('Link copied.'); } catch { setMessage(`Copy this link: ${address}`); }
  };
  const challenge = async () => {
    setMaking(true);
    try { const made = await friend(); setLink(`${window.location.origin}/knowledge-challenge/friend#${made.token}`); setMessage(`Link ready. It works until ${ukLongDate(made.expiresAt)}.`); } catch (error) { setMessage(error.message); }
    setMaking(false);
  };
  return (
    <dialog ref={dialog} className={s.sheet} aria-labelledby="kc-share" onClose={onClose} onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div>
        <div className={s.sheetHead}><h2 id="kc-share">{card.badge ? 'Share my badge' : 'Share my score'}</h2><button type="button" className={s.close} onClick={() => dialog.current.close()} aria-label="Close">×</button></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image.url ? <img className={s.sharePreview} src={image.url} width={1080} height={1350} alt={`Share card: ${words}`} /> : <p className={s.shareWait} role="status">{image.error || 'Drawing your card…'}</p>}
        <p className={s.small}>This is everything that will be shared. It leaves out your name, your answers and your topics.</p>
        {friend && (link ? <p className={s.linkBox}>{link}</p> : <button type="button" className={s.pill} disabled={making} onClick={challenge}>{making ? 'Making a link…' : 'Add a link to these same questions'}</button>)}
        <div className={s.shareButtons}>
          {typeof navigator !== 'undefined' && navigator.share && <button type="button" className={s.cta} onClick={share}>Share…</button>}
          <button type="button" className={s.pill} onClick={copy}>Copy link</button>
          {image.file && <button type="button" className={s.pill} onClick={() => saveBlob(image.file, image.file.name)}>Save picture</button>}
        </div>
        <p className={s.small} role="status">{message}</p>
      </div>
    </dialog>
  );
}

export const shareCard = (slip, badge = false) => ({
  score: slip.score, total: slip.total, level: slip.level && (slip.mode === 'level' || slip.mode === 'friend') ? slip.level : null, levelName: slip.mode === 'daily' ? 'The Daily Unbox' : slip.mode === 'practice' ? 'Practice round' : slip.levelName,
  sample: Boolean(slip.sample || slip.demo), badge,
});
