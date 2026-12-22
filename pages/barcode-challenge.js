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
import PlateBuilder from '../components/barcode/PlateBuilder';
import LabelExplorer from '../components/barcode/LabelExplorer';
import RecipeList from '../components/barcode/RecipeList';
import SupplierSearch from '../components/foodnetwork/SupplierSearch';
import { EvidenceBadge, EvidenceList, Expand, Flow, Icon, References, SectionHeading, evidenceLevels } from '../components/barcode/Ui';
import { absorptionInfluences, absorptionLevels, gutAreas, gutJourney, nutrients, nutrientsTogether, questionOrder } from '../utils/barcode-challenge/content-body.mjs';
import {
  additiveCategories, additiveConcepts, additiveFields, additiveReasons, challengeEncourages, challengeSteps, farmerQuestions, farmingSections, faqs,
  foodJourney, labelTopics, sundayPrep, storageRules, swapCategories, upf,
} from '../utils/barcode-challenge/content-food.mjs';
import { CONTENT_META } from '../utils/barcode-challenge/references.mjs';
import { milestones } from '../utils/barcode-challenge/schedule.mjs';
import { challengeLoginHref, rememberChallengeIntent } from '../utils/barcode-challenge/intent';
import { CAMPAIGN, campaignEndLabel, campaignPhase, countdownLabel } from '../utils/barcode-challenge/campaign.mjs';
import { dateFor, useClientToday } from '../utils/barcode-challenge/use-campaign';

const quickNav = [
  ['challenge', 'The Challenge'],
  ['body', 'What Your Body Needs'],
  ['gut', 'Your Gut and Food Additives'],
  ['source', 'Your Food Needs Feeding Too'],
  ['plate', 'Build Your Plate'],
  ['labels', 'Understanding Food Labels'],
  ['local-food', 'Find Your Local Food Suppliers'],
  ['journey', 'Your 30-Day Journey'],
  ['community', 'Community and Support'],
];

const pillars = [
  ['barcode', 'Understand your food', 'Read the label and know what is in it.'],
  ['soil', 'Understand its source', 'Soil, feed and farming shape your food.'],
  ['map', 'Shop differently', 'Explore local producers, on your budget.'],
  ['heart', 'Understand yourself', 'Notice how you feel over 30 days.'],
];

const reassurances = ['Joining is free', 'No purchase necessary', `We start together on ${CAMPAIGN.launchShort}`, 'No specialist cooking skills', 'Adapts to your budget and dietary needs', 'Awareness, not perfection'];

const reviewDate = new Date(`${CONTENT_META.preparedOn}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function QuickNav() {
  const [active, setActive] = useState('');
  useEffect(() => {
    const sections = quickNav.map(([id]) => document.getElementById(id)).filter(Boolean);
    if (!('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: '-20% 0px -70% 0px' });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return (
    <nav className="bc-quicknav" aria-label="Jump to a section of the Barcode Challenge">
      <ol>
        {quickNav.map(([id, label], index) => (
          <li key={id}><a href={`#${id}`} aria-current={active === id ? 'true' : undefined}><span aria-hidden="true">{index + 1}</span>{label}</a></li>
        ))}
      </ol>
    </nav>
  );
}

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
      <p className="bc-launch__detail">{phase === 'live' ? `The shared 30 days run until ${campaignEndLabel}. You can still join and start today.` : `${CAMPAIGN.timeNote} Register now so your guide and member area are ready on day one. Prefer another date? You can choose your own start.`}</p>
      {/* The first-paint script supplies the countdown until React knows the date. */}
      {!now && <p className="bc-launch__count is-pending-count" />}
      {now && <p className="bc-launch__count">{registered ? (phase === 'live' ? '✓ You’re taking part' : `✓ You’re registered · ${countdownLabel(now)}`) : countdownLabel(now)}</p>}
    </div>
  );
}

function HeroActions() {
  const { user } = useChallenge();
  return (
    <>
      <div className="bc-hero__primary"><JoinButton /></div>
      <div className="button-row bc-hero__secondary">
        <a className="ut-btn ut-btn--secondary" href="#challenge">Explore the Challenge</a>
        <a className="ut-btn ut-btn--secondary" href="#local-food">Find Local Food Suppliers</a>
        {!user && <Link className="ut-btn ut-btn--secondary" href={challengeLoginHref} onClick={rememberChallengeIntent}>Already a Member? Sign In</Link>}
      </div>
    </>
  );
}

function NutrientCard({ nutrient }) {
  return (
    <Expand title={nutrient.title} subtitle={nutrient.tagline} icon={nutrient.icon} className="bc-card-expand">
      <p className="bc-simple">{nutrient.simple}</p>
      <dl className="bc-qa">
        {questionOrder.map(([key, label]) => nutrient.qa[key] && (
          <div key={key}><dt>{label}</dt><dd>{nutrient.qa[key]}</dd></div>
        ))}
        {nutrient.foods && <div><dt>What foods provide it?</dt><dd><ul className="bc-tags is-plain">{nutrient.foods.map((food) => <li key={food}>{food}</li>)}</ul></dd></div>}
        {nutrient.meals && <div><dt>Simple meal ideas</dt><dd>{nutrient.meals.join(' · ')}</dd></div>}
      </dl>
      {nutrient.comparison && (
        <div className="admin-table-wrap bc-table-wrap">
          <table className="bc-table">
            <caption>Comparing common oils and fats</caption>
            <thead><tr><th scope="col">Oil or fat</th><th scope="col">How it is made</th><th scope="col">Main fats</th><th scope="col">Practical uses</th><th scope="col">Notes</th></tr></thead>
            <tbody>{nutrient.comparison.map((row) => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.made}</td><td>{row.fats}</td><td>{row.uses}</td><td>{row.note}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {nutrient.subsections && (
        <div className="bc-sub">
          {nutrient.subsections.map((sub) => (
            <Expand key={sub.title} title={sub.title} level={4} className="is-nested"><p>{sub.body}</p><References keys={sub.refs} label="Source" /></Expand>
          ))}
        </div>
      )}
      <EvidenceList items={nutrient.evidence} />
      <References keys={nutrient.refs} />
    </Expand>
  );
}

function AdditiveCard({ item }) {
  return (
    <Expand title={item.title} badge={<EvidenceBadge level={item.evidence} />} className="bc-card-expand">
      <dl className="bc-qa">
        {additiveFields.map(([key, label]) => item[key] && <div key={key}><dt>{label}</dt><dd>{item[key]}</dd></div>)}
      </dl>
      <p className="bc-small">Look up individual additives in the <Link href="/additives">Unboxed Together Food Database</Link>.</p>
      <References keys={item.refs} />
    </Expand>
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
    <div className="bc-stories">
      <h3>In participants’ own words</h3>
      <p className="bc-small">Shared with permission. Individual experiences, not evidence that the challenge causes any particular result.</p>
      <ul>{stories.map((story) => <li key={story.id}><blockquote><p>{story.body}</p></blockquote>{story.displayName && <p className="bc-small">— {story.displayName}</p>}</li>)}</ul>
    </div>
  );
}

export default function BarcodeChallenge({ trishaPhoto }) {
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: 'The 30-Day Barcode Challenge', description: siteConfig.seo.barcodeChallenge.description, url: `https://${siteConfig.domain}/barcode-challenge`, publisher: { '@type': 'Organization', name: siteConfig.siteName, url: `https://${siteConfig.domain}` }, dateModified: CONTENT_META.preparedOn },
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
                <p className="bc-hero__banner">Could a different food shop change how you feel?</p>
                <LaunchDate />
                <p className="bc-hero__text">For 30 days, explore a different approach to food. Learn what your body needs, understand the ingredients you consume, discover where your food comes from and start noticing the relationship between what you eat and how you feel.</p>
                <p className="bc-hero__text">This isn’t another restrictive diet, calorie-counting programme or quick fix. It is an opportunity to understand your own body and make better-informed decisions about the food you buy.</p>
                <HeroActions />
                <ul className="bc-reassure">{reassurances.map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>
              </div>
              <div className="bc-hero__guide" aria-label="Preview of the two-page Barcode Challenge guide">
                <figure className="bc-guide-page is-back"><Image src="/images/barcode-challenge/guide-back-preview.jpg" alt="Preview of page 2 of the guide: how to do the challenge, build your plate, three easy meals and a simple first shop" width={420} height={594} sizes="(max-width: 800px) 45vw, 16rem" /></figure>
                <figure className="bc-guide-page is-front"><Image src="/images/barcode-challenge/guide-front-preview.jpg" alt="Preview of page 1 of the guide: The 30-Day Barcode Challenge — what does your food give you, and your food needs feeding too" width={420} height={594} sizes="(max-width: 800px) 45vw, 16rem" priority /></figure>
                <p className="bc-guide-note">Barcode Challenge Free Information Guide · two printable pages</p>
              </div>
            </div>
          </section>

          <section className="bc-pillars" aria-label="The four pillars">
            <ul className="site-container">
              {pillars.map(([icon, title, text]) => <li key={title}><span className="bc-pillars__icon"><Icon name={icon} /></span><strong>{title}</strong><span>{text}</span></li>)}
            </ul>
          </section>

          <div className="site-container bc-layout">
            <QuickNav />
            <div className="bc-content">
              {/* 1. The Challenge */}
              <section className="bc-section" aria-labelledby="challenge">
                <SectionHeading id="challenge" kicker="1 · The Challenge" title="What is the Barcode Challenge?" intro="The barcode is a visual reminder: before you buy, pause, turn the pack over and read the ingredients." />
                <div className="bc-two">
                  <div>
                    <h3 className="bc-h3">For 30 days, the challenge encourages you to:</h3>
                    <ul className="bc-ticks">{challengeEncourages.map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>
                  </div>
                  <div className="bc-callout">
                    <h3>Having a barcode does not make a food unhealthy</h3>
                    <p>Milk, plain oats, rice, tinned beans, frozen vegetables and other minimally processed foods can all fit within the challenge. The objective is to understand food, not to create fear around it.</p>
                  </div>
                </div>
                <h3 className="bc-h3">How to do it</h3>
                <ol className="bc-steps">{challengeSteps.map((step, index) => <li key={step.title}><span className="bc-steps__num">{index + 1}</span><h4>{step.title}</h4><p>{step.body}</p></li>)}</ol>
                <p className="bc-message">Try it with us. Tell us how you feel after 30 days. Will you want to go back?</p>
                <div id="join" className="bc-join" tabIndex={-1}><JoinPanel /></div>
                <p className="bc-small">The challenge and its Free Information Guide are free. The separate Complete Guide is optional. <Link href="/education">Explore the Library</Link>.</p>
              </section>

              {/* 2. What your body needs */}
              <section className="bc-section" aria-labelledby="body">
                <SectionHeading id="body" kicker="2 · What Your Body Needs" title="Your body doesn’t just need calories. It needs nutrients to function." intro="Open any card for a simple explanation, then expand further for the science." />
                <details className="bc-legend">
                  <summary>How we label the evidence</summary>
                  <ul>{Object.entries(evidenceLevels).map(([key, info]) => <li key={key}><EvidenceBadge level={key} /> <strong>{info.label}.</strong> {info.description}</li>)}</ul>
                  <p className="bc-small">We distinguish human research from animal and laboratory studies, and link to sources so you can check them yourself.</p>
                </details>
                <div className="bc-card-grid">{nutrients.map((nutrient) => <NutrientCard key={nutrient.id} nutrient={nutrient} />)}</div>
                <div className="bc-together">
                  <h3>{nutrientsTogether.heading}</h3>
                  <ul>{nutrientsTogether.examples.map((item) => <li key={item.from}><span className="bc-together__pair"><strong>{item.from}</strong> <span aria-hidden="true">→</span><span className="sr-only">helps</span> <strong>{item.to}</strong></span><span>{item.text}</span></li>)}</ul>
                  <p className="bc-message is-small">{nutrientsTogether.message}</p>
                </div>
              </section>

              {/* 3. Gut and additives */}
              <section className="bc-section" aria-labelledby="gut">
                <SectionHeading id="gut" kicker="3 · Your Gut and Food Additives" title="Eating nutrients and absorbing nutrients are two different things." intro="Your gut is the gateway between your food and your body." />
                <Flow steps={gutJourney} label="How food becomes part of your body" />
                <div className="bc-levels">
                  {absorptionLevels.map((level, index) => <div key={level.title} className="bc-level" style={{ '--level': index }}><strong>{level.title}</strong><span>{level.body}</span></div>)}
                </div>
                <div className="bc-card-grid is-tight">
                  {gutAreas.map((area) => <Expand key={area.title} title={area.title} badge={area.evidence ? <EvidenceBadge level={area.evidence} /> : null} className="bc-card-expand is-small"><p>{area.body}</p></Expand>)}
                </div>
                <div className="bc-callout is-soft">
                  <h3>What can affect how much you absorb?</h3>
                  <ul>{absorptionInfluences.map((item) => <li key={item}>{item}</li>)}</ul>
                </div>

                <h3 className="bc-h2" id="additives">Food additives, processing and your gut</h3>
                <p className="bc-lead">Do you know what is in the food you eat every day, and why it is there?</p>
                <p>Manufacturers use additives for many reasons:</p>
                <ul className="bc-tags">{additiveReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                <p>Every additive used in the UK has been assessed and approved. That tells us a lot about safety at permitted levels — and research continues, especially on the gut. Here is what is known, what is being studied and what is still unanswered.</p>
                <div className="bc-card-grid">{additiveCategories.map((item) => <AdditiveCard key={item.id} item={item} />)}</div>
                <div className="bc-callout is-soft">
                  <h3>A note on the emulsifier research</h3>
                  <p>Changes to gut bacteria in a study do not automatically mean that nutrient absorption has been reduced, or that health has been harmed. The strongest evidence so far comes from animal studies, with a small number of human studies. We will update this section as evidence develops.</p>
                </div>
                <h3 className="bc-h3">Understanding the evidence on additives</h3>
                <div className="bc-card-grid is-tight">{additiveConcepts.map((item) => <Expand key={item.title} title={item.title} badge={item.evidence ? <EvidenceBadge level={item.evidence} /> : null} className="bc-card-expand is-small"><p>{item.body}</p></Expand>)}</div>
                <Expand title={upf.heading} subtitle="Food structure, nutrient density, palatability and the NOVA system" className="bc-card-expand is-wide" level={3}>
                  <p>{upf.intro}</p>
                  <ol className="bc-nova">{upf.nova.map((item) => <li key={item.group}><strong>{item.group}: {item.title}</strong><span>{item.examples}</span></li>)}</ol>
                  {upf.points.map((point) => <p key={point.title}><strong>{point.title}.</strong> {point.body} {point.evidence && <EvidenceBadge level={point.evidence} />}</p>)}
                  <References keys={upf.refs} />
                </Expand>
                <p className="bc-small">Coming soon: links from every additive and ingredient here straight to the <Link href="/additives">Unboxed Together additive and ingredient libraries</Link> and the Unboxed Together app.</p>
                <References keys={['fsaAdditives', 'fsaENumbers', 'efsaAdditives']} label="Official additive guidance" />
              </section>

              {/* 4. Food needs feeding too */}
              <section className="bc-section" aria-labelledby="source">
                <SectionHeading id="source" kicker="4 · Understand its source" title="Your food needs feeding too." intro="Before food reaches your plate, it has its own journey. The soil, growing conditions, animal feed, farming practices, storage and processing can all influence different aspects of the food you consume." />
                <Flow steps={foodJourney} label="The journey of your food" />
                <div className="bc-card-grid is-wide">
                  {farmingSections.map((section) => (
                    <Expand key={section.id} title={section.title} icon={section.id === 'soil' ? 'soil' : section.id === 'livestock' ? 'farmer' : 'leaf'} className="bc-card-expand">
                      {section.body.map((paragraph) => <p key={paragraph.slice(0, 30)}>{paragraph}</p>)}
                      <EvidenceList items={section.evidence} />
                      <References keys={section.refs} />
                    </Expand>
                  ))}
                </div>
                <div className="bc-farmer">
                  <h3>Know your farmer</h3>
                  <p>Questions you can ask a local supplier. Most farmers are glad to talk about their work — ask with curiosity, and you will learn a lot.</p>
                  <ul className="bc-farmer__grid">
                    {farmerQuestions.map((item) => <li key={item.q}><details><summary>{item.q}</summary><p>{item.why}</p></details></li>)}
                  </ul>
                  <p className="bc-message">Know your food. Know its source. Know your farmer.</p>
                </div>
              </section>

              {/* 5. Build your plate */}
              <section className="bc-section" aria-labelledby="plate">
                <SectionHeading id="plate" kicker="5 · Shop differently" title="Build your plate. Fuel your body." intro="Pick one protein, one starchy food and a generous helping of veg. Add a little fat, and a drink." />
                <PlateBuilder />
                <h3 className="bc-h2" id="recipes">Simple meals and recipes</h3>
                <p>Start with the three meals from the guide. More recipes are on the way. No calorie counting needed.</p>
                <RecipeList />
                <h3 className="bc-h2" id="sunday-prep">The two-hour Sunday food preparation guide</h3>
                <p>A little preparation can make the whole week easier. Eating differently does not have to mean cooking for hours every day.</p>
                <ol className="bc-timeline">{sundayPrep.map((step) => <li key={step.title}><span className="bc-timeline__time">{step.time}</span><h4>{step.title}</h4><p>{step.body}</p></li>)}</ol>
                <div className="bc-callout is-soft">
                  <h3>Storing, cooling and reheating safely</h3>
                  <ul>{storageRules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
                  <References keys={['chilling', 'dates']} label="Food Standards Agency guidance" />
                </div>
                <p className="bc-small">Participants can print a shopping checklist from <Link href="/members/barcode-challenge">My Barcode</Link>.</p>
                <h3 className="bc-h2" id="swaps">The Unboxed food swap library</h3>
                <p>Simple alternatives to some heavily processed convenience products. Not every product in a category is a poor choice — compare labels, and choose what works for your budget and routine.</p>
                <div className="bc-card-grid">
                  {swapCategories.map((item) => (
                    <Expand key={item.category} title={item.category} subtitle={item.swap} className="bc-card-expand is-small">
                      <dl className="bc-qa">
                        <div><dt>Why consider an alternative?</dt><dd>{item.why}</dd></div>
                        <div><dt>Ingredients worth understanding</dt><dd>{item.ingredients}</dd></div>
                        <div><dt>A practical alternative</dt><dd>{item.swap}</dd></div>
                        <div><dt>How to prepare it</dt><dd>{item.how}</dd></div>
                        <div><dt>Affordable options</dt><dd>{item.budget}</dd></div>
                        <div><dt>Nutritional considerations</dt><dd>{item.nutrition}</dd></div>
                      </dl>
                    </Expand>
                  ))}
                </div>
              </section>

              {/* 6. Labels */}
              <section className="bc-section" aria-labelledby="labels">
                <SectionHeading id="labels" kicker="6 · Understand your food" title="Understanding food labels" intro="The label is where the barcode challenge happens. Select any ingredient on this fictional example to see why it might be there." />
                <LabelExplorer />
                <div className="bc-card-grid is-tight">{labelTopics.map((topic) => <Expand key={topic.title} title={topic.title} className="bc-card-expand is-small"><p>{topic.body}</p></Expand>)}</div>
                <References keys={['labels', 'nutritionLabelling', 'labellingRules', 'allergy', 'dates']} />
              </section>

              {/* 7. Local suppliers */}
              <section className="bc-section" aria-labelledby="local-food">
                <SectionHeading id="local-food" kicker="7 · The Unboxed Together Local Food Network" title="Find your food. Know its source. Support your community." intro="Search farms, farm shops, butchers, bakeries, dairies and growers reviewed and approved for inclusion by Unboxed Together." />
                <SupplierSearch compact />
                <div className="bc-cta-pair">
                  <Link className="bc-cta-card" href="/local-food-network/apply"><Icon name="farmer" /><strong>Become an Unboxed Together food supplier</strong><span>Free listing for approved independent producers.</span></Link>
                  <Link className="bc-cta-card" href="/local-food-network/recommend"><Icon name="heart" /><strong>Recommend a local food supplier</strong><span>Tell us about a producer you love.</span></Link>
                </div>
              </section>

              {/* 8. Journey */}
              <section className="bc-section" aria-labelledby="journey">
                <SectionHeading id="journey" kicker="8 · Understand yourself" title="Your 30-day journey" intro={`We start together on ${CAMPAIGN.launchLabel}, or you can choose your own start date. Your member area shows`+ ' your day, your calendar and short check-ins along the way. Every check-in is optional.'} />
                <ol className="bc-milestones">{milestones.map((item) => <li key={item.key}><span className="bc-milestones__dot" aria-hidden="true" /><strong>{item.label}</strong><span>{item.detail}</span></li>)}</ol>
                <div className="bc-two">
                  <div className="bc-callout is-soft">
                    <h3>In My Barcode you get</h3>
                    <ul className="bc-ticks">{['Your status, day and days remaining', 'A visual 30-day calendar', 'Download, view and print your guide', 'A printable shopping checklist', 'Weekly check-in links and your progress charts', 'Your Day 30 summary and an optional certificate'].map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>
                  </div>
                  <div className="bc-callout is-soft">
                    <h3>Missing a day is not failure</h3>
                    <p>Eating something from a packet, missing a check-in or pausing for a week is all part of real life. Pick up where you left off.</p>
                    <p className="bc-small">Wellbeing scores are self-reported indicators, not medical measurements or diagnoses. Changes you notice may have many causes. Health questions are optional and need your separate consent; you can join and download the guide without them.</p>
                  </div>
                </div>
              </section>

              {/* 9. Community */}
              <section className="bc-section" aria-labelledby="community">
                <SectionHeading id="community" kicker="9 · Community and Support" title="You are not doing this alone" intro={founderProfiles.intro[3]} />
                <div className="bc-founders">
                  <Founder name={founderProfiles.lee.name} title={founderProfiles.lee.title} bio={founderProfiles.lee.bio} photo={lee.photo} href={lee.profilePath} linkLabel={lee.profileLabel} />
                  <Founder name={founderProfiles.trisha.name} title={founderProfiles.trisha.title} bio={founderProfiles.trisha.bio} photo={trishaPhoto} href={trisha.profilePath} linkLabel="About Trisha" />
                </div>
                <ul className="bc-support-links">
                  <li><Link href="/members#contact"><Icon name="people" />Ask Lee and Trisha</Link></li>
                  <li><Link href="/members#contact"><Icon name="heart" />Request support</Link></li>
                  <li><Link href="/members/barcode-challenge#share"><Icon name="share" />Share your experience</Link></li>
                  <li><Link href="/community"><Icon name="people" />Join the community</Link></li>
                  <li><Link href="/book"><Icon name="book" />Explore the book</Link></li>
                  <li><Link href="/#our-app"><Icon name="phone" />Discover the upcoming app</Link></li>
                </ul>
                <Stories />
                <h3 className="bc-h2" id="faq">Frequently asked questions</h3>
                <div className="bc-faq">{faqs.map((item) => <Expand key={item.q} title={item.q} className="bc-faq__item" level={4}><p>{item.a}</p></Expand>)}</div>
                <div className="bc-callout is-warning" role="note">
                  <h3>An educational challenge, not medical advice</h3>
                  <p>The challenge does not replace individual medical or dietetic advice. If you have a medical dietary requirement, an eating disorder or a history of one, are pregnant or breastfeeding, or have any condition that needs specialist support, please speak to your GP, specialist or a registered dietitian before making substantial changes to what you eat. Do not change prescribed medication. <a href="https://www.nhs.uk/conditions/eating-disorders/" target="_blank" rel="noopener noreferrer">NHS help with eating disorders<span className="sr-only"> (opens in a new tab)</span></a>.</p>
                </div>
              </section>
            </div>
          </div>

          <section className="bc-final" aria-labelledby="bc-final-title">
            <div className="site-container bc-final__inner">
              <h2 id="bc-final-title">What could 30 days change for you?</h2>
              <p>We are all different. Our bodies, lifestyles, experiences and nutritional needs are not identical.</p>
              <p>The Barcode Challenge gives you an opportunity to step away from your usual routine, understand what is in your food, explore where it comes from and discover how different choices may influence how you feel.</p>
              <p>You don’t need to be perfect. You don’t need to be an experienced cook. You don’t need to buy expensive products.</p>
              <p><strong>You just need to be curious enough to try.</strong></p>
              <p className="bc-final__tag">30 days. Your food. Your experience. Your choice.</p>
              <div className="button-row bc-final__actions">
                <JoinButton label="Join the free Barcode Challenge" />
                <a className="ut-btn ut-btn--secondary bc-on-dark" href="#local-food">Find your local food suppliers</a>
              </div>
              <p className="bc-final__closing">Try it with us. Tell us how you feel after 30 days. Will you want to go back?</p>
              <p className="bc-final__brand"><strong>UNBOXED TOGETHER</strong><br />Understand your food. Understand yourself.</p>
            </div>
          </section>
          <p className="site-container bc-review-note">Educational content prepared {reviewDate}. Reference links checked {reviewDate}. {CONTENT_META.reviewStatus}</p>
        </div>
      </ChallengeProvider>
    </Layout>
  );
}

export async function getStaticProps() {
  const photos = resolvePhotos('images/trisha', trishaPhotos);
  return { props: { trishaPhoto: photos.portrait?.src ? photos.portrait : null } };
}
