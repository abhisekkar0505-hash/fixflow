import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Navigation, ShieldCheck, Radio } from 'lucide-react';

function createPinIcon(emoji, bgColor) {
  return L.divIcon({
    className: 'fixflow-custom-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:${bgColor};color:#fff;font-size:18px;border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.28);">${emoji}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function calcDistanceMeters(coordsA, coordsB) {
  if (!coordsA || !coordsB) return null;
  const [lng1, lat1] = coordsA;
  const [lng2, lat2] = coordsB;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export default function LiveMap({
  homeCoords, // [lng, lat] | null
  techCoords, // [lng, lat] | null
  homeLabel = 'Customer Live Location',
  techLabel = 'Assigned Worker',
  heightClass = 'h-64',
  locationSharingActive = true,
  userLiveUpdatedAt = null,
  showNavigateButton = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const homeMarkerRef = useRef(null);
  const techMarkerRef = useRef(null);
  const lineRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const centerLat = homeCoords?.[1] ?? techCoords?.[1] ?? 26.9124;
    const centerLng = homeCoords?.[0] ?? techCoords?.[0] ?? 75.7873;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      homeMarkerRef.current = null;
      techMarkerRef.current = null;
      lineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (homeCoords && homeCoords.length === 2) {
      const homeLatLng = [homeCoords[1], homeCoords[0]];
      if (!homeMarkerRef.current) {
        homeMarkerRef.current = L.marker(homeLatLng, {
          icon: createPinIcon('🏠', '#0D7A62'),
        })
          .addTo(map)
          .bindPopup(homeLabel);
      } else {
        homeMarkerRef.current.setLatLng(homeLatLng);
      }

      if (techCoords && techCoords.length === 2) {
        const techLatLng = [techCoords[1], techCoords[0]];
        if (!techMarkerRef.current) {
          techMarkerRef.current = L.marker(techLatLng, {
            icon: createPinIcon('🛠️', '#E86A33'),
          })
            .addTo(map)
            .bindPopup(techLabel);
        } else {
          techMarkerRef.current.setLatLng(techLatLng);
        }

        if (!lineRef.current) {
          lineRef.current = L.polyline([techLatLng, homeLatLng], {
            color: '#0D7A62',
            weight: 3,
            dashArray: '6 8',
            opacity: 0.75,
          }).addTo(map);
        } else {
          lineRef.current.setLatLngs([techLatLng, homeLatLng]);
        }

        const bounds = L.latLngBounds([homeLatLng, techLatLng]);
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16 });
      } else {
        if (techMarkerRef.current) {
          map.removeLayer(techMarkerRef.current);
          techMarkerRef.current = null;
        }
        if (lineRef.current) {
          map.removeLayer(lineRef.current);
          lineRef.current = null;
        }
        map.setView(homeLatLng, 14);
      }
    }
  }, [homeCoords?.[0], homeCoords?.[1], techCoords?.[0], techCoords?.[1], homeLabel, techLabel]);

  const hasValidHomeCoords = Array.isArray(homeCoords) && homeCoords.length === 2;
  const distance = hasValidHomeCoords ? calcDistanceMeters(homeCoords, techCoords) : null;
  const mapsNavUrl = hasValidHomeCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${homeCoords[1]},${homeCoords[0]}`
    : null;

  if (!hasValidHomeCoords || !locationSharingActive) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-6 text-center">
        <ShieldCheck className="h-7 w-7 text-pine-700" />
        <p className="mt-2 text-xs font-extrabold text-ink">
          Live Location Sharing Off / Paused
        </p>
        <p className="mt-1 max-w-sm text-[11px] text-slate-600">
          For user privacy, live GPS sharing only activates after worker assignment with your explicit consent, and stops immediately when paused, completed, or cancelled.
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEECE6] bg-[#FAF9F6] px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <Radio className="h-3.5 w-3.5 animate-pulse" />
            Live Sharing Active
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2.5 w-2.5 rounded-full bg-pine-600" /> Customer Pin
          </span>
          {techCoords && (
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="h-2.5 w-2.5 rounded-full bg-terracotta-500" /> Worker Pin
            </span>
          )}
          {userLiveUpdatedAt && (
            <span className="text-[10px] text-slate-500">
              Updated {new Date(userLiveUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {distance !== null && (
            <span className="rounded-full bg-pine-50 px-2.5 py-0.5 font-semibold text-pine-700">
              {distance <= 150
                ? `At Doorstep (${distance}m)`
                : distance < 1000
                ? `${distance}m away`
                : `${(distance / 1000).toFixed(2)} km away`}
            </span>
          )}
          {showNavigateButton && mapsNavUrl && (
            <a
              href={mapsNavUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-pine-700"
            >
              <Navigation className="h-3.5 w-3.5" />
              Navigate to Customer
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
