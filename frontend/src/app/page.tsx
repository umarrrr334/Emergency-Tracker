'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic, MicOff, Camera, Send, AlertTriangle, Activity,
  Building2, Phone, Navigation, LocateFixed, Clock,
  ChevronDown, ChevronUp, Siren, ShieldAlert, Radio,
  X, History, Star
} from 'lucide-react';
import dynamic from 'next/dynamic';
import axios from 'axios';

// Dynamically import Map to prevent SSR issues with mapbox-gl
const MapView = dynamic(() => import('@/components/Map'), { ssr: false });

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface Facility {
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

interface TriageResult {
  category: string;
  severity: number;
  confidence: number;
}

interface HistoryEntry {
  id: string;
  time: string;
  description: string;
  triage: TriageResult;
  recommendations: Facility[];
  location: { lat: number; lng: number };
}

const SEVERITY_CATEGORIES = [
  { label: 'CRITICAL', min: 0.8, color: 'text-red-400', bg: 'bg-red-950/60', border: 'border-red-700', dot: 'bg-red-500' },
  { label: 'HIGH', min: 0.5, color: 'text-orange-400', bg: 'bg-orange-950/60', border: 'border-orange-700', dot: 'bg-orange-500' },
  { label: 'MODERATE', min: 0, color: 'text-green-400', bg: 'bg-green-950/60', border: 'border-green-700', dot: 'bg-green-500' },
];

function getSeverityStyle(severity: number) {
  return SEVERITY_CATEGORIES.find(c => severity >= c.min) ?? SEVERITY_CATEGORIES[2];
}

function getTypeIcon(type: string) {
  const icons: Record<string, string> = {
    hospital: '🏥', fire_station: '🚒', police: '🚓',
    clinic: '⚕️', pharmacy: '💊',
    restaurant: '🍽️', cafe: '☕', bank: '🏦', atm: '🏧',
    supermarket: '🛒', park: '🌳', hotel: '🏨', school: '🏫',
    gas: '⛽', pub: '🍺', bar: '🍸', fast_food: '🍔'
  };
  const normType = type.toLowerCase();
  for (const key in icons) {
    if (normType.includes(key)) return icons[key];
  }
  return '📍';
}

export default function Home() {
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [triageResult, setTriageResult] = useState<TriageResult | null>(null);
  const [recommendations, setRecommendations] = useState<Facility[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedFacility, setExpandedFacility] = useState<string | null>(null);

  // Location state
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [incidentLocation, setIncidentLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [mapKey, setMapKey] = useState(0);

  // Voice state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Photo state
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // WebSocket for live updates
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // ── GPS Location ─────────────────────────────────────────────────────────────
  useEffect(() => {
    setLocationStatus('loading');

    const applyLocation = (lat: number, lng: number) => {
      setUserLocation({ lat, lng });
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
      (pos) => applyLocation(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        console.warn(`GPS (${err.code}): ${err.message} — falling back to IP`);
        tryIpFallback();
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // ── WebSocket ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const wsUrl = API_URL.replace('http', 'ws') + '/ws/dashboard';
    const connect = () => {
      const ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => { setWsConnected(false); setTimeout(connect, 3000); };
      ws.onerror = () => ws.close();
      wsRef.current = ws;
    };
    connect();
    return () => wsRef.current?.close();
  }, []);

  // ── Voice Recording ──────────────────────────────────────────────────────────
  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('Audio recording not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setRecordingSeconds(0);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        // In production: send to Whisper API. Here we append a placeholder.
        setDescription((prev) =>
          prev + (prev ? ' ' : '') + '[Voice: I need emergency assistance at my location]'
        );
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      setIsRecording(true);
      recordingTimerRef.current = setInterval(
        () => setRecordingSeconds((s) => s + 1),
        1000
      );
    } catch (err) {
      console.error('Microphone error:', err);
      alert('Could not access microphone.');
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  // ── Photo Upload ─────────────────────────────────────────────────────────────
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPhotoPreview(url);
    setDescription((prev) =>
      prev + (prev ? ' ' : '') + `[Photo attached: ${file.name}]`
    );
  };

  // ── Triage Submit ─────────────────────────────────────────────────────────────
  const handleSend = async () => {
    if (!description.trim()) return;
    setLoading(true);

    const lat = userLocation?.lat ?? 28.6139;
    const lng = userLocation?.lng ?? 77.209;

    try {
      const res = await axios.post(`${API_URL}/triage`, {
        description,
        latitude: lat,
        longitude: lng,
      });

      const triage: TriageResult = res.data.triage_result;
      const recs: Facility[] = res.data.recommendations;

      setTriageResult(triage);
      setRecommendations(recs);
      setIncidentLocation({ lat, lng });

      const entry: HistoryEntry = {
        id: Math.random().toString(36).slice(2),
        time: new Date().toLocaleTimeString(),
        description,
        triage,
        recommendations: recs,
        location: { lat, lng },
      };
      setHistory((prev) => [entry, ...prev].slice(0, 20));
      setActiveHistoryId(entry.id);
    } catch (err) {
      console.error('Triage error:', err);
      alert('Failed to connect to backend. Make sure the server is running on port 8000.');
    } finally {
      setLoading(false);
    }
  };

  const loadHistoryEntry = (entry: HistoryEntry) => {
    setTriageResult(entry.triage);
    setRecommendations(entry.recommendations);
    setIncidentLocation(entry.location);
    setDescription(entry.description);
    setActiveHistoryId(entry.id);
    setShowHistory(false);
  };

  const recenterMap = useCallback(() => {
    if (userLocation) setMapKey((k) => k + 1);
  }, [userLocation]);

  const severityStyle = triageResult ? getSeverityStyle(triageResult.severity) : null;

  return (
    <div className="flex h-screen w-full bg-slate-950 overflow-hidden font-sans">

      {/* ── SIDEBAR ──────────────────────────────────────────────────────────── */}
      <aside className="w-full max-w-sm bg-slate-900 border-r border-slate-800 flex flex-col h-full z-10 shadow-2xl">

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-9 h-9 bg-red-600 rounded-xl flex items-center justify-center shadow-lg shadow-red-900/50">
                <Siren className="w-5 h-5 text-white" />
              </div>
              <span className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-slate-900 animate-pulse" />
            </div>
            <div>
              <h1 className="text-white font-black text-lg tracking-tight leading-none">RapidAid</h1>
              <p className="text-slate-500 text-[10px] font-semibold uppercase tracking-widest">AI Emergency Response</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* GPS badge */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold border ${
              locationStatus === 'success' ? 'bg-green-950 border-green-800 text-green-400' :
              locationStatus === 'loading' ? 'bg-yellow-950 border-yellow-800 text-yellow-400' :
              'bg-red-950 border-red-800 text-red-400'
            }`}>
              <LocateFixed className={`w-3 h-3 ${locationStatus === 'loading' ? 'animate-spin' : ''}`} />
              {locationStatus === 'success' ? 'GPS ON' : locationStatus === 'loading' ? 'GPS...' : 'GPS OFF'}
            </div>
            {/* WS badge */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold border ${
              wsConnected ? 'bg-blue-950 border-blue-800 text-blue-400' : 'bg-slate-800 border-slate-700 text-slate-500'
            }`}>
              <Radio className="w-3 h-3" />
              {wsConnected ? 'LIVE' : 'OFF'}
            </div>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">

          {/* ── Input Card ── */}
          <div className="bg-slate-800/50 rounded-2xl p-4 border border-slate-700/50">
            <h2 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-blue-400" />
              Search Services or Describe Emergency
            </h2>

            <textarea
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-white focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none placeholder:text-slate-600 transition-all leading-relaxed"
              rows={4}
              placeholder="E.g., I need a coffee shop, or There's a fire on the 3rd floor..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) handleSend(); }}
            />

            {/* Photo preview */}
            {photoPreview && (
              <div className="relative mt-2 rounded-lg overflow-hidden border border-slate-700 h-20">
                <img src={photoPreview} alt="Attached" className="w-full h-full object-cover" />
                <button
                  onClick={() => { setPhotoPreview(null); }}
                  className="absolute top-1 right-1 bg-slate-900/80 rounded-full p-0.5"
                >
                  <X className="w-3.5 h-3.5 text-white" />
                </button>
              </div>
            )}

            {/* Action bar */}
            <div className="flex items-center justify-between mt-3">
              <div className="flex gap-2">
                {/* Voice */}
                <button
                  onMouseDown={startRecording}
                  onMouseUp={stopRecording}
                  onTouchStart={startRecording}
                  onTouchEnd={stopRecording}
                  className={`p-2.5 rounded-full transition-all flex items-center justify-center gap-1.5 ${
                    isRecording
                      ? 'bg-red-600 text-white animate-pulse shadow-lg shadow-red-900/50'
                      : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
                  }`}
                  title="Hold to record voice"
                >
                  {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {isRecording && <span className="text-xs font-bold">{recordingSeconds}s</span>}
                </button>

                {/* Photo */}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-full transition-all"
                  title="Attach photo"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleImageUpload} />

                {/* History */}
                <button
                  onClick={() => setShowHistory(!showHistory)}
                  className={`p-2.5 rounded-full transition-all ${
                    showHistory ? 'bg-purple-700 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
                  }`}
                  title="Triage history"
                >
                  <History className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={handleSend}
                disabled={loading || !description.trim()}
                className="flex items-center gap-2 bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2.5 rounded-full text-sm font-bold transition-all shadow-lg shadow-red-900/30 active:scale-95"
              >
                {loading ? (
                  <><Activity className="w-4 h-4 animate-spin" /><span>Analyzing...</span></>
                ) : (
                  <><span>Triage</span><Send className="w-4 h-4" /></>
                )}
              </button>
            </div>

            <p className="text-[10px] text-slate-600 mt-2 text-right">Ctrl+Enter to submit</p>
          </div>

          {/* ── History Panel ── */}
          {showHistory && (
            <div className="bg-slate-800/50 rounded-2xl border border-slate-700/50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <History className="w-3.5 h-3.5" /> Triage History
                </span>
                <span className="text-[10px] text-slate-500">{history.length} entries</span>
              </div>
              {history.length === 0 ? (
                <p className="text-slate-600 text-xs text-center py-6">No history yet</p>
              ) : (
                <div className="divide-y divide-slate-700/50 max-h-48 overflow-y-auto">
                  {history.map((entry) => {
                    const s = getSeverityStyle(entry.triage.severity);
                    return (
                      <button
                        key={entry.id}
                        onClick={() => loadHistoryEntry(entry)}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-700/50 transition-colors ${activeHistoryId === entry.id ? 'bg-slate-700/30' : ''}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${s.bg} ${s.color} border ${s.border}`}>
                            {s.label}
                          </span>
                          <span className="text-[10px] text-slate-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" />{entry.time}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 truncate">{entry.description}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Triage Result ── */}
          {triageResult && severityStyle && (
            <div className={`rounded-2xl p-4 border ${severityStyle.bg} ${severityStyle.border} animate-in fade-in slide-in-from-bottom-4 duration-500`}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className={`w-4 h-4 ${severityStyle.color}`} />
                  <span className={`font-black uppercase tracking-wider text-sm ${severityStyle.color}`}>
                    {triageResult.category}
                  </span>
                </div>
                <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full border ${severityStyle.bg} ${severityStyle.border} ${severityStyle.color}`}>
                  {severityStyle.label}
                </span>
              </div>

              {/* Severity bar */}
              <div className="mb-3">
                <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                  <span>Severity</span>
                  <span className={`font-bold ${severityStyle.color}`}>{(triageResult.severity * 100).toFixed(0)}%</span>
                </div>
                <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-1000 ${severityStyle.dot}`}
                    style={{ width: `${triageResult.severity * 100}%` }}
                  />
                </div>
              </div>

              <div className="flex justify-between text-[10px] text-slate-400">
                <span>AI Confidence</span>
                <span className="font-bold text-white">{(triageResult.confidence * 100).toFixed(0)}%</span>
              </div>
            </div>
          )}

          {/* ── Recommendations ── */}
          {recommendations.length > 0 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5" /> Ranked Services
                </h2>
                <span className="text-[10px] text-slate-500 bg-slate-800 px-2 py-0.5 rounded">{recommendations.length} found</span>
              </div>

              <div className="space-y-2">
                {recommendations.map((rec, idx) => (
                  <div
                    key={rec.id}
                    className={`bg-slate-800/50 border rounded-xl overflow-hidden cursor-pointer transition-all hover:border-slate-500 ${
                      idx === 0 ? 'border-green-700/60' : 'border-slate-700/50'
                    } ${expandedFacility === rec.id ? 'shadow-lg' : ''}`}
                    onClick={() => setExpandedFacility(expandedFacility === rec.id ? null : rec.id)}
                  >
                    <div className="flex items-center gap-3 p-3">
                      {/* Rank badge */}
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 ${
                        idx === 0 ? 'bg-green-600 text-white' : 'bg-slate-700 text-slate-300'
                      }`}>
                        {idx === 0 ? <Star className="w-3.5 h-3.5" /> : idx + 1}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-sm">{getTypeIcon(rec.type)}</span>
                          <h3 className="font-bold text-white text-xs truncate">{rec.name}</h3>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-slate-400">
                          <span className="flex items-center gap-1">
                            <Navigation className="w-3 h-3 text-blue-400" />
                            {rec.distance_km} km
                          </span>
                          <span className={`flex items-center gap-1 ${rec.simulated_load > 75 ? 'text-red-400' : 'text-orange-400'}`}>
                            <Activity className="w-3 h-3" />
                            {rec.simulated_load}% load
                          </span>
                        </div>
                      </div>

                      {expandedFacility === rec.id
                        ? <ChevronUp className="w-4 h-4 text-slate-500 flex-shrink-0" />
                        : <ChevronDown className="w-4 h-4 text-slate-500 flex-shrink-0" />
                      }
                    </div>

                    {/* Expanded details */}
                    {expandedFacility === rec.id && (
                      <div className="px-3 pb-3 border-t border-slate-700/50 pt-2 space-y-2 animate-in fade-in duration-200">
                        <div className="grid grid-cols-2 gap-2 text-[10px]">
                          <div className="bg-slate-900 rounded-lg p-2">
                            <p className="text-slate-500 mb-0.5">Type</p>
                            <p className="text-blue-400 font-bold capitalize">{rec.type.replace('_', ' ')}</p>
                          </div>
                          <div className="bg-slate-900 rounded-lg p-2">
                            <p className="text-slate-500 mb-0.5">AI Score</p>
                            <p className="text-purple-400 font-bold">{rec.score}</p>
                          </div>
                        </div>
                        {rec.phone && rec.phone !== 'N/A' && (
                          <a
                            href={`tel:${rec.phone}`}
                            className="flex items-center gap-2 bg-green-900/40 border border-green-700/50 rounded-lg px-3 py-2 text-green-400 text-xs font-bold hover:bg-green-900/60 transition-colors"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {rec.phone}
                          </a>
                        )}
                        <p className="text-[10px] text-slate-500 text-center">Click marker on map for details</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty state */}
          {!triageResult && !loading && (
            <div className="text-center py-8 text-slate-600">
              <ShieldAlert className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-medium">Describe the emergency above</p>
              <p className="text-xs mt-1 opacity-70">AI will classify and rank nearby services</p>
            </div>
          )}
        </div>
      </aside>

      {/* ── MAP ────────────────────────────────────────────────────────────────── */}
      <main className="flex-1 relative">
        <MapView
          key={mapKey}
          userLocation={userLocation}
          incidentLocation={incidentLocation}
          recommendations={recommendations}
          onRecenter={() => setMapKey((k) => k + 1)}
        />

        {/* Location status overlay (top-left) */}
        {userLocation && (
          <div className="absolute top-4 left-4 bg-slate-900/90 backdrop-blur-sm border border-slate-700 rounded-xl px-3 py-2 text-[10px] text-slate-400 flex items-center gap-2 shadow-xl">
            <LocateFixed className="w-3 h-3 text-green-400" />
            <span className="font-mono text-green-300">
              {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
            </span>
          </div>
        )}

        {/* Triage alert overlay */}
        {triageResult && severityStyle && (
          <div className={`absolute top-4 left-1/2 -translate-x-1/2 ${severityStyle.bg} border ${severityStyle.border} rounded-xl px-4 py-2 shadow-2xl backdrop-blur-sm flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-500`}>
            <span className={`flex h-2.5 w-2.5 relative`}>
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${severityStyle.dot}`} />
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${severityStyle.dot}`} />
            </span>
            <span className={`text-xs font-black uppercase tracking-widest ${severityStyle.color}`}>
              {severityStyle.label} — {triageResult.category}
            </span>
            <span className="text-[10px] text-slate-400">
              {recommendations.length} services dispatched
            </span>
          </div>
        )}
      </main>
    </div>
  );
}
