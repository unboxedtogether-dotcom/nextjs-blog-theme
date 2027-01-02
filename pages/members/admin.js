import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { useMemberData } from '../../utils/use-member-data';
import BrandLoader from '../../components/BrandLoader';
import AdminShell, { sectionIndex } from '../../components/members/AdminShell';
import AdminReviews from '../../components/members/AdminReviews';
import AdminProgress from '../../components/members/AdminProgress';
import AdminAccess from '../../components/members/AdminAccess';
import AdminMemberTypes from '../../components/members/AdminMemberTypes';
import AdminProspects from '../../components/members/AdminProspects';
import AdminOverview from '../../components/members/AdminOverview';
import AdminAttention from '../../components/members/AdminAttention';
import AdminMembers from '../../components/members/AdminMembers';
import AdminMemberRecord from '../../components/members/AdminMemberRecord';
import AdminEmails from '../../components/members/AdminEmails';
import AdminReferrals from '../../components/members/AdminReferrals';
import AdminMessages from '../../components/members/AdminMessages';
import AdminQuestionnaires from '../../components/members/AdminQuestionnaires';
import AdminFoodLibrary from '../../components/members/AdminFoodLibrary';
import AdminBarcodeChallenge, { Testimonials } from '../../components/members/AdminBarcodeChallenge';
import AdminFoodNetwork from '../../components/members/AdminFoodNetwork';
import AdminKnowledge from '../../components/members/AdminKnowledge';
import AdminSystemStatus from '../../components/members/AdminSystemStatus';
import { AdminEducation, AdminEducationSales, AdminSubscriptions } from '../../components/education/AdminEducation';

// Address parameters a section can be opened with (from a dashboard card,
// a Needs Attention item or a bookmark).
const passThrough = ['member', 'filter', 'status', 'kind', 'topic', 'support', 'days', 'milestone', 'readiness', 'fulfilment', 'view', 'q'];
const roleLabels = { owner: 'Owner', admin: 'Admin' };

export default function AdminArea() {
  // Lightweight permission check only: each section loads its own records,
  // so a problem in one section never locks the others.
  const { data: session, loading, error } = useMemberData('/api/admin/session');
  const router = useRouter();
  const [attention, setAttention] = useState(0);
  const [crumb, setCrumb] = useState({ id: '', name: '' });
  const query = router.isReady ? router.query : {};
  const param = (key) => (typeof query[key] === 'string' ? query[key] : '');
  const tab = sectionIndex[param('tab')] ? param('tab') : 'overview';
  const memberId = param('member');

  // The open section and its filters live in the address, so the browser's
  // back and forward buttons and reloads keep the admin where they were.
  const navigate = useCallback((next) => {
    const params = Object.fromEntries(Object.entries({ ...next }).filter(([key, value]) => value && (key === 'tab' || passThrough.includes(key))));
    router.push({ pathname: '/members/admin', query: params }, undefined, { shallow: true });
    window.scrollTo({ top: 0 });
  }, [router]);
  const openMember = useCallback((id) => navigate({ tab: 'members', member: id }), [navigate]);

  // Keeps the Needs Attention badge current after any action elsewhere.
  const refreshAttention = useCallback(() => {
    fetch('/api/admin/dashboard?view=attention').then((response) => (response.ok ? response.json() : null)).then((data) => { if (data) setAttention(data.total); }).catch(() => {});
  }, []);
  useEffect(() => { if (session && !['overview', 'attention'].includes(tab)) refreshAttention(); }, [session, tab, router.asPath, refreshAttention]);
  const nameMember = useCallback((name) => setCrumb({ id: memberId, name }), [memberId]);

  const sectionKey = router.asPath;
  const render = () => {
    switch (tab) {
      case 'overview': return <AdminOverview onNavigate={navigate} onAttention={setAttention} />;
      case 'attention': return <AdminAttention onNavigate={navigate} onAttention={setAttention} />;
      case 'members': return memberId
        ? <AdminMemberRecord key={memberId} id={memberId} onName={nameMember} onNavigate={navigate} onClose={() => navigate({ tab: 'members' })} onChanged={refreshAttention} />
        : <AdminMembers key={sectionKey} initialFilter={param('filter') || 'all'} initialQuery={param('q')} onOpenMember={openMember} onChanged={refreshAttention} />;
      case 'prospects': return <AdminProspects key={sectionKey} initialSupport={param('support')} />;
      case 'questionnaires': return <AdminQuestionnaires key={sectionKey} initialFilter={param('filter')} onOpenMember={openMember} />;
      case 'progress': return <AdminProgress key={sectionKey} initialView={param('view')} initialFilter={param('filter')} onOpenMember={openMember} onChanged={refreshAttention} />;
      case 'barcode': return <AdminBarcodeChallenge view="overview" onNavigate={navigate} />;
      case 'barcode_participation': return <AdminBarcodeChallenge view="participation" onNavigate={navigate} />;
      case 'barcode_guide': return <AdminBarcodeChallenge view="guide" onNavigate={navigate} />;
      case 'barcode_checkins': return <AdminBarcodeChallenge view="checkins" onNavigate={navigate} />;
      case 'barcode_results': return <AdminBarcodeChallenge view="results" onNavigate={navigate} />;
      case 'testimonials': return <Testimonials key={sectionKey} initialStatus={param('status')} onChanged={refreshAttention} />;
      case 'messages': return <AdminMessages key={sectionKey} initialStatus={param('status')} initialTopic={param('topic')} onOpenMember={openMember} onChanged={refreshAttention} />;
      case 'emails': return <AdminEmails key={sectionKey} initialFilters={{ status: param('status'), kind: param('kind'), days: param('days') }} onOpenMember={openMember} />;
      case 'referrals': return <AdminReferrals key={sectionKey} initialMilestone={param('milestone') || 'created'} onOpenMember={openMember} />;
      case 'education': return <AdminEducation key={sectionKey} section="Products" readinessFilter={param('readiness')} />;
      case 'plans': return <AdminEducation key={sectionKey} section="Membership plans" />;
      case 'complimentary': return <AdminEducation key={sectionKey} section="Complimentary access" />;
      case 'promotions': return <AdminEducation key={sectionKey} section="Promotions" />;
      case 'navigation': return <AdminEducation key={sectionKey} section="Navigation" />;
      case 'sales': return <AdminEducationSales key={sectionKey} initialFilters={{ status: param('status'), fulfilment: param('fulfilment') }} onOpenMember={openMember} />;
      case 'subscriptions': return <AdminSubscriptions key={sectionKey} initialFilters={{ status: param('status') }} onOpenMember={openMember} />;
      case 'knowledge': return <AdminKnowledge />;
      case 'food': return <AdminFoodLibrary />;
      case 'food_network': return <AdminFoodNetwork key={sectionKey} initialStatus={param('status')} />;
      case 'reviews': return <AdminReviews key={sectionKey} initialStatus={param('status')} onChanged={refreshAttention} />;
      case 'types': return <AdminMemberTypes onOpenMember={openMember} />;
      case 'access': return <AdminAccess view="allowlist" />;
      case 'audit': return <AdminAccess view="audit" />;
      case 'status': return <AdminSystemStatus />;
      default: return null;
    }
  };

  return (
    <Layout>
      <SEO title="Team area | Unboxed Together" description="Restricted team administration area." path="/members/admin" />
      <Head><meta name="robots" content="noindex, nofollow" /></Head>
      <div className="member-page admin-page">
        {loading && !error && <BrandLoader label="Checking your team access…" />}
        {error && (
          <section className="profile-panel admin-denied">
            <h1>Team area</h1>
            <p className="onboarding-error" role="alert">{error}</p>
            <p><Link href="/members">Return to your member dashboard</Link></p>
          </section>
        )}
        {session && (
          <AdminShell current={tab} onSelect={(key) => navigate({ tab: key })} attention={attention} crumbs={tab === 'members' && memberId ? [crumb.id === memberId && crumb.name ? crumb.name : 'Member record'] : []} roleLabel={roleLabels[session.role]}>
            <p className="admin-confidential">Confidential. Member records are read-only and every view, note, reminder and export is recorded. Never copy answers into email.</p>
            {render()}
          </AdminShell>
        )}
      </div>
    </Layout>
  );
}
