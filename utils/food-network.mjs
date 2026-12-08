// The Unboxed Together Local Food Network: categories, filters and the
// distance maths. Shared by the public pages, the team area and the server.

export const supplierCategories = [
  ['farm', 'Farm'],
  ['farm_shop', 'Farm shop'],
  ['butcher', 'Independent butcher'],
  ['grass_fed_meat', 'Grass-fed meat supplier'],
  ['organic_grower', 'Organic grower'],
  ['fruit_veg', 'Fruit and vegetable grower'],
  ['dairy', 'Local dairy'],
  ['eggs', 'Egg supplier'],
  ['fishmonger', 'Fishmonger'],
  ['bakery', 'Independent bakery'],
  ['sourdough', 'Sourdough producer'],
  ['farmers_market', "Farmers' market"],
  ['honey', 'Local honey producer'],
  ['csa', 'Community-supported agriculture scheme'],
  ['other', 'Other independent food producer'],
];
export const categoryLabel = Object.fromEntries(supplierCategories);

export const productOptions = ['Meat', 'Poultry', 'Eggs', 'Milk and dairy', 'Cheese', 'Fish and seafood', 'Vegetables', 'Fruit', 'Bread', 'Flour and grains', 'Honey', 'Preserves', 'Herbs', 'Ready meals', 'Veg boxes'];

// Practices only appear as filters when recorded on a listing, each marked
// as verified (by Unboxed Together or an accreditation body) or declared.
export const practiceOptions = [
  ['pasture_raised', 'Pasture-raised animals'],
  ['grass_fed', 'Grass-fed'],
  ['free_range', 'Free-range'],
  ['organic_certified', 'Certified organic'],
  ['regenerative', 'Regenerative practices'],
  ['no_dig', 'No-dig growing'],
  ['seasonal', 'Seasonal produce'],
  ['own_produce', 'Sells own produce'],
  ['local_abattoir', 'Local processing'],
  ['simple_ingredients', 'Short ingredient lists'],
];
export const practiceLabel = Object.fromEntries(practiceOptions);

export const distanceOptions = [5, 10, 25, 50, 100];

export const applicationStatuses = [
  ['submitted', 'Submitted'],
  ['under_review', 'Under review'],
  ['info_requested', 'Further information requested'],
  ['approved', 'Approved'],
  ['declined', 'Declined'],
  ['suspended', 'Suspended'],
  ['archived', 'Archived'],
];
export const supplierStatuses = [
  ['draft', 'Draft (not public)'],
  ['published', 'Published'],
  ['unpublished', 'Unpublished'],
  ['suspended', 'Suspended'],
  ['archived', 'Archived'],
];

const EARTH_RADIUS_MILES = 3958.8;
const toRad = (degrees) => (degrees * Math.PI) / 180;
// Straight-line ("as the crow flies") distance in miles.
export function distanceMiles(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const formatDistance = (miles) => (miles < 1 ? 'Under 1 mile' : `About ${Math.round(miles)} ${Math.round(miles) === 1 ? 'mile' : 'miles'}`);

export const slugify = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'supplier';

// Full UK postcode, or just the outward part ("SW1A" or "M1").
export const ukPostcodePattern = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})?$/i;

export const safeUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const candidate = /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : null;
  } catch {
    return null;
  }
};

export const directionsUrl = (supplier) => (supplier.latitude && supplier.longitude
  ? `https://www.openstreetmap.org/directions?to=${supplier.latitude}%2C${supplier.longitude}`
  : null);
