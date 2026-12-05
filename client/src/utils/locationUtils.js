export const USER_LOCATION_STORAGE_KEY = 'fixflow_user_location';
export const BOOKINGS_STORAGE_KEY = 'fixflow_bookings_v1';

export function loadSavedUserLocation() {
  try {
    const raw = localStorage.getItem(USER_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.englishAddress !== 'string' || !parsed.englishAddress.trim()) {
      return null;
    }
    return {
      englishAddress: parsed.englishAddress.trim(),
      lat: Number.isFinite(Number(parsed.lat)) ? Number(parsed.lat) : null,
      lng: Number.isFinite(Number(parsed.lng)) ? Number(parsed.lng) : null,
      source: parsed.source === 'gps' ? 'gps' : 'manual',
    };
  } catch {
    return null;
  }
}

export function saveUserLocationToStorage(loc) {
  try {
    if (!loc || !loc.englishAddress) {
      localStorage.removeItem(USER_LOCATION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      USER_LOCATION_STORAGE_KEY,
      JSON.stringify({
        englishAddress: String(loc.englishAddress).trim(),
        lat: Number.isFinite(Number(loc.lat)) ? Number(loc.lat) : null,
        lng: Number.isFinite(Number(loc.lng)) ? Number(loc.lng) : null,
        source: loc.source === 'gps' ? 'gps' : 'manual',
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadStoredBookings() {
  try {
    const raw = localStorage.getItem(BOOKINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredBookings(bookings) {
  try {
    if (!Array.isArray(bookings)) return;
    localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(bookings));
  } catch {
    // ignore storage quota errors
  }
}

export function formatEnglishNominatimAddress(data) {
  const addr = data?.address || {};
  const street = [addr.house_number, addr.road, addr.pedestrian].filter(Boolean).join(' ').trim();
  const locality =
    addr.neighbourhood ||
    addr.suburb ||
    addr.residential ||
    addr.quarter ||
    addr.village ||
    addr.town ||
    '';
  const city = addr.city || addr.state_district || addr.county || addr.town || addr.state || '';
  const pincode = addr.postcode || '';
  const summary =
    [street, locality, city, pincode].filter(Boolean).join(', ') ||
    (typeof data?.display_name === 'string'
      ? data.display_name.split(',').slice(0, 4).join(',').trim()
      : '') ||
    'Current GPS Location (Address Confirmed)';

  return {
    street,
    locality,
    city,
    pincode,
    summary,
  };
}

export async function reverseGeocodeEnglish(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&accept-language=en&addressdetails=1`,
      {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en',
        },
      }
    );
    if (!res.ok) {
      return {
        street: '',
        locality: '',
        city: '',
        pincode: '',
        summary: 'Current GPS Location (Address Confirmed)',
      };
    }
    const data = await res.json();
    return formatEnglishNominatimAddress(data);
  } catch {
    return {
      street: '',
      locality: '',
      city: '',
      pincode: '',
      summary: 'Current GPS Location (Address Confirmed)',
    };
  }
}

export function buildGoogleMapsDirectionsUrl(booking) {
  if (!booking || booking.locationSource === 'manual') return null;
  const liveCoords = booking.userLiveLocation?.coordinates;
  const svcCoords = booking.serviceLocation?.coordinates;
  const coords =
    Array.isArray(liveCoords) && liveCoords.length === 2
      ? liveCoords
      : Array.isArray(svcCoords) && svcCoords.length === 2
      ? svcCoords
      : null;
  if (!coords) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
