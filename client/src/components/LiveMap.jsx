import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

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
  homeCoords, // [lng, lat]
  techCoords, // [lng, lat] | null
  homeLabel = 'Customer Home',
  techLabel = 'Assigned Worker',
  heightClass = 'h-64',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const homeMarkerRef = useRef(null);
  const techMarkerRef = useRef(null);
  const lineRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const centerLat = homeCoords?.[1] ?? 26.9124;
    const centerLng = homeCoords?.[0] ?? 75.7873;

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
    if (!map || !homeCoords) return;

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
  }, [homeCoords?.[0], homeCoords?.[1], techCoords?.[0], techCoords?.[1], homeLabel, techLabel]);

  const distance = calcDistanceMeters(homeCoords, techCoords);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEECE6] bg-[#FAF9F6] px-3.5 py-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="h-2.5 w-2.5 rounded-full bg-pine-600" /> Home Pin
          </span>
          {techCoords && (
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="h-2.5 w-2.5 rounded-full bg-terracotta-500" /> Worker Live GPS
            </span>
          )}
        </div>
        {distance !== null && (
          <span className="rounded-full bg-pine-50 px-2.5 py-0.5 font-semibold text-pine-700">
            {distance <= 100
              ? `At Doorstep (${distance}m)`
              : distance < 1000
              ? `${distance}m away`
              : `${(distance / 1000).toFixed(2)} km away`}
          </span>
        )}
      </div>
    </div>
  );
}
