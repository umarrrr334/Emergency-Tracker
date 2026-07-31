'use client';

import { useState, useEffect, useRef } from 'react';
import { Activity, ShieldAlert, Radio, Clock, MapPin, Database, Send, Plus, X, LocateFixed, Navigation } from 'lucide-react';
import Map, { Marker } from 'react-map-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

const API_WS_URL = process.env.NEXT_PUBLIC_API_URL?.replace('http', 'ws') || 'ws://localhost:8000';
const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || '';

interface EmergencyEvent {
  id: string;
  time: string;
  request: {
    description: string;
    latitude: number;
    longitude: number;
  };
  triage: {
    category: string;
    severity: number;
    confidence: number;
  };
  top_recommendation: any;
  recommendations: any[];
}

export default function Dashboard() {
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const ws = useRef<WebSocket | null>(null);

  const [viewState, setViewState] = useState({
    longitude: -122.4194, 
    latitude: 37.7749,
    zoom: 12
  });

  // Real-time GPS location
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  
  // Simulator State
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simText, setSimText] = useState("There is a massive fire on the 3rd floor!");
  const [simLocation, setSimLocation] = useState({ lat: 37.7749, lng: -122.4194 });
  const [isSending, setIsSending] = useState(false);

  // Get user's real GPS location on mount, with IP fallback
  useEffect(() => {
    setLocationStatus('loading');

    const applyLocation = (lat: number, lng: number) => {
      setUserLocation({ lat, lng });
      setSimLocation({ lat, lng });
      setViewState(prev => ({ ...prev, latitude: lat, longitude: lng, zoom: 14 }));
      setLocationStatus('success');
    };

    const tryIpFallback = async () => {
      try {
        const res = await fetch('https://ipapi.co/json/');
        const data = await res.json();
        if (data.latitude && data.longitude) {
          applyLocation(data.latitude, data.longitude);
        } else {
          setLocationStatus('error');
        }
      } catch {
        setLocationStatus('error');
      }
    };

    if (!navigator.geolocation) {
      tryIpFallback();
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        applyLocation(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        // err is a GeolocationPositionError — log its message properly
        console.warn(`GPS unavailable (code ${err.code}): ${err.message}. Falling back to IP location.`);
        tryIpFallback();
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const [simError, setSimError] = useState<string | null>(null);

  const triggerEmergency = async () => {
    setIsSending(true);
    setSimError(null);
    try {
      const apiUrl = API_WS_URL.replace('ws://', 'http://').replace('wss://', 'https://');
      const response = await fetch(`${apiUrl}/triage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: simText,
          latitude: simLocation.lat,
          longitude: simLocation.lng
        })
      });

      if (!response.ok) {
        throw new Error(`Server responded with ${response.status}`);
      }

      const result = await response.json();

      // Directly add the event to the dashboard from the HTTP response
      // This ensures events appear even if WebSocket is disconnected
      const newEvent: EmergencyEvent = {
        id: Math.random().toString(36).substr(2, 9),
        time: new Date().toLocaleTimeString(),
        request: {
          description: simText,
          latitude: simLocation.lat,
          longitude: simLocation.lng
        },
        triage: result.triage_result,
        top_recommendation: result.recommendations?.[0] || null,
        recommendations: result.recommendations || []
      };

      setEvents(prev => {
        // Avoid duplicates if WS also pushes the same event
        const isDuplicate = prev.some(
          e => e.request.description === newEvent.request.description && e.time === newEvent.time
        );
        if (isDuplicate) return prev;
        return [newEvent, ...prev].slice(0, 50);
      });

      // Pan the map to the event location
      setViewState(prev => ({
        ...prev,
        latitude: simLocation.lat,
        longitude: simLocation.lng,
        zoom: 14
      }));

      setSimulatorOpen(false);
    } catch (e: any) {
      console.error("Failed to send emergency:", e);
      setSimError(e?.message || "Failed to connect to backend. Is the server running?");
    }
    setIsSending(false);
  };

  useEffect(() => {
    // Connect to WebSocket
    ws.current = new WebSocket(`${API_WS_URL}/ws/dashboard`);
    
    ws.current.onopen = () => {
      setConnected(true);
    };

    ws.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'new_emergency') {
          const newEvent: EmergencyEvent = {
            id: Math.random().toString(36).substr(2, 9),
            time: new Date().toLocaleTimeString(),
            ...data.data
          };
          setEvents(prev => [newEvent, ...prev].slice(0, 50)); // Keep last 50
        }
      } catch (e) {
        console.error("Error parsing WS message", e);
      }
    };

    ws.current.onclose = () => {
      setConnected(false);
    };

    return () => {
      ws.current?.close();
    };
  }, []);

  const getSeverityBadge = (severity: number) => {
    if (severity > 0.8) return 'bg-red-500 text-white';
    if (severity > 0.5) return 'bg-orange-500 text-white';
    return 'bg-green-500 text-white';
  };

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-200 font-mono">
      {/* Header */}
      <header className="bg-slate-900 border-b border-slate-800 p-4 flex justify-between items-center z-10 shadow-md">
        <div className="flex items-center gap-3">
          <ShieldAlert className="text-red-500 w-6 h-6" />
          <h1 className="text-xl font-bold tracking-wider text-white">RAPIDAID COMMAND CENTER</h1>
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold">
          {/* GPS Status Badge */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${
            locationStatus === 'success' ? 'bg-green-950 border-green-700 text-green-400' :
            locationStatus === 'loading' ? 'bg-yellow-950 border-yellow-700 text-yellow-400' :
            locationStatus === 'error' ? 'bg-red-950 border-red-700 text-red-400' :
            'bg-slate-800 border-slate-700 text-slate-400'
          }`}>
            <LocateFixed className={`w-3.5 h-3.5 ${locationStatus === 'loading' ? 'animate-spin' : ''}`} />
            <span>{
              locationStatus === 'success' ? 'GPS LOCKED' :
              locationStatus === 'loading' ? 'ACQUIRING GPS...' :
              locationStatus === 'error' ? 'GPS UNAVAILABLE' : 'GPS IDLE'
            }</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${connected ? 'bg-green-400' : 'bg-red-400'}`}></span>
              <span className={`relative inline-flex rounded-full h-3 w-3 ${connected ? 'bg-green-500' : 'bg-red-500'}`}></span>
            </span>
            <span className={connected ? 'text-green-400' : 'text-red-400'}>
              {connected ? 'WS CONNECTED' : 'WS DISCONNECTED'}
            </span>
          </div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Event Log Sidebar */}
        <div className="w-1/3 bg-slate-900 border-r border-slate-800 flex flex-col h-full shadow-2xl z-10">
          <div className="p-4 border-b border-slate-800 bg-slate-900 flex items-center justify-between">
             <h2 className="text-sm font-bold text-slate-400 tracking-widest flex items-center gap-2">
               <Radio className="w-4 h-4" /> LIVE DISPATCH FEED
             </h2>
             <span className="text-xs bg-slate-800 px-2 py-1 rounded text-slate-300">
               {events.length} EVENTS
             </span>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
            {events.length === 0 ? (
              <div className="text-center p-8 text-slate-600 border border-dashed border-slate-700 rounded-lg">
                <Activity className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">Waiting for incoming triage requests...</p>
              </div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="bg-slate-800 border border-slate-700 rounded-lg p-4 shadow-sm hover:border-slate-600 transition-colors animate-in slide-in-from-left-2 duration-300">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded font-bold ${getSeverityBadge(ev.triage.severity)}`}>
                        SEV {ev.triage.severity.toFixed(2)}
                      </span>
                      <span className="text-xs font-bold text-slate-300 uppercase bg-slate-700 px-2 py-0.5 rounded">
                        {ev.triage.category}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {ev.time}
                    </span>
                  </div>
                  
                  <p className="text-sm text-slate-300 mb-3 line-clamp-2">"{ev.request.description}"</p>
                  
                  {ev.top_recommendation && (
                    <div className="bg-slate-900 p-2.5 rounded border border-slate-700">
                      <p className="text-xs text-slate-400 mb-1">AUTO-DISPATCH DECISION:</p>
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-blue-400 truncate max-w-[180px]">
                          {ev.top_recommendation.name}
                        </span>
                        <span className="text-xs text-orange-400 font-bold">
                          {ev.top_recommendation.simulated_load}% LOAD
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live Map Area */}
        <div className="flex-1 relative">
           {!MAPBOX_TOKEN ? (
              <div className="flex w-full h-full items-center justify-center bg-slate-950">
                <div className="text-center text-slate-500 border border-slate-800 p-8 rounded-xl bg-slate-900">
                  Mapbox token required in .env.local
                </div>
              </div>
           ) : (
             <Map
              {...viewState}
              onMove={evt => setViewState(evt.viewState)}
              mapStyle="mapbox://styles/mapbox/dark-v11"
              mapboxAccessToken={MAPBOX_TOKEN}
              style={{ width: '100%', height: '100%' }}
            >
              {/* "You Are Here" real GPS marker */}
              {userLocation && (
                <Marker longitude={userLocation.lng} latitude={userLocation.lat} anchor="center">
                  <div className="relative flex items-center justify-center">
                    <div className="absolute w-12 h-12 rounded-full bg-blue-500 opacity-20 animate-ping"></div>
                    <div className="absolute w-8 h-8 rounded-full bg-blue-500 opacity-30 animate-pulse"></div>
                    <div className="w-4 h-4 rounded-full bg-blue-400 border-2 border-white shadow-lg z-10"></div>
                  </div>
                </Marker>
              )}

              {events.map((ev) => (
                <Marker 
                  key={ev.id} 
                  longitude={ev.request.longitude} 
                  latitude={ev.request.latitude} 
                  anchor="bottom"
                >
                  <div className="relative group cursor-pointer">
                    <div className="absolute -inset-2 rounded-full blur-md opacity-50 bg-red-500 animate-pulse"></div>
                    <MapPin className={`w-8 h-8 relative z-10 drop-shadow-xl ${ev.triage.severity > 0.7 ? 'text-red-500' : ev.triage.severity > 0.4 ? 'text-orange-500' : 'text-green-500'}`} fill="currentColor" />
                  </div>
                </Marker>
              ))}

              {/* Render Amenities (Recommendations) */}
              {events.flatMap((ev) => ev.recommendations || []).map((rec, i) => (
                <Marker
                  key={`rec-${rec.id}-${i}`}
                  longitude={rec.longitude}
                  latitude={rec.latitude}
                  anchor="bottom"
                >
                  <div className="relative group cursor-pointer">
                    <Database className="w-5 h-5 text-blue-400 relative z-10 drop-shadow-md hover:text-blue-300 transition-colors" fill="currentColor" />
                    {/* Tooltip on hover */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block w-48 bg-slate-800 text-white text-xs p-2 rounded shadow-xl border border-slate-700 z-50">
                      <p className="font-bold text-blue-300">{rec.name}</p>
                      <p className="text-slate-400 capitalize">{rec.type}</p>
                      <p className="text-slate-400 mt-1">{rec.distance_km} km away</p>
                    </div>
                  </div>
                </Marker>
              ))}

              {simulatorOpen && (
                <Marker longitude={simLocation.lng} latitude={simLocation.lat} anchor="bottom" draggable onDragEnd={(e) => setSimLocation({ lat: e.lngLat.lat, lng: e.lngLat.lng })}>
                  <div className="relative cursor-move">
                    <div className="absolute -inset-2 rounded-full blur-md opacity-75 bg-blue-500 animate-ping"></div>
                    <MapPin className="w-10 h-10 text-blue-400 relative z-10" fill="currentColor" />
                  </div>
                </Marker>
              )}
            </Map>
           )}

           {/* Re-center on GPS button */}
           {userLocation && (
             <button
               onClick={() => setViewState(prev => ({ ...prev, latitude: userLocation.lat, longitude: userLocation.lng, zoom: 14 }))}
               className="absolute top-4 right-4 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-blue-400 rounded-full p-3 shadow-xl transition-all"
               title="Re-center on my location"
             >
               <Navigation className="w-5 h-5" />
             </button>
           )}

           {/* Simulator Overlay */}
           {!simulatorOpen && (
             <button onClick={() => { setSimulatorOpen(true); setSimError(null); }} className="absolute bottom-6 right-6 bg-blue-600 hover:bg-blue-500 text-white rounded-full shadow-2xl p-4 flex items-center gap-2 transition-all">
               <Plus className="w-5 h-5" />
               <span className="font-bold tracking-wider text-sm">SIMULATE EVENT</span>
             </button>
           )}

           {simulatorOpen && (
             <div className="absolute bottom-6 right-6 w-96 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 animate-in slide-in-from-bottom-5">
               <div className="flex justify-between items-center mb-4">
                 <h3 className="font-bold tracking-wider text-blue-400 flex items-center gap-2">
                   <ShieldAlert className="w-4 h-4" /> EMERGENCY SIMULATOR
                 </h3>
                 <button onClick={() => setSimulatorOpen(false)} className="text-slate-500 hover:text-white"><X className="w-5 h-5" /></button>
               </div>
               
               <p className="text-xs text-slate-400 mb-3">Drag the blue pin on the map to set location, then describe the emergency.</p>
               
               <textarea 
                 className="w-full bg-slate-800 border border-slate-700 rounded p-3 text-sm text-white mb-4 focus:outline-none focus:border-blue-500 resize-none h-24"
                 value={simText}
                 onChange={(e) => setSimText(e.target.value)}
                 placeholder="Describe the emergency here..."
               />

               {simError && (
                 <div className="mb-3 p-3 bg-red-900/50 border border-red-700 rounded text-xs text-red-300">
                   ⚠ {simError}
                 </div>
               )}
               
               <button 
                 onClick={triggerEmergency} 
                 disabled={isSending}
                 className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold py-3 rounded flex justify-center items-center gap-2 transition-colors"
               >
                 {isSending ? <Activity className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                 {isSending ? "DISPATCHING..." : "DISPATCH AI TRIAGE"}
               </button>
             </div>
           )}
        </div>
      </div>
    </div>
  );
}
