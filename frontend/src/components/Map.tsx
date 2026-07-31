'use client';

import { useState, useEffect } from 'react';
import Map, { Marker, NavigationControl, Popup, Source, Layer } from 'react-map-gl';
import type { LineLayer } from 'react-map-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Navigation, AlertCircle, ExternalLink } from 'lucide-react';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || '';

export interface Facility {
  id: string;
  name: string;
  type: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  simulated_load: number;
  phone?: string;
  score: number;
}

interface MapViewProps {
  userLocation?: { lat: number; lng: number } | null;
  incidentLocation?: { lat: number; lng: number } | null;
  recommendations?: Facility[];
}

const TYPE_META: Record<string, { emoji: string; color: string; label: string }> = {
  hospital:     { emoji: '🏥', color: '#22c55e', label: 'Hospital' },
  fire_station: { emoji: '🚒', color: '#f97316', label: 'Fire Station' },
  police:       { emoji: '🚓', color: '#3b82f6', label: 'Police' },
  clinic:       { emoji: '⚕️', color: '#a855f7', label: 'Clinic' },
  pharmacy:     { emoji: '💊', color: '#06b6d4', label: 'Pharmacy' },
  restaurant:   { emoji: '🍽️', color: '#f43f5e', label: 'Restaurant' },
  cafe:         { emoji: '☕', color: '#d97706', label: 'Cafe' },
  bank:         { emoji: '🏦', color: '#eab308', label: 'Bank' },
  atm:          { emoji: '🏧', color: '#10b981', label: 'ATM' },
  supermarket:  { emoji: '🛒', color: '#8b5cf6', label: 'Supermarket' },
  park:         { emoji: '🌳', color: '#84cc16', label: 'Park' },
  hotel:        { emoji: '🏨', color: '#6366f1', label: 'Hotel' },
  school:       { emoji: '🏫', color: '#ec4899', label: 'School' },
  gas:          { emoji: '⛽', color: '#f97316', label: 'Gas Station' },
  pub:          { emoji: '🍺', color: '#fbbf24', label: 'Pub' },
  bar:          { emoji: '🍸', color: '#ec4899', label: 'Bar' },
  fast_food:    { emoji: '🍔', color: '#ef4444', label: 'Fast Food' },
};

function getMeta(type: string) {
  const normType = type.toLowerCase();
  for (const key in TYPE_META) {
      if (normType.includes(key)) return TYPE_META[key];
  }
  return { emoji: '📍', color: '#94a3b8', label: type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) };
}

function getLoadColor(load: number) {
  if (load > 80) return '#ef4444';
  if (load > 60) return '#f97316';
  return '#22c55e';
}

export default function MapView({ userLocation, incidentLocation, recommendations = [] }: MapViewProps) {
  const [viewState, setViewState] = useState({ longitude: 77.209, latitude: 28.6139, zoom: 13 });
  const [selected, setSelected] = useState<Facility | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (incidentLocation) {
      setViewState(v => ({ ...v, longitude: incidentLocation.lng, latitude: incidentLocation.lat, zoom: 14 }));
    } else if (userLocation) {
      setViewState(v => ({ ...v, longitude: userLocation.lng, latitude: userLocation.lat, zoom: 14 }));
    }
  }, [userLocation, incidentLocation]);

  // Build GeoJSON routes from incident to each facility
  const routeGeoJSON = incidentLocation && recommendations.length > 0 ? {
    type: 'FeatureCollection' as const,
    features: recommendations.slice(0, 5).map((fac, i) => ({
      type: 'Feature' as const,
      properties: { rank: i },
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [incidentLocation.lng, incidentLocation.lat],
          [fac.longitude, fac.latitude],
        ],
      },
    })),
  } : null;

  const routeLayer: LineLayer = {
    id: 'routes',
    type: 'line',
    paint: {
      'line-color': ['case', ['==', ['get', 'rank'], 0], '#22c55e', '#3b82f6'],
      'line-width': ['case', ['==', ['get', 'rank'], 0], 2.5, 1.2],
      'line-dasharray': [2, 3],
      'line-opacity': ['case', ['==', ['get', 'rank'], 0], 0.9, 0.4],
    },
  };

  const openGoogleMaps = (fac: Facility) => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${fac.latitude},${fac.longitude}&travelmode=driving`;
    window.open(url, '_blank');
  };

  const openDirectionsFromUser = (fac: Facility) => {
    if (!userLocation) { openGoogleMaps(fac); return; }
    const url = `https://www.google.com/maps/dir/${userLocation.lat},${userLocation.lng}/${fac.latitude},${fac.longitude}`;
    window.open(url, '_blank');
  };

  if (!MAPBOX_TOKEN) {
    return (
      <div className="flex w-full h-full items-center justify-center" style={{ background: 'var(--bg-deep)' }}>
        <div className="glass rounded-2xl p-8 max-w-sm text-center">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <h2 className="text-white font-black text-xl mb-2">Mapbox Token Required</h2>
          <p className="text-slate-400 text-sm mb-4">Add <code className="text-green-400">NEXT_PUBLIC_MAPBOX_TOKEN</code> to <code className="text-blue-400">.env.local</code></p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <Map
        {...viewState}
        onMove={e => setViewState(e.viewState)}
        mapStyle="mapbox://styles/mapbox/dark-v11"
        mapboxAccessToken={MAPBOX_TOKEN}
        style={{ width: '100%', height: '100%' }}
        onClick={() => setSelected(null)}
        fog={{ range: [0.5, 10], color: '#0d1526', 'horizon-blend': 0.05 } as any}
      >
        <NavigationControl position="bottom-right" showCompass visualizePitch />

        {/* Route lines */}
        {routeGeoJSON && (
          <Source id="routes" type="geojson" data={routeGeoJSON}>
            <Layer {...routeLayer} />
          </Source>
        )}

        {/* User GPS */}
        {userLocation && (
          <Marker longitude={userLocation.lng} latitude={userLocation.lat} anchor="center">
            <div className="relative flex items-center justify-center" style={{ width: 60, height: 60 }}>
              <div className="animate-radar absolute rounded-full border-2 border-blue-400" style={{ width: 48, height: 48 }} />
              <div className="animate-radar absolute rounded-full border border-blue-400 opacity-60" style={{ width: 48, height: 48, animationDelay: '0.7s' }} />
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#60a5fa', border: '3px solid white', boxShadow: '0 0 16px #3b82f6', zIndex: 10 }} />
            </div>
          </Marker>
        )}

        {/* Incident pulse */}
        {incidentLocation && (
          <Marker longitude={incidentLocation.lng} latitude={incidentLocation.lat} anchor="center">
            <div className="relative flex items-center justify-center" style={{ width: 70, height: 70 }}>
              <div className="animate-radar absolute rounded-full" style={{ width: 56, height: 56, background: 'rgba(239,68,68,0.2)', border: '2px solid rgba(239,68,68,0.6)' }} />
              <div className="animate-radar absolute rounded-full" style={{ width: 56, height: 56, background: 'rgba(239,68,68,0.1)', animationDelay: '0.5s' }} />
              <div style={{ width: 20, height: 20, borderRadius: '50%', background: 'linear-gradient(135deg,#ef4444,#f97316)', border: '3px solid white', boxShadow: '0 0 24px #ef4444', zIndex: 10 }} />
              <div className="absolute" style={{ top: -4, right: -4, width: 10, height: 10, borderRadius: '50%', background: '#ef4444', border: '2px solid white' }}>
                <div className="animate-ping absolute inset-0 rounded-full bg-red-500" />
              </div>
            </div>
          </Marker>
        )}

        {/* Facility markers */}
        {recommendations.map((fac, idx) => {
          const meta = getMeta(fac.type);
          const isTop = idx === 0;
          const displayName = (!fac.name || fac.name === 'Unknown Facility') ? meta.label : fac.name;
          return (
            <Marker key={fac.id} longitude={fac.longitude} latitude={fac.latitude} anchor="bottom">
              <button
                onClick={e => { e.stopPropagation(); setSelected({ ...fac, name: displayName }); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                title={displayName}
              >
                <div className="relative flex flex-col items-center" style={{ animation: `countUp 0.4s ${idx * 0.08}s both` }}>
                  {isTop && (
                    <div style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', background: '#22c55e', color: 'white', fontSize: 9, fontWeight: 900, padding: '1px 6px', borderRadius: 99, whiteSpace: 'nowrap', letterSpacing: 1 }}>
                      BEST
                    </div>
                  )}
                  <div style={{
                    width: isTop ? 44 : 36,
                    height: isTop ? 44 : 36,
                    borderRadius: '50%',
                    background: isTop ? meta.color : '#0d1526',
                    border: `2.5px solid ${isTop ? 'white' : meta.color}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: isTop ? 18 : 14,
                    boxShadow: isTop ? `0 0 20px ${meta.color}80, 0 4px 12px rgba(0,0,0,0.4)` : `0 0 8px ${meta.color}50, 0 2px 6px rgba(0,0,0,0.3)`,
                    transition: 'transform 0.2s',
                    animation: isTop ? 'float 3s ease-in-out infinite' : undefined,
                  }}>
                    {meta.emoji}
                  </div>
                  <div style={{ width: 2, height: 6, background: isTop ? meta.color : '#475569' }} />
                  {/* Name label below pin */}
                  <div style={{
                    background: isTop ? meta.color : 'rgba(13,21,38,0.92)',
                    color: isTop ? 'white' : '#cbd5e1',
                    fontSize: isTop ? 10 : 9,
                    fontWeight: isTop ? 800 : 600,
                    padding: '2px 7px',
                    borderRadius: 99,
                    whiteSpace: 'nowrap',
                    maxWidth: 130,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    border: `1px solid ${isTop ? 'rgba(255,255,255,0.3)' : meta.color + '60'}`,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
                    letterSpacing: 0.2,
                    marginTop: 1,
                  }}>
                    {displayName}
                  </div>
                </div>
              </button>
            </Marker>
          );
        })}

        {/* Facility popup */}
        {selected && (
          <Popup
            longitude={selected.longitude}
            latitude={selected.latitude}
            anchor="bottom"
            onClose={() => setSelected(null)}
            offset={52}
            closeButton
          >
            <div style={{ background: '#0d1526', borderRadius: 16, padding: 16, minWidth: 240, fontFamily: 'Inter, sans-serif' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                <span style={{ fontSize: 28 }}>{getMeta(selected.type).emoji}</span>
                <div>
                  <div style={{ fontWeight: 800, color: 'white', fontSize: 13, lineHeight: 1.3 }}>
                    {(!selected.name || selected.name === 'Unknown Facility') ? getMeta(selected.type).label : selected.name}
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase', letterSpacing: 1, marginTop: 2 }}>{getMeta(selected.type).label}</div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 12 }}>
                {[
                  { label: 'Distance', value: `${selected.distance_km} km`, color: '#60a5fa' },
                  { label: 'Load', value: `${selected.simulated_load}%`, color: getLoadColor(selected.simulated_load) },
                  { label: 'AI Rank', value: `#${selected.score}`, color: '#a855f7' },
                ].map(stat => (
                  <div key={stat.label} style={{ background: '#111c30', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: stat.color }}>{stat.value}</div>
                    <div style={{ fontSize: 9, color: '#475569', textTransform: 'uppercase', marginTop: 2 }}>{stat.label}</div>
                  </div>
                ))}
              </div>

              <button
                onClick={() => openDirectionsFromUser(selected)}
                style={{
                  width: '100%', padding: '10px', borderRadius: 12, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                  color: 'white', fontWeight: 800, fontSize: 12, letterSpacing: 0.5,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  boxShadow: '0 4px 15px rgba(34,197,94,0.4)',
                }}
              >
                <Navigation size={14} /> Navigate — Google Maps
              </button>

              {selected.phone && selected.phone !== 'N/A' && (
                <a
                  href={`tel:${selected.phone}`}
                  style={{ display: 'block', textAlign: 'center', marginTop: 8, color: '#60a5fa', fontSize: 12, fontWeight: 600 }}
                >
                  📞 {selected.phone}
                </a>
              )}
            </div>
          </Popup>
        )}
      </Map>

      {/* Legend */}
      {recommendations.length > 0 && (
        <div className="glass absolute bottom-12 left-4 rounded-2xl p-3 shadow-2xl" style={{ minWidth: 160 }}>
          <p style={{ fontSize: 9, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: 2, marginBottom: 8 }}>Legend</p>
          {[
            { dot: '#60a5fa', label: 'Your Location' },
            { dot: '#ef4444', label: 'Incident' },
            { dot: '#22c55e', label: 'Best Match' },
            { dot: '#3b82f6', label: 'Other Services' },
            { dashed: true, color: '#22c55e', label: 'Route' },
          ].map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
              {item.dashed ? (
                <div style={{ width: 16, height: 2, background: item.color, opacity: 0.8, borderRadius: 1, backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 3px, currentColor 3px, currentColor 6px)' }} />
              ) : (
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: (item as any).dot, border: '2px solid rgba(255,255,255,0.3)', flexShrink: 0 }} />
              )}
              <span style={{ fontSize: 10, color: '#94a3b8' }}>{item.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
