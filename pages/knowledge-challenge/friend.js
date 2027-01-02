import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Shell from '../../components/knowledge/Shell';
import { Picture } from '../../components/knowledge/Art';
import { PreviewBar } from '../../components/knowledge/Home';
import { chooseView, kcPost, newRequestId, useView } from '../../utils/knowledge/client';
import { previewOnly } from '../../utils/knowledge/preview-page';
import s from '../../components/knowledge/knowledge.module.css';

export const getStaticProps = () => previewOnly();

// A friend’s challenge. The code sits after the # in the address, so it is
// never sent to a server as part of a page request or a referrer.
export default function FriendChallenge() {
  const router = useRouter();
  const current = useView();
  const view = useRef(current.view);
  const token = useRef('');
  const [state, setState] = useState({ info: null, error: '', busy: false });
  useEffect(() => {
    token.current = window.location.hash.slice(1);
    const ask = (bank) => kcPost('friend', { bank, view: view.current, token: token.current });
    ask('demo').then((info) => (info.level === undefined ? ask(info.bank) : info)).then((info) => setState({ info, error: '', busy: false }), (error) => setState({ info: null, error: error.message, busy: false }));
  }, []);
  const play = async () => {
    setState((now) => ({ ...now, busy: true, error: '' }));
    try {
      const data = await kcPost('start', { bank: state.info.bank, view: view.current, mode: 'friend', token: token.current, requestId: newRequestId() });
      chooseView({ bank: state.info.bank, view: view.current });
      router.push({ pathname: '/knowledge-challenge', query: data.round.status === 'finished' ? { receipt: data.round.id } : { round: data.round.id } });
    } catch (error) { setState((now) => ({ ...now, busy: false, error: error.message })); }
  };
  const { info, error, busy } = state;
  return (
    <Shell tone="blue" title="A friend has challenged you" banner={<PreviewBar current={{ bank: info?.bank || 'demo', view: current.view }} />}>
      <section className={s.poster} aria-labelledby="kc-title">
        <div className={s.posterText}>
          <h1 id="kc-title">A friend has challenged you</h1>
          <p className={s.posterSub}>{info ? `Level ${info.level}: ${info.levelName}. ${info.total} questions, the same ones they answered.` : error ? '' : 'Opening your challenge…'}</p>
        </div>
        <div className={s.posterArt}><Picture name="wrapper-hero" width={1100} height={1129} eager /></div>
        <div className={s.posterEnd}>
          {error && <p className={s.posterError} role="alert">{error}</p>}
          {info ? <><p className={s.posterNote}>Your score is yours alone</p><button type="button" className={s.ctaWhite} disabled={busy} onClick={play}>{busy ? 'Opening…' : 'Take the challenge'}<span aria-hidden="true">→</span></button></>
            : error && <button type="button" className={s.ctaWhite} onClick={() => router.push('/knowledge-challenge')}>Play The Knowledge Challenge<span aria-hidden="true">→</span></button>}
        </div>
      </section>
    </Shell>
  );
}
