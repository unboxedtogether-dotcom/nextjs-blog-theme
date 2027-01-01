import Link from 'next/link';
import Layout from '../../../components/Layout';
import SEO from '../../../components/SEO';
import BrandLoader from '../../../components/BrandLoader';
import AccessPanel from '../../../components/access/AccessPanel';
import ParticipantNav from '../../../components/barcode/ParticipantNav';
import { sectionViews } from '../../../components/barcode/ChallengeSections';
import { ReferenceContext } from '../../../components/barcode/Ui';
import { useChallengeContent } from '../../../components/barcode/useChallengeContent';
import { AREA_PATH, participantSections, sectionHref } from '../../../utils/barcode-challenge/public-content.mjs';

const longDate = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// The built page is only a frame. The content is requested after the server
// has confirmed who is asking, so it is never in the page source.
export default function ChallengeSectionPage({ section }) {
  const state = useChallengeContent(section);
  const index = participantSections.findIndex((item) => item.key === section);
  const meta = participantSections[index];
  const View = sectionViews[section];
  const [previous, next] = [participantSections[index - 1], participantSections[index + 1]];
  const ready = state.status === 'ready';
  return (
    <Layout>
      <SEO title={`${meta.title} | My Barcode | Unboxed Together`} description="Part of the free 30-Day Barcode Challenge, for participants." path={sectionHref(section)} noindex />
      <div className="member-page bc-page bc-area">
        <header className="member-hero compact">
          <p className="member-kicker">My Barcode · The 30-Day Barcode Challenge</p>
          <h1>{meta.title}</h1>
          {!ready && <p>{meta.blurb}</p>}
        </header>
        {state.status === 'loading' && <BrandLoader label="Opening your challenge…" />}
        {state.status === 'error' && <p className="onboarding-error" role="alert">{state.error}</p>}
        {state.status === 'refused' && <AccessPanel kind="challenge" need={state.need} path={sectionHref(section)} />}
        {ready && (
          <ReferenceContext.Provider value={state.data}>
            <ParticipantNav current={section} />
            {state.data.preview && <p className="bc-team-preview" role="note"><strong>Team preview.</strong> You are seeing this because you are an admin. You are not counted as a participant.</p>}
            <section className="bc-area__content" aria-labelledby="section-heading">
              <header className="bc-section-heading">
                <h2 id="section-heading">{state.data.content.heading}</h2>
                <p className="bc-section-intro">{state.data.content.intro}</p>
              </header>
              <View content={state.data.content} />
            </section>
            <nav className="bc-area-pager" aria-label="Previous and next">
              {previous ? <Link href={sectionHref(previous.key)}>← {previous.label}</Link> : <Link href={AREA_PATH}>← My Dashboard</Link>}
              {next ? <Link href={sectionHref(next.key)}>{next.label} →</Link> : <Link href={AREA_PATH}>My Dashboard →</Link>}
            </nav>
            <p className="bc-review-note">Educational content, not medical advice. Reference links checked {longDate(state.data.review.preparedOn)}. {state.data.review.status}</p>
          </ReferenceContext.Provider>
        )}
      </div>
    </Layout>
  );
}

export const getStaticPaths = () => ({ paths: participantSections.map((item) => ({ params: { section: item.key } })), fallback: false });
export const getStaticProps = ({ params }) => ({ props: { section: params.section } });
