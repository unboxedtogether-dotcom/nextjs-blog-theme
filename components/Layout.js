import Navigation from './Navigation';
import Footer from './Footer';
import MembershipInvite from './membership/MembershipInvite';
import Promotion,{ usePromotion } from './education/Promotion';
import CampaignBanner, { useCampaignBanner } from './barcode/CampaignBanner';

export default function Layout({ children }) {
  const promotion=usePromotion();
  const challengeBanner=useCampaignBanner();
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Navigation />
      {/* One banner slot: the Barcode Challenge campaign first, then a featured
          guide, then the guest invitation. The invitation pop-up is separate. */}
      <CampaignBanner banner={challengeBanner} />
      {!challengeBanner.show && <Promotion {...promotion} />}
      <MembershipInvite suppressBanner={challengeBanner.show || Boolean(promotion.campaign)} />
      <main id="main-content" className="site-main">
        {children}
      </main>
      <Footer />
    </div>
  );
}
