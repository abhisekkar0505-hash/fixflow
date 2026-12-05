import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  MapPin,
  LocateFixed,
  Search,
  X,
  CheckCircle2,
  AlertTriangle,
  Navigation,
} from 'lucide-react';
import { apiRequest, emitCrossTabSync } from '../api/client';
import { formatEnglishNominatimAddress, reverseGeocodeEnglish } from '../utils/locationUtils';

export default function SwiggyLocationModal({
  open,
  user,
  userLocation = null,
  onClose,
  onUserUpdated,
  onUserLocationChanged,
  notify,
}) {
  const hasUserLocCoords =
    Number.isFinite(Number(userLocation?.lat)) && Number.isFinite(Number(userLocation?.lng));
  const hasAccountCoords =
    Array.isArray(user?.location?.coordinates) && user.location.coordinates.length === 2;
  const initialLat = hasUserLocCoords
    ? Number(userLocation.lat)
    : hasAccountCoords && user?.role === 'technician'
    ? user.location.coordinates[1]
    : 20.5937;
  const initialLng = hasUserLocCoords
    ? Number(userLocation.lng)
    : hasAccountCoords && user?.role === 'technician'
    ? user.location.coordinates[0]
    : 78.9629;

  const [coords, setCoords] = useState({ lat: initialLat, lng: initialLng });
  const [hasCapturedPin, setHasCapturedPin] = useState(Boolean(userLocation || user?.role === 'technician'));
  const [locationSource, setLocationSource] = useState(userLocation?.source || 'manual');
  const [addressParts, setAddressParts] = useState({
    street: '',
    locality: '',
    city: '',
    pincode: '',
    summary: userLocation?.englishAddress || '',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [saving, setSaving] = useState(false);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const lat = Number.isFinite(Number(userLocation?.lat))
      ? Number(userLocation.lat)
      : user?.role === 'technician' && user?.location?.coordinates?.[1]
      ? user.location.coordinates[1]
      : 20.5937;
    const lng = Number.isFinite(Number(userLocation?.lng))
      ? Number(userLocation.lng)
      : user?.role === 'technician' && user?.location?.coordinates?.[0]
      ? user.location.coordinates[0]
      : 78.9629;
    setCoords({ lat, lng });
    setHasCapturedPin(Boolean(userLocation?.lat && userLocation?.lng) || user?.role === 'technician');
    setLocationSource(userLocation?.source || 'manual');
    setAddressParts((prev) => ({
      ...prev,
      summary: userLocation?.englishAddress || '',
    }));
    setGpsError('');
  }, [open, userLocation, user?.role, user?.location?.coordinates?.[0], user?.location?.coordinates?.[1]]);

  async function reverseGeocode(lat, lng) {
    setReversing(true);
    try {
      const parts = await reverseGeocodeEnglish(lat, lng);
      setAddressParts(parts);
      setHasCapturedPin(true);
      setLocationSource('gps');
    } finally {
      setReversing(false);
    }
  }

  // Initialize draggable Leaflet map when modal opens
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [coords.lat, coords.lng],
      zoom: 14,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'fixflow-drag-pin',
      html: `<div style="display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:9999px;background:#0D7A62;color:#fff;font-size:20px;border:3px solid #fff;box-shadow:0 6px 16px rgba(0,0,0,0.3);">📍</div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 38],
    });

    const marker = L.marker([coords.lat, coords.lng], {
      icon: pinIcon,
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      const nextLat = Number(pos.lat.toFixed(5));
      const nextLng = Number(pos.lng.toFixed(5));
      setCoords({ lat: nextLat, lng: nextLng });
      reverseGeocode(nextLat, nextLng);
    });

    map.on('click', (e) => {
      const nextLat = Number(e.latlng.lat.toFixed(5));
      const nextLng = Number(e.latlng.lng.toFixed(5));
      marker.setLatLng([nextLat, nextLng]);
      setCoords({ lat: nextLat, lng: nextLng });
      reverseGeocode(nextLat, nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [open]);

  // Move map pin when coords change programmatically
  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([coords.lat, coords.lng]);
      mapRef.current.setView([coords.lat, coords.lng], 15, { animate: true });
    }
  }, [coords.lat, coords.lng]);

  // Debounced Nominatim address autocomplete
  useEffect(() => {
    const q = searchQuery.trim();
    if (!open || q.length < 3) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=en&limit=5&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json', 'Accept-Language': 'en' } }
        );
        if (res.ok) {
          const list = await res.json();
          setSuggestions(Array.isArray(list) ? list : []);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 380);
    return () => clearTimeout(timer);
  }, [searchQuery, open]);

  if (!open) return null;

  function handleDetectGps() {
    setGpsError('');
    if (!navigator?.geolocation) {
      setGpsError('Geolocation is unavailable in this browser. Search or pick an area below.');
      return;
    }
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat: nextLat, lng: nextLng });
        await reverseGeocode(nextLat, nextLng);
        setDetecting(false);
      },
      (err) => {
        setDetecting(false);
        if (err.code === 1) {
          setGpsError(
            'Location permission denied. Turn on your device Location/GPS and allow location permission in browser settings, then click Detect Current Location again — or type/search your English address below.'
          );
        } else {
          setGpsError('Device Location/GPS signal unavailable. Turn on GPS and retry, or enter your English address below.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  function handlePickSuggestion(item) {
    const nextLat = Number(Number(item.lat).toFixed(5));
    const nextLng = Number(Number(item.lon).toFixed(5));
    const parts = formatEnglishNominatimAddress(item);
    setCoords({ lat: nextLat, lng: nextLng });
    setHasCapturedPin(true);
    setLocationSource('gps');
    setAddressParts(parts);
    setSuggestions([]);
    setSearchQuery('');
  }

  async function handleConfirmLocation() {
    const englishAddress = String(addressParts.summary || '').trim();
    if (englishAddress.length < 4) {
      setGpsError('Please share your current GPS location or enter a valid English street address.');
      return;
    }
    setSaving(true);
    try {
      const nextLoc = {
        englishAddress,
        lat: hasCapturedPin ? coords.lat : null,
        lng: hasCapturedPin ? coords.lng : null,
        source: hasCapturedPin && locationSource === 'gps' ? 'gps' : 'manual',
      };
      onUserLocationChanged?.(nextLoc);
      if (user && hasCapturedPin) {
        const res = await apiRequest('/api/auth/location', {
          method: 'PATCH',
          body: {
            lat: coords.lat,
            lng: coords.lng,
            addressLabel: englishAddress,
          },
        });
        onUserUpdated?.(res.user);
        emitCrossTabSync('LOCATION_UPDATED', res.user);
      } else {
        emitCrossTabSync('LOCATION_UPDATED', nextLoc);
      }
      notify?.(`You have shared your current location: ${englishAddress}`);
      onClose?.();
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl md:rounded-3xl md:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE5] pb-3.5">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-pine-50 px-2.5 py-0.5 text-[11px] font-extrabold text-pine-700">
              <Navigation className="h-3 w-3" /> Live Service Location
            </span>
            <h2 className="mt-1 text-lg font-extrabold text-ink sm:text-xl">
              Select or Pin Your Exact Location
            </h2>
            <p className="text-xs text-slate-500">
              Drag the map pin, search any street/locality, or click Detect Current Location to compute accurate technician distance &amp; ETA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Close location modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Detect GPS + Address Autocomplete Row */}
          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-7">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search street, area, city or pincode..."
                className="w-full rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs font-medium text-ink focus:border-pine-600 focus:bg-white focus:outline-none"
              />
              {(searching || suggestions.length > 0) && (
                <div className="absolute left-0 right-0 top-10 z-30 max-h-48 overflow-y-auto rounded-xl border border-[#DFDCD4] bg-white shadow-lg">
                  {searching ? (
                    <p className="px-3 py-2 text-xs text-slate-500">Searching OpenStreetMap...</p>
                  ) : (
                    suggestions.map((item) => (
                      <button
                        key={item.place_id}
                        type="button"
                        onClick={() => handlePickSuggestion(item)}
                        className="flex w-full items-start gap-2 border-b border-[#F2EFE8] px-3 py-2 text-left text-xs hover:bg-pine-50 last:border-b-0"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" />
                        <span className="line-clamp-2 text-ink">{item.display_name}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDetectGps}
              disabled={detecting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60 sm:col-span-5"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span>{detecting ? 'Detecting GPS...' : 'Detect Current Location'}</span>
            </button>
          </div>

          {gpsError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{gpsError}</span>
            </div>
          )}

          {/* Interactive Draggable Pin Map */}
          <div className="overflow-hidden rounded-2xl border border-[#DFDCD4]">
            <div ref={mapContainerRef} className="h-56 w-full sm:h-64" />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECE9E1] bg-[#FAF9F6] px-3.5 py-2 text-[11px] text-slate-600">
              <span>Tip: Drag the green pin or tap anywhere on the map to update your English street address.</span>
              <span className="font-semibold text-pine-700">English Address Only</span>
            </div>
          </div>

          {/* Parsed Street, Locality, City, Pincode */}
          <div className="rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-pine-800">
                <CheckCircle2 className="h-3.5 w-3.5" /> English Service Address
              </span>
              {reversing && <span className="text-[11px] text-slate-500">Fetching English address...</span>}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div className="rounded-lg bg-white p-2 border border-[#ECE9E1]">
                <span className="block text-[10px] font-bold uppercase text-slate-400">Street</span>
                <span className="font-semibold text-ink">{addressParts.street || '—'}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#ECE9E1]">
                <span className="block text-[10px] font-bold uppercase text-slate-400">Locality</span>
                <span className="font-semibold text-ink">{addressParts.locality || '—'}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#ECE9E1]">
                <span className="block text-[10px] font-bold uppercase text-slate-400">City</span>
                <span className="font-semibold text-ink">{addressParts.city || '—'}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#ECE9E1]">
                <span className="block text-[10px] font-bold uppercase text-slate-400">Pincode</span>
                <span className="font-semibold text-ink">{addressParts.pincode || '—'}</span>
              </div>
            </div>

            <input
              type="text"
              value={addressParts.summary}
              onChange={(e) => setAddressParts((prev) => ({ ...prev, summary: e.target.value }))}
              placeholder="Or type your full street, area & city in English..."
              className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs font-semibold text-ink"
            />
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleConfirmLocation}
            className="w-full rounded-2xl bg-pine-600 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            {saving ? 'Saving Location...' : 'Confirm Service Location'}
          </button>
        </div>
      </div>
    </div>
  );
}
