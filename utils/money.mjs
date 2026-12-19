// Money helpers shared by the team area (browser) and the server.
// Prices are typed and shown in pounds and pence; Stripe and the database
// store whole minor units (pence), so £4.99 is stored as 499.

// "4.99", "£4.99", "4", "4.5" → 499, 499, 400, 450. Anything else → NaN.
export function toMinorUnits(value) {
  const text = String(value ?? '').trim().replace(/^£\s*/, '').replace(/,/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return Number.NaN;
  const [pounds, pence = ''] = text.split('.');
  return Number(pounds) * 100 + Number(pence.padEnd(2, '0'));
}

// 499 → "4.99" (for form fields).
export const toPounds = (minor) => (Number.isInteger(Number(minor)) && minor !== null && minor !== '' ? (Number(minor) / 100).toFixed(2) : '');

// 499, 'gbp' → "£4.99".
export const formatMoney = (minor, currency = 'gbp') => new Intl.NumberFormat('en-GB', { style: 'currency', currency: String(currency || 'gbp').toUpperCase() }).format((Number(minor) || 0) / 100);
