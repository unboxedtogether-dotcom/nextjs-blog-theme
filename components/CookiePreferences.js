import { useSyncExternalStore } from 'react';
import { isAnalyticsProduction } from '../utils/analytics.mjs';

const subscribeToProductionContext = () => () => {};
const serverProductionContext = () => false;

// Reopens the consent panel (components/Analytics.js) from the footer.
export default function CookiePreferences() {
  const available = useSyncExternalStore(subscribeToProductionContext, isAnalyticsProduction, serverProductionContext);
  if (!available) return null;
  return <button type="button" className="analytics-preferences" onClick={() => window.dispatchEvent(new Event('ut-cookie-settings'))}>Cookie preferences</button>;
}
