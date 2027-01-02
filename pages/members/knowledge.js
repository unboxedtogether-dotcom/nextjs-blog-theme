import Link from 'next/link';
import { useRouter } from 'next/router';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import BrandLoader from '../../components/BrandLoader';
import { MyKnowledge } from '../../components/knowledge/Home';
import { useMemberData } from '../../utils/use-member-data';
import { chooseView, kcPost, newRequestId, useKnowledge } from '../../utils/knowledge/client';
import { previewOnly } from '../../utils/knowledge/preview-page';
import { useState } from 'react';
import s from '../../components/knowledge/knowledge.module.css';

export const getStaticProps = () => previewOnly();

const view = { bank: 'approved', view: 'member' };

// My Knowledge in the member area. While the challenge is being reviewed the
// real record is open to the team; other members are pointed to the demo.
export default function MembersKnowledge() {
  const router = useRouter();
  const { user } = useMemberData('/api/member?summary=1');
  const { data: access } = useKnowledge(user ? 'access' : null);
  const { data: summary, error } = useKnowledge(access?.team ? 'summary' : null, view);
  const [state, setState] = useState({ busy: false, error: '' });
  const open = (query) => { chooseView(view); router.push({ pathname: '/knowledge-challenge', query }); };
  const start = async (what) => {
    setState({ busy: true, error: '' });
    try { const data = await kcPost('start', { ...view, ...what, requestId: newRequestId() }); open(data.round.status === 'finished' ? { receipt: data.round.id } : { round: data.round.id }); } catch (problem) { setState({ busy: false, error: problem.message }); window.scrollTo({ top: 0 }); }
  };
  return (
    <Layout>
      <SEO title="My Knowledge | Unboxed Together" description="Your badges, scores and topics." path="/members/knowledge" noindex />
      <div className={s.shell}>
        {summary ? <MyKnowledge summary={summary} busy={state.busy} error={state.error} onStart={start} onOpen={open} />
          : access && !access.team ? <div className={s.page}><h1>My Knowledge</h1><p>The Knowledge Challenge is still being tested, so your own record is not open yet. You can try every part of it with made-up questions.</p><Link className={s.cta} href="/knowledge-challenge">Play the demo</Link></div>
            : error ? <p className={s.error} role="alert">{error.message}</p> : <BrandLoader label="Loading your knowledge…" />}
      </div>
    </Layout>
  );
}
