import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Layout from '../components/Layout';
import SEO from '../components/SEO';
import ContributorPhoto from '../components/contributors/ContributorPhoto';
import { useAuth } from '../components/auth/auth-context';
import JoinOrDashboard from '../components/membership/JoinOrDashboard';
import { founderProfiles, lee, trisha, trishaPhotos } from '../utils/contributors';
import { resolvePhotos } from '../utils/public-image';
import { siteConfig } from '../utils/site-config';
import { CAMPAIGN } from '../utils/barcode-challenge/campaign.mjs';

const icons = {
  database: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2M8.5 11h5M11 8.5v5" /></>,
  barcode: <path d="M4 5v14M7 5v14M10 5v10M13 5v14M16 5v10M19 5v14M10 19h1M16 19h1" />,
  tracking: <><path d="M4 19V5" /><path d="M4 19h16" /><path d="m7 15 3.5-4 3 2.5L19 7" /></>,
  community: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M12 20a6 6 0 0 1 10 0" />,
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
  );
}

// Section B. Status labels reflect what actually works on the site today.
const explore = [
  {
    icon: 'barcode', status: `Starts ${CAMPAIGN.launchLabel}`, live: true,
    title: 'The 30-Day Barcode Challenge',
    text: `Our January campaign. Create your free account, join the challenge to unlock your complete guide and tools, and start together on ${CAMPAIGN.launchLabel}.`,
    href: '/barcode-challenge', cta: 'Explore the challenge',
  },
  {
    icon: 'database', status: 'Available now', live: true,
    title: 'The Food Database',
    text: 'Explore ingredients, additives and E numbers through our growing educational library. Free to search, no account needed.',
    href: '/additives', cta: 'Explore the database',
  },
  {
    icon: 'tracking', status: 'Available to members', live: true,
    title: 'Personal Wellbeing Tracking',
    text: 'A short weekly check-in on sleep, mood, energy, focus, food habits and movement helps you notice your own patterns over time.',
    href: '#membership', cta: 'Explore member benefits',
  },
  {
    icon: 'community', status: 'Growing', live: false,
    title: 'The Unboxed Together Community',
    text: 'A community built around shared experiences, food awareness, neurodivergence, personal growth and wellbeing.',
    href: '/community', cta: 'Discover our community',
  },
];

const approach = [
  ['Food and ingredient awareness', 'Knowing what is in everyday food, and what the labels actually mean.'],
  ['Nutritional education', 'Clear, practical learning about what our bodies need.'],
  ['Personal experience', 'Real stories, starting with our own, shared openly.'],
  ['Individual differences', 'No two people respond to food, stress or routine in the same way.'],
  ['Everyday habits and environments', 'Sleep, surroundings and daily rhythms all play a part.'],
  ['Personal wellbeing tracking', 'Simple tools to notice what changes for you.'],
  ['Community support', 'People who understand, learning alongside one another.'],
  ['Evidence-informed education', 'Information grounded in research, explained without jargon.'],
];

const availableNow = [
  'Your own personal member profile.',
  'Your personal wellbeing dashboard.',
  'Weekly check-ins on sleep, mood, energy, focus, food habits and movement.',
  'Progress scores and a private record of your journey, week by week.',
  'The free 30-Day Barcode Challenge, with its full guide, lessons and tools once you join it.',
  'Your welcome questionnaire, which you can review and update at any time.',
  'Invite friends to discover Unboxed Together.',
  'Opportunities to help shape the upcoming Unboxed Together app.',
];

const comingSoon = [
  'A food journal and drink tracking.',
  'Group discussions and community activities.',
  'Connecting your account with the Unboxed Together app.',
];

const building = [
  ['Scan barcodes', 'Scan everyday products and see what’s inside them.'],
  ['See additives clearly', 'Clear, colour-coded explanations drawn from our Food Database.'],
  ['Track what works for you', 'Connect what you eat with patterns in mood, focus, sleep and wellbeing.'],
];

const articles = [
  { ...siteConfig.brainzArticles[0], author: lee.name },
  { ...trisha.articles[0], author: trisha.displayName },
  { ...siteConfig.brainzArticles[1], author: lee.name },
];

function Founder({ profile, photo, position, links }) {
  return (
    <article className="hp-founder">
      <ContributorPhoto photo={photo} sizes="(max-width: 760px) 40vw, 14rem" position={position} className="hp-founder__photo" />
      <div className="hp-founder__body">
        <h3>{profile.name}</h3>
        <p className="hp-founder__title">{profile.title.join(' · ')}</p>
        <p>{profile.bio}</p>
        <p className="hp-founder__links">
          <Link href={links.profile} className="text-link">{links.profileLabel}</Link>
          <a href={links.brainz} target="_blank" rel="noopener noreferrer" className="text-link">Brainz Magazine profile<span className="sr-only"> (opens in a new tab)</span><span aria-hidden="true"> ↗</span></a>
        </p>
      </div>
    </article>
  );
}

function EarlyAccessForm() {
  const [status, setStatus] = useState('idle');
  const submit = async (event) => {
    event.preventDefault();
    setStatus('submitting');
    try {
      const response = await fetch('/__forms.html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(event.target)).toString(),
      });
      if (!response.ok) throw new Error('Form not sent');
      setStatus('success');
      event.target.reset();
    } catch {
      setStatus('error');
    }
  };

  if (status === 'success') {
    return <div className="form-success" role="status"><p>Thank you for registering your interest.</p><p>We’ll be in touch when early testing opens.</p></div>;
  }
  return (
    <form name="early-access" onSubmit={submit} className="hp-early-form">
      <input type="hidden" name="form-name" value="early-access" />
      <p className="hidden"><label>Don’t fill this out if you’re human: <input name="bot-field" /></label></p>
      <label className="sr-only" htmlFor="early-name">Name (optional)</label>
      <input id="early-name" type="text" name="name" placeholder="Name (optional)" autoComplete="name" />
      <label className="sr-only" htmlFor="early-email">Email address</label>
      <input id="early-email" type="email" name="email" placeholder="Email address" required autoComplete="email" />
      <button type="submit" disabled={status === 'submitting'} className="ut-btn ut-btn--primary">{status === 'submitting' ? 'Sending…' : 'Register interest'}</button>
      {status === 'error' && <p className="form-error" role="alert">Something went wrong. Please try again.</p>}
      <p className="form-privacy">We only use your email to contact you about early app testing. No spam.</p>
    </form>
  );
}

export default function Home({ photos }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const member = !loading && user;

  // Older invitation links pointed at the front page with ?ref=. They still
  // reach sign-up with the token, so the referral is credited as before.
  useEffect(() => {
    if (!router.isReady || loading || user) return;
    const { ref } = router.query;
    if (typeof ref === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(ref)) router.replace(`/signup?ref=${encodeURIComponent(ref)}`);
  }, [router, loading, user]);

  const joinLink = (label, className) => <JoinOrDashboard label={label} className={className} from="/" />;

  return (
    <Layout>
      <SEO title={siteConfig.seo.home.title} description="Unboxed Together helps you understand what is in your food, how everyday habits influence how you feel, and what works for you. Explore our Food Database, book and community, and join for free." path="/" />

      {/* A — Hero */}
      <section className="hp-hero" aria-labelledby="hp-title">
        <div className="site-container hp-hero__grid">
          <div className="hp-hero__copy">
            {/* While the login state is checked, the line the visitor is about to see holds its space. */}
            {loading && <p className="hp-hero__welcome is-pending is-pending--member" aria-hidden="true">&nbsp;</p>}
            {member && <p className="hp-hero__welcome">Welcome back to Unboxed Together</p>}
            <h1 id="hp-title"><span>Understand your food.</span><span className="is-blue">Understand yourself.</span></h1>
            <p className="ut-lead">What we eat, how we live and the environments we surround ourselves with can influence how we feel. Unboxed Together helps you understand these connections, make more informed choices and discover what works for you.</p>
            <div className="button-row">
              <a href="#explore" className="ut-btn ut-btn--secondary">Explore Unboxed Together</a>
              {joinLink('Join for free')}
            </div>
            {!member && <p className={`hp-hero__note${loading ? ' is-pending is-pending--guest' : ''}`}>Free membership. No payment details required.</p>}
          </div>
          <div className="hp-hero__visual">
            <Image src="/images/brand/ub-symbol.png" alt="The Unboxed Together UB logo" width={480} height={613} priority sizes="(max-width: 860px) 40vw, 320px" />
          </div>
        </div>
      </section>

      {/* B — Explore what we do */}
      <section id="explore" className="ut-section hp-explore" aria-labelledby="explore-title">
        <div className="site-container">
          <div className="ut-section__heading">
            <p className="ut-kicker">Explore what we do</p>
            <h2 id="explore-title">Start wherever feels right for you.</h2>
            <p>Everything public on Unboxed Together is free to explore, with or without an account.</p>
          </div>
          <ul className="hp-explore__list">
            {explore.map((item) => (
              <li key={item.title} className="hp-explore__item">
                <span className="hp-explore__icon"><Icon name={item.icon} /></span>
                <div>
                  <p className={`hp-status${item.live ? ' hp-status--live' : ''}`}>{item.status}</p>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  {item.href.startsWith('#')
                    ? <a href={item.href} className="hp-arrow-link">{item.cta}<span aria-hidden="true"> →</span></a>
                    : <Link href={item.href} className="hp-arrow-link">{item.cta}<span aria-hidden="true"> →</span></Link>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* C — Why we exist */}
      <section className="hp-why" aria-labelledby="why-title">
        <div className="site-container hp-why__grid">
          <div className="hp-why__intro">
            <p className="ut-kicker hp-why__kicker">Why Unboxed Together exists</p>
            <h2 id="why-title">No single diet. No quick fix. Just a better understanding of you.</h2>
            <p>We are not here to tell everyone to follow the same diet, sell another quick fix or suggest that every person responds to food in the same way.</p>
            <p>We want to give people the knowledge and tools to better understand themselves, and the support to keep learning.</p>
          </div>
          <ul className="hp-why__list" aria-label="Our approach combines">
            {approach.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}
          </ul>
        </div>
      </section>

      {/* D — Founders */}
      <section className="ut-section hp-founders" aria-labelledby="founders-title">
        <div className="site-container">
          <div className="ut-section__heading">
            <p className="ut-kicker">Meet the founders</p>
            <h2 id="founders-title">Two perspectives. One shared purpose.</h2>
            <p>{founderProfiles.intro[0]}</p>
          </div>
          <div className="hp-founders__grid">
            <Founder profile={founderProfiles.lee} photo={lee.photo} position="50% 35%" links={{ profile: '/story', profileLabel: 'Read Lee’s story', brainz: lee.brainzProfileUrl }} />
            <Founder profile={founderProfiles.trisha} photo={photos.portrait} position="50% 25%" links={{ profile: trisha.profilePath, profileLabel: 'About Trisha', brainz: trisha.brainzProfileUrl }} />
          </div>
          <p className="hp-founders__together">{founderProfiles.intro[founderProfiles.intro.length - 1]}</p>
        </div>
      </section>

      {/* E — The book and educational content */}
      <section className="ut-section ut-section--tint" aria-labelledby="hp-book-title">
        <div className="site-container">
          <div className="home-book">
            <Link href="/book" className="home-book__cover" aria-label="Discover the book Unboxed">
              <Image src="/images/book/unboxed-front-cover.jpg" alt={`Front cover of ${siteConfig.bookTitle} by ${siteConfig.bookAuthor}`} width={1200} height={1702} sizes="(max-width: 860px) 50vw, 260px" />
            </Link>
            <div>
              <p className="ut-kicker">The book · By {siteConfig.bookAuthor}</p>
              <h2 id="hp-book-title">{siteConfig.bookTitle}</h2>
              <p>Unboxed is a personal journey into the relationship between modern food, nutrition, ADHD, burnout and our physical and mental wellbeing.</p>
              <p>What started as a personal search for answers became a book about questioning what we eat, understanding ourselves and making more informed choices.</p>
              <div className="button-row">
                <Link href="/book" className="ut-btn ut-btn--primary">Discover the book</Link>
                <a href={siteConfig.bookLinks.ingramSpark} target="_blank" rel="noopener noreferrer" className="ut-btn ut-btn--secondary">Buy direct<span className="sr-only"> from IngramSpark (opens in a new tab)</span><span aria-hidden="true"> ↗</span></a>
              </div>
            </div>
          </div>

          <div className="hp-reading">
            <div className="hp-reading__head">
              <h3>Read our latest in Brainz Magazine</h3>
              <Link href="/brainz" className="text-link">All articles and contributors</Link>
            </div>
            <ul className="hp-reading__list">
              {articles.map((article) => (
                <li key={article.link}>
                  <a href={article.link} target="_blank" rel="noopener noreferrer">
                    <span className="hp-reading__author">{article.author}</span>
                    <strong>{article.title}</strong>
                    <span className="hp-reading__more">Read on Brainz Magazine<span className="sr-only"> (opens in a new tab)</span><span aria-hidden="true"> ↗</span></span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* F — Free membership */}
      <section id="membership" className="ut-section hp-membership" aria-labelledby="membership-title">
        <div className="site-container">
          <div className="ut-section__heading">
            <p className="ut-kicker">Free membership</p>
            <h2 id="membership-title">Your journey. Your progress. Your community.</h2>
            <p>Understanding your food is only the beginning. Becoming a member gives you a place to explore your wellbeing, recognise patterns and build a better understanding of yourself.</p>
          </div>
          <div className="hp-membership__grid">
            <div className="hp-benefits hp-benefits--now">
              <h3>Available now</h3>
              <ul>{availableNow.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <div className="hp-benefits hp-benefits--soon">
              <h3>Coming to Unboxed Together</h3>
              <ul>{comingSoon.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          </div>
          <div className="hp-membership__cta">
            {joinLink('Create your free account')}
            {!loading && !user && <p>Free membership. No payment details required. Health questions are always optional.</p>}
          </div>
        </div>
      </section>

      {/* G — What we are building */}
      <section id="our-app" className="ut-section ut-section--tint" aria-labelledby="app-title">
        <div className="site-container hp-app">
          <div>
            <span className="soon-badge">In development</span>
            <h2 id="app-title">What we are building</h2>
            <p>We’re developing the Unboxed Together app: a simple barcode-scanning tool to help people understand food additives, connected to the same Food Database and member tools you can use today.</p>
            <ol className="hp-app__list">
              {building.map(([title, text], index) => <li key={title}><span aria-hidden="true">0{index + 1}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}
            </ol>
            <p className="hp-app__note">We will share progress with members as it happens. Features may change as we develop and test the app.</p>
          </div>
          <div className="hp-app__card">
            <h3>Register your interest in early testing</h3>
            <p>Leave your email and we’ll let you know when early testing opens.</p>
            <EarlyAccessForm />
          </div>
        </div>
      </section>

      {/* H — Final invitation */}
      <section className="hp-final" aria-labelledby="final-title">
        <div className="site-container hp-final__inner">
          {member ? (
            <>
              <h2 id="final-title">Good to see you again.</h2>
              <p>Your dashboard, check-ins and progress are waiting for you.</p>
              <div className="button-row">
                <Link href="/members" className="ut-btn hp-final__btn">My dashboard</Link>
                <Link href="/members/progress" className="ut-btn hp-final__btn hp-final__btn--ghost">My progress</Link>
              </div>
            </>
          ) : (
            <>
              <h2 id="final-title">You don’t have to figure everything out alone.</h2>
              <p>Join a community of people who want to better understand their food, their wellbeing and themselves.</p>
              <div className="button-row">
                <JoinOrDashboard label="Join Unboxed Together — free" className="ut-btn hp-final__btn" from="/" />
              </div>
            </>
          )}
        </div>
      </section>
    </Layout>
  );
}

export async function getStaticProps() {
  return { props: { photos: resolvePhotos('images/trisha', trishaPhotos) } };
}
