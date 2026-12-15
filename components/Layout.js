import Navigation from './Navigation';
import Footer from './Footer';
import MembershipInvite from './membership/MembershipInvite';
import Promotion,{ usePromotion } from './education/Promotion';

export default function Layout({ children }) {
  const campaign=usePromotion();
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Navigation />
      {/* Guest-only invitation: a small banner below the navigation, and a one-off pop-up. */}
      <Promotion campaign={campaign} />
      <MembershipInvite suppressBanner={Boolean(campaign)} />
      <main id="main-content" className="site-main">
        {children}
      </main>
      <Footer />
    </div>
  );
}
