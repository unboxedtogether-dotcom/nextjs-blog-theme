import { useState } from 'react';
import Link from 'next/link';
import Layout from '../Layout';
import MemberAvatar from './MemberAvatar';
import ProfileEditor, { AvatarControls } from './ProfileEditor';
import WelcomeFormCard from './WelcomeFormCard';
import HealthJourneyCard from './HealthJourneyCard';
import ContactForm from './ContactForm';
import InterestLinkCard from './InterestLinkCard';
import { BrandImage } from '../BrandLogo';
import { memberTypes } from '../../utils/member-types.mjs';
import { challengeCta,isTakingPart } from '../../utils/barcode-challenge/cta.mjs';
import { CAMPAIGN } from '../../utils/barcode-challenge/campaign.mjs';
import { dateLabel,useEducation } from '../education/Publications';

function ProfileSummary({ profile, about, onEdit }) {
  const empty = !profile.bio && !about.interests && !about.reasons.length;
  return (
    <div className="profile-summary">
      {profile.bio ? <p className="profile-bio">{profile.bio}</p> : <p className="profile-placeholder">Add a short bio so we can get to know you a little.</p>}
      {about.interests && <div className="profile-detail"><strong>Enjoys</strong><p>{about.interests}</p></div>}
      {about.reasons.length > 0 && <div className="profile-detail"><strong>What brings me here</strong><ul className="profile-tags">{about.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></div>}
      {about.town && <div className="profile-detail"><strong>Area</strong><p>{about.town}</p></div>}
      <button className="member-button secondary" type="button" onClick={onEdit}>{empty ? 'Complete my profile' : 'Edit my profile'}</button>
    </div>
  );
}

export default function Dashboard({ initial, email, seo, notice = null }) {
  const [profile, setProfile] = useState(initial.profile);
  const [about, setAbout] = useState(initial.about);
  const [avatarVersion, setAvatarVersion] = useState(initial.profile.avatar_updated_at);
  const [editing, setEditing] = useState(false);
  const memberType = memberTypes[initial.memberType] ? initial.memberType : 'free';
  const {data:resources}=useEducation('/api/education/library');
  const {data:challenge}=useEducation('/api/barcode-challenge');
  const status=challenge?.participant?.status || null;
  const challengeStatus=({registered:'Registered',scheduled:'Scheduled',active:'In progress',completed:'Completed',withdrawn:'Withdrawn'})[status];
  const challengeButton=challengeCta({signedIn:true,status});

  return (
    <Layout>
      {seo}
      {notice}
      <div className="member-page dashboard-page">
        <header className="member-hero dashboard-hero">
          <BrandImage variant="horizontal" className="dashboard-hero__logo" alt="" sizes="140px" />
          <MemberAvatar name={profile.display_name} version={avatarVersion} size="xl" />
          <div>
            <p className="member-kicker">Your member space</p>
            <h1>Welcome, {profile.display_name}.</h1>
            <p className="hero-badges"><span className={`plan-badge on-dark member-type-badge is-${memberType}`}>{memberTypes[memberType].toUpperCase()}</span><span>Membership {profile.membership_status || 'active'}</span></p>
            {initial.isAdmin && <p><Link className="member-button" href="/members/admin">Open admin / team area →</Link></p>}
          </div>
        </header>
        <nav className="dashboard-nav" aria-label="Member sections">
          <Link href="/members/profile">My Account</Link>
          <Link href="/members/library">My Library</Link>
          <Link href="/members/barcode-challenge">My Barcode</Link>
          <Link href="/members/progress">My Health Journey</Link>
        </nav>

        <div className="dashboard-layout">
          <div id="my-progress" className="dashboard-wide"><HealthJourneyCard progress={initial.progress} /></div>
          <Link className="dashboard-card dashboard-card-primary" href={challengeButton.href}>
            <span>My Barcode</span>
            <h2>The 30-Day Barcode Challenge</h2>
            {isTakingPart(status) ? <>
              <p><strong>✓ {challengeStatus}</strong>{challenge.participant.startDate && ` · Start ${dateLabel(challenge.participant.startDate)}`}</p>
              <p>{challenge.participant.startDate ? 'Your guide, lessons, meal ideas, calendar and check-ins are ready in My Barcode.' : `We start together on ${CAMPAIGN.launchLabel}. Confirm your start date in My Barcode.`}</p>
            </> : status === 'withdrawn' ? <p>You have withdrawn. Your earlier record is kept, and you can rejoin whenever you like.</p>
              : <p>Starts {CAMPAIGN.launchLabel}. Join for free to unlock your complete guide, lessons, meal ideas and tools, and start with everyone — or choose your own date.</p>}
            <strong>{challengeButton.label} →</strong>
          </Link>

          {process.env.NEXT_PUBLIC_KNOWLEDGE_PREVIEW === '1' && (
            <Link className="dashboard-card dashboard-card-primary" href="/knowledge-challenge">
              <span>New in this preview</span>
              <h2>The Knowledge Challenge</h2>
              <p>What’s really in your food? Ten questions, no timer, and a badge for every level you pass.</p>
              <strong>Play now →</strong>
            </Link>
          )}

          <section className="dashboard-card" aria-labelledby="dashboard-library"><span>My overview</span><h2 id="dashboard-library">Recently added to My Library</h2>
            {resources?.items?.length ? <ul>{resources.items.slice(0,3).map((item) => <li key={item.slug}><Link href={item.online?`/members/reader/${item.slug}?version=${item.list[0].version_id}`:'/members/library'}>{item.title}</Link> · {dateLabel(item.list[0].date_added)}</li>)}</ul> : <p>Find guides and practical resources in Library.</p>}
            <div className="edu-actions"><Link href="/members/library">Open My Library →</Link><Link href="/education">Browse the Library →</Link></div>
          </section>

          <div id="my-welcome-form"><WelcomeFormCard questionnaire={initial.questionnaire} /></div>

          <Link className="dashboard-card dashboard-card-primary additive-shortcut" href="/additives">
            <span>Additive search</span>
            <h2>Look up an ingredient</h2>
            <p>Search the full library and see complete Unboxed breakdowns.</p>
            <strong>Open additive search →</strong>
          </Link>

          <section className="dashboard-card my-profile-card" id="my-profile" aria-labelledby="my-profile-heading">
            <span>My profile</span>
            <h2 id="my-profile-heading">{editing ? 'Edit my profile' : 'About me'}</h2>
            {editing ? (
              <>
                <AvatarControls name={profile.display_name} version={avatarVersion} onChange={setAvatarVersion} />
                <ProfileEditor profile={profile} about={about} onCancel={() => setEditing(false)} onSaved={(saved) => { setProfile(saved.profile); setAbout(saved.about); }} />
              </>
            ) : <ProfileSummary profile={profile} about={about} onEdit={() => setEditing(true)} />}
          </section>

          <ContactForm email={email} />

          <InterestLinkCard />

          <Link className="dashboard-card account-shortcut" href="/members/refer-a-friend">
            <span>Refer a friend</span>
            <h2>Invite a friend to join</h2>
            <p>Send a friend an email invitation with a link to the Join us page.</p>
            <strong>Refer a friend →</strong>
          </Link>

          <Link className="dashboard-card account-shortcut" href="/members/profile">
            <span>My Account</span>
            <h2>Membership, billing and settings</h2>
            <p>Your membership, payments, communication choices, privacy, password and account deletion.</p>
            <strong>Open My Account →</strong>
          </Link>

          {initial.isAdmin && (
            <Link className="dashboard-card account-shortcut" href="/members/admin">
              <span>Team only</span>
              <h2>Member progress, questionnaires and messages</h2>
              <p>Read-only access to members’ progress, answers and private messages, plus book review moderation.</p>
              <strong>Open team area →</strong>
            </Link>
          )}
        </div>
      </div>
    </Layout>
  );
}
