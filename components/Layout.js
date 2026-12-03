import Navigation from './Navigation';
import Footer from './Footer';
import MembershipInvite from './membership/MembershipInvite';

export default function Layout({ children }) {
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Navigation />
      {/* Guest-only invitation: a small banner below the navigation, and a one-off pop-up. */}
      <MembershipInvite />
      <main id="main-content" className="site-main">
        {children}
      </main>
      <Footer />
    </div>
  );
}
