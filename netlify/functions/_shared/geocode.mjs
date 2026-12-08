import { ukPostcodePattern } from '../../../utils/food-network.mjs';

// UK geocoding through postcodes.io: free, no API key, open data (Ordnance
// Survey and ONS, Open Government Licence). Search terms are sent from the
// server, never stored, and the visitor's IP address is not passed on.
const BASE = 'https://api.postcodes.io';
const timeout = () => AbortSignal.timeout(5000);

async function get(path) {
  const response = await fetch(`${BASE}${path}`, { signal: timeout(), headers: { Accept: 'application/json' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Geocoding service returned ${response.status}`);
  return (await response.json()).result;
}

// Returns { lat, lng, label } or null.
export async function geocodeUk(term) {
  const value = String(term || '').trim().slice(0, 80);
  if (!value) return null;
  const postcode = value.replace(/\s+/g, ' ').toUpperCase().match(ukPostcodePattern);
  if (postcode) {
    if (postcode[2]) {
      const result = await get(`/postcodes/${encodeURIComponent(value.replace(/\s+/g, ''))}`);
      if (result) return { lat: result.latitude, lng: result.longitude, label: result.postcode };
    }
    const outcode = await get(`/outcodes/${encodeURIComponent(postcode[1])}`);
    if (outcode && outcode.latitude) return { lat: outcode.latitude, lng: outcode.longitude, label: outcode.outcode };
  }
  const places = await get(`/places?q=${encodeURIComponent(value)}&limit=5`);
  const place = Array.isArray(places) ? places.find((item) => item.latitude) : null;
  if (place) return { lat: place.latitude, lng: place.longitude, label: [place.name_1, place.county_unitary || place.region].filter(Boolean).join(', ') };
  return null;
}
