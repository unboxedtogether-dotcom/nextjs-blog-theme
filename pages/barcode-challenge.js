import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Layout from '../components/Layout';
import SEO from '../components/SEO';
import { siteConfig } from '../utils/site-config';
import { founderProfiles, lee, trisha, trishaPhotos } from '../utils/contributors';
import { resolvePhotos } from '../utils/public-image';
import { ChallengeProvider, useChallenge } from '../components/barcode/useChallenge';
import JoinPanel, { JoinButton } from '../components/barcode/JoinChallenge';
import { Expand, Icon, SectionHeading } from '../components/barcode/Ui';
import { PUBLIC_PAGE_UPDATED, faqs, howItWorks, participantSections, sectionHref } from '../utils/barcode-challenge/public-content.mjs';
import { challengeLoginHref, rememberChallengeIntent } from '../utils/barcode-challenge/intent';
import { isTakingPart } from '../utils/barcode-challenge/cta.mjs';
import { CAMPAIGN, campaignEndLabel, campaignPhase, countdownLabel } from '../utils/barcode-challenge/campaign.mjs';
import { dateFor, useClientToday } from '../utils/barcode-challenge/use-campaign';

// The public introduction. Nothing from the challenge itself belongs here:
// whatever this page imports is downloadable by anyone.

const quickNav = [
  ['challenge', 'About'], ['how', 'How it works'], ['inside', 'What you unlock'], ['join', 'Join free'], ['team', 'Lee and Trisha'], ['faq', 'FAQs'],
];

const pillars = [
  ['barcode', 'Understand your food', 'Read the label and know what is in it.'],
  ['soil', 'Understand its source', 'Soil, feed and farming shape your food.'],
  ['map', 'Shop differently', 'Explore local producers, on your budget.'],
  ['heart', 'Understand yourself', 'Notice how you feel over 30 days.'],
];

const reassurances = ['Completely free', 'No purchase necessary', 'No specialist cooking skills', 'Adapts to your budget and dietary needs', 'Awareness, not perfection'];

const principles = [
  ['It is about understanding', 'The barcode is simply a reminder to turn the pack over and read the label. It is not a ban, and it is not about creating fear around food.'],
  ['It is not a diet', 'This isn’t another restrictive diet, calorie-counting programme or quick fix.'],
  ['It is yours to adapt', 'Shop where suits your budget, start on the day that suits you, and miss a day without failing anything.'],
];

// The shared January start. The countdown is worked out in the browser after
// load so it is never a stale build-time number.
function LaunchDate() {
  const { data, user } = useChallenge();
  const today = useClientToday();
  const now = today ? dateFor(today) : null;
  const phase = now ? campaignPhase(now) : 'upcoming';
  const registered = Boolean(user && data?.enrolled && data.participant?.status !== 'withdrawn');
  if (phase === 'ended') return null;
  return (
    <div className="bc-launch" role="note">
      <p className="bc-launch__kicker">{phase === 'live' ? 'Happening now' : 'January 2027 · register in advance'}</p>
      <p className="bc-launch__date"><time dateTime={CAMPAIGN.launchDate}>{CAMPAIGN.launchLabel}</time></p>
      <p className="bc-launch__detail">{phase === 'live' ? `The shared 30 days run until ${campaignEndLabel}. You can still join and start today.` : `${CAMPAIGN.timeNote} Join now and prepare before day one. Prefer another date? You can choose your own start.`}</p>
      {/* The first-paint script supplies the countdown until React knows the date. */}
      {!now && <p className="bc-launch__count is-pending-count" />}
      {now && <p className="bc-launch__count">{registered ? (phase === 'live' ? '✓ You’re taking part' : `✓ You’re registered · ${countdownLabel(now)}`) : countdownLabel(now)}</p>}
    </div>
  );
}

function JoinPrompt({ children }) {
  return (
    <div className="bc-join-prompt">
      <p>{children}</p>
      <JoinButton />
    </div>
  );
}

// What participants receive, described but not given away. Once someone is
// taking part, the same cards open the real thing.
function InsidePreview() {
  const { user, data } = useChallenge();
  const open = Boolean(user) && isTakingPart(data?.participant?.status);
  return (
    <ul className="bc-inside">
      {participantSections.map((item) => (
        <li key={item.key} className={open ? 'is-open' : ''}>
          {item.anchors.map((id) => <span key={id} id={id} className="bc-anchor" />)}
          <span className="bc-inside__icon" aria-hidden="true"><Icon name={item.icon} size={26} /></span>
          <h3>{item.title}</h3>
          <p>{item.blurb}</p>
          {open ? <Link href={sectionHref(item.key)}>Open<span className="sr-only"> {item.title}</span> →</Link>
            : <p className="bc-inside__lock"><LockIcon /> Unlocks when you join</p>}
        </li>
      ))}
      <li className="is-feature">
        <span className="bc-inside__icon" aria-hidden="true"><Icon name="calendar" size={26} /></span>
        <h3>My Barcode, your private dashboard</h3>
        <p>Your start date, 30-day calendar, optional weekly check-ins, progress charts, Day 30 results and a certificate to keep.</p>
        {open ? <Link href="/members/barcode-challenge">Open<span className="sr-only"> My Barcode</span> →</Link>
          : <p className="bc-inside__lock"><LockIcon /> Unlocks when you join</p>}
      </li>
    </ul>
  );
}

function LockIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
}

function HeroActions() {
  const { user } = useChallenge();
  return (
    <div className="button-row bc-hero__primary">
      <JoinButton />
      {!user && <Link className="ut-btn ut-btn--secondary bc-cta-wait" href={challengeLoginHref} onClick={rememberChallengeIntent}>Already a member? Sign in</Link>}
    </div>
  );
}

function Founder({ name, title, bio, photo, href, linkLabel }) {
  return (
    <article className="bc-founder">
      {photo?.src ? <Image src={photo.src} alt={photo.alt} width={320} height={400} sizes="(max-width: 700px) 40vw, 12rem" className="bc-founder__photo" /> : <div className="bc-founder__photo is-empty" aria-hidden="true" />}
      <div>
        <h3>{name}</h3>
        <p className="bc-founder__title">{title.join(' · ')}</p>
        <p>{bio}</p>
        <Link href={href}>{linkLabel} →</Link>
      </div>
    </article>
  );
}

function Stories() {
  const [stories, setStories] = useState([]);
  useEffect(() => {
    fetch('/api/barcode-challenge/stories').then((response) => (response.ok ? response.json() : { stories: [] })).then((data) => setStories(data.stories || [])).catch(() => {});
  }, []);
  if (!stories.length) return null;
  return (
    <section className="bc-section bc-stories" aria-labelledby="stories">
      <h2 id="stories">In participants’ own words</h2>
      <p className="bc-small">Shared with permission. Individual experiences, not evidence that the challenge causes any particular result.</p>
      <ul>{stories.map((story) => <li key={story.id}><blockquote><p>{story.body}</p></blockquote>{story.displayName && <p className="bc-small">— {story.displayName}</p>}</li>)}</ul>
    </section>
  );
}

export default function BarcodeChallenge({ trishaPhoto }) {
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: 'The 30-Day Barcode Challenge', description: siteConfig.seo.barcodeChallenge.description, url: `https://${siteConfig.domain}/barcode-challenge`, publisher: { '@type': 'Organization', name: siteConfig.siteName, url: `https://${siteConfig.domain}` }, dateModified: PUBLIC_PAGE_UPDATED },
    { '@context': 'https://schema.org', '@type': 'Event', name: `${CAMPAIGN.name} — January 2027`, description: siteConfig.seo.barcodeChallenge.description, startDate: CAMPAIGN.launchDate, endDate: CAMPAIGN.endDate, eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode', eventStatus: 'https://schema.org/EventScheduled', isAccessibleForFree: true, location: { '@type': 'VirtualLocation', url: `https://${siteConfig.domain}/barcode-challenge` }, organizer: { '@type': 'Organization', name: siteConfig.siteName, url: `https://${siteConfig.domain}` }, image: `https://${siteConfig.domain}/images/barcode-challenge/share-card.jpg`, offers: { '@type': 'Offer', price: 0, priceCurrency: 'GBP', availability: 'https://schema.org/InStock', url: `https://${siteConfig.domain}/barcode-challenge` } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) },
  ];
  return (
    <Layout>
      <SEO title={siteConfig.seo.barcodeChallenge.title} description={siteConfig.seo.barcodeChallenge.description} path="/barcode-challenge" image="/images/barcode-challenge/share-card.jpg" jsonLd={jsonLd} />
      <ChallengeProvider>
        <div className="bc-page">
          <section className="bc-hero" aria-labelledby="bc-title">
            <div className="site-container bc-hero__grid">
              <div className="bc-hero__copy">
                <p className="bc-hero__brand" aria-hidden="true"><span>U</span>NBOXED <span>T</span>OGETHER</p>
                <h1 id="bc-title">The 30-Day Barcode Challenge</h1>
                <p className="bc-hero__sub">Understand your food. Understand yourself.</p>
                <p className="bc-hero__text">For 30 days, explore a different approach to food. Learn what your body needs, understand the ingredients you consume, discover where your food comes from and start noticing the relationship between what you eat and how you feel.</p>
                <HeroActions />
                <p className="bc-hero__note">Create your free account and join the challenge to unlock your complete guide, practical resources, meal ideas, interactive tools and personal progress tracking.</p>
                <LaunchDate />
              </div>
              <div className="bc-hero__art">
                <Image src="/images/barcode-challenge/free-guide-cover.jpg" alt="Cover of the free 30-Day Barcode Challenge Information Guide" width={840} height={1188} sizes="(max-width: 899px) 60vw, 22rem" priority />
                <p>Your Free Information Guide is included when you join</p>
              </div>
            </div>
            <ul className="site-container bc-reassure">{reassurances.map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>
          </section>

          <nav className="bc-jump" aria-label="On this page">
            <ul className="site-container">{quickNav.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ul>
          </nav>

          <div className="site-container bc-intro">
            <section className="bc-section" aria-labelledby="challenge">
              <SectionHeading id="challenge" kicker="About the challenge" title="What is the Barcode Challenge?" intro="Could a different food shop change how you feel? Before you buy, pause, turn the pack over and read the ingredients. Then notice what you learn about your food, and about yourself." />
              <ul className="bc-pillar-grid">
                {pillars.map(([icon, title, text]) => <li key={title}><span className="bc-pillars__icon" aria-hidden="true"><Icon name={icon} /></span><strong>{title}</strong><span>{text}</span></li>)}
              </ul>
              <div className="bc-why">
                <div>
                  <h3>Why Lee and Trisha created it</h3>
                  <p>{founderProfiles.intro[0]}</p>
                  <p>The challenge puts that purpose into practice. It gives you an opportunity to step away from your usual routine, understand what is in your food, explore where it comes from and discover how different choices may influence how you feel.</p>
                </div>
                <dl>{principles.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
              </div>
            </section>

            <section className="bc-section" aria-labelledby="how">
              <SectionHeading id="how" kicker="How it works" title="Four simple steps" />
              <ol className="bc-steps is-four">{howItWorks.map((step, index) => <li key={step.title}><span className="bc-steps__num" aria-hidden="true">{index + 1}</span><h3>{step.title}</h3><p>{step.body}</p></li>)}</ol>
              <JoinPrompt>It is free, and you can leave at any time.</JoinPrompt>
            </section>

            <section className="bc-section" aria-labelledby="inside">
              <SectionHeading id="inside" kicker="What you receive" title="Everything that opens when you join" intro="A complete, step-by-step experience inside your member area. All of it is free, and all of it opens as soon as you join, so you can prepare before you start." />
              <InsidePreview />
            </section>

            <section className="bc-section" aria-label="Join the challenge">
              <div id="join" className="bc-join" tabIndex={-1}><JoinPanel /></div>
              <p className="bc-small">The challenge and its Free Information Guide are free. The separate Complete Guide is optional. <Link href="/education">Explore the Library</Link>.</p>
            </section>

            <Stories />

            <section className="bc-section" aria-labelledby="team">
              <span id="community" className="bc-anchor" />
              <SectionHeading id="team" kicker="Your hosts" title="Meet Lee and Trisha" intro={founderProfiles.intro[3]} />
              <div className="bc-founders">
                <Founder name={founderProfiles.lee.name} title={founderProfiles.lee.title} bio={founderProfiles.lee.bio} photo={lee.photo} href={lee.profilePath} linkLabel={lee.profileLabel} />
                <Founder name={founderProfiles.trisha.name} title={founderProfiles.trisha.title} bio={founderProfiles.trisha.bio} photo={trishaPhoto} href={trisha.profilePath} linkLabel="About Trisha" />
              </div>
            </section>

            <section className="bc-section" aria-labelledby="faq">
              <SectionHeading id="faq" kicker="Good to know" title="Frequently asked questions" />
              <div className="bc-faq">{faqs.map((item) => <Expand key={item.q} title={item.q} className="bc-faq__item"><p>{item.a}</p></Expand>)}</div>
              <div className="bc-callout is-warning" role="note">
                  <h3>An educational challenge, not medical advice</h3>
                  <p>The challenge does not replace individual medical or dietetic advice. If you have a medical dietary requirement, an eating disorder or a history of one, are pregnant or breastfeeding, or have any condition that needs specialist support, please speak to your GP, specialist or a registered dietitian before making substantial changes to what you eat. Do not change prescribed medication. <a href="https://www.nhs.uk/conditions/eating-disorders/" target="_blank" rel="noopener noreferrer">NHS help with eating disorders<span className="sr-only"> (opens in a new tab)</span></a>.</p>
                </div>
              <p id="local-food" className="bc-local-link"><Icon name="map" /> <span>Looking for farms, butchers, bakeries and growers near you? The <Link href="/local-food-network">Local Food Network</Link> is open to everyone.</span></p>
            </section>
          </div>

          <section className="bc-final" aria-labelledby="bc-final-title">
            <div className="site-container bc-final__inner">
              <h2 id="bc-final-title">What could 30 days change for you?</h2>
              <p>You don’t need to be perfect. You don’t need to be an experienced cook. You don’t need to buy expensive products.</p>
              <p><strong>You just need to be curious enough to try.</strong></p>
              <p className="bc-final__tag">30 days. Your food. Your experience. Your choice.</p>
              <div className="button-row bc-final__actions"><JoinButton /></div>
            </div>
          </section>
        </div>
      </ChallengeProvider>
    </Layout>
  );
}

export async function getStaticProps() {
  const photos = resolvePhotos('images/trisha', trishaPhotos);
  return { props: { trishaPhoto: photos.portrait?.src ? photos.portrait : null } };
}
