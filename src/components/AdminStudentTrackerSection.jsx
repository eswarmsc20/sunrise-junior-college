import React, { useState, useEffect, useCallback } from 'react';
import {
  MapPin, Home, School, Navigation, RefreshCw, Search, Phone, MessageSquare,
  Radio, Cloud, CheckCircle2, Clock, AlertTriangle, ExternalLink, Settings
} from 'lucide-react';
import { createWhatsAppLink } from '../utils/geoUtils';
import {
  getAllStudentLocations,
  fetchCloudStudentLocations,
  getCloudSyncUrl,
  setCloudSyncUrl,
  getGoogleMapsPinUrl
} from '../utils/studentTrackingService';

export default function AdminStudentTrackerSection({ students = [], onSendAlert }) {
  const [locationsMap, setLocationsMap] = useState(() => getAllStudentLocations());
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'AT_COLLEGE' | 'IN_TRANSIT' | 'AT_HOME' | 'PENDING'
  const [searchTerm, setSearchTerm] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudUrlInput, setCloudUrlInput] = useState(() => getCloudSyncUrl());
  const [showCloudSetup, setShowCloudSetup] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState('');

  const syncLocations = useCallback(async (silent = false) => {
    if (!silent) setIsSyncing(true);
    const result = await fetchCloudStudentLocations();
    setLocationsMap(result.locations || getAllStudentLocations());
    if (result.syncedFromCloud) {
      setLastSyncNote(`Cloud synced at ${new Date().toLocaleTimeString()}`);
    } else if (result.error) {
      setLastSyncNote(`Local mode (Cloud error: ${result.error})`);
    } else {
      setLastSyncNote(`Updated at ${new Date().toLocaleTimeString()}`);
    }
    if (!silent) setIsSyncing(false);
  }, []);

  useEffect(() => {
    syncLocations(true);
    const onLocalUpdate = () => setLocationsMap(getAllStudentLocations());
    window.addEventListener('sunrise_tracking_updated', onLocalUpdate);
    const interval = setInterval(() => syncLocations(true), 20000);
    return () => {
      window.removeEventListener('sunrise_tracking_updated', onLocalUpdate);
      clearInterval(interval);
    };
  }, [syncLocations]);

  const handleSaveCloudUrl = (e) => {
    e.preventDefault();
    const saved = setCloudSyncUrl(cloudUrlInput);
    if (onSendAlert) {
      onSendAlert({
        title: saved ? 'Cloud Live Tracking Connected' : 'Cloud Sync Cleared',
        message: saved
          ? `Multi-device live student tracking connected to ${saved}. All student APKs with this URL will sync live.`
          : 'Switched to local device tracking mode.'
      });
    }
    syncLocations(false);
  };

  // Combine enrolled students with live tracking records
  const mergedStudents = students.map((s) => {
    const key = s.id || s.hallTicket;
    const track = locationsMap[key] || locationsMap[s.hallTicket] || null;
    return {
      ...s,
      track,
      liveStatus: track?.status || 'PENDING'
    };
  });

  // Sort: live tracked students first (most recently updated on top)
  mergedStudents.sort((a, b) => {
    const aTime = a.track?.lastUpdatedIso ? new Date(a.track.lastUpdatedIso).getTime() : 0;
    const bTime = b.track?.lastUpdatedIso ? new Date(b.track.lastUpdatedIso).getTime() : 0;
    return bTime - aTime;
  });

  const atCollegeCount = mergedStudents.filter((s) => s.liveStatus === 'AT_COLLEGE').length;
  const inTransitCount = mergedStudents.filter((s) => s.liveStatus === 'IN_TRANSIT').length;
  const atHomeCount = mergedStudents.filter((s) => s.liveStatus === 'AT_HOME').length;
  const pendingCount = mergedStudents.filter((s) => s.liveStatus === 'PENDING').length;

  const filtered = mergedStudents.filter((s) => {
    const matchesStatus = statusFilter === 'ALL' || s.liveStatus === statusFilter;
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (s.name || '').toLowerCase().includes(q) ||
      String(s.hallTicket || '').toLowerCase().includes(q) ||
      String(s.fatherName || '').toLowerCase().includes(q) ||
      String(s.group || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-emerald-950 text-white rounded-3xl p-6 sm:p-7 shadow-xl border border-indigo-800/50">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="bg-emerald-400 text-slate-950 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1">
                <Radio className="w-3 h-3 animate-pulse" />
                <span>Live Safety & Home-Arrival Monitor</span>
              </span>
              {lastSyncNote && (
                <span className="text-[11px] text-slate-300 font-mono">{lastSyncNote}</span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <MapPin className="w-6 h-6 text-amber-400" />
              <span>Student Live Location & Home Arrival Tracker (విద్యార్థి ఇంటికి వెళ్లారా?)</span>
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Track whether students who installed the Sunrise Junior College APK are currently at College Campus (≤20m), In Transit on the way, or Reached Home Safely (≤50m from pinned Home GPS).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => syncLocations(false)}
              disabled={isSyncing}
              className="bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Refresh Live GPS'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCloudSetup((s) => !s)}
              className="bg-white/10 hover:bg-white/20 text-amber-300 border border-amber-400/40 font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span>{getCloudSyncUrl() ? 'Cloud Sync: Connected' : 'Setup Multi-Device Cloud Sync'}</span>
            </button>
          </div>
        </div>

        {/* Optional Cloud Sync Setup Panel (for cross-device APK -> Admin tracking) */}
        {showCloudSetup && (
          <form
            onSubmit={handleSaveCloudUrl}
            className="mt-4 pt-4 border-t border-white/15 bg-black/25 rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-start gap-2 text-xs text-amber-200">
              <Settings className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-bold text-white">
                  Multi-Device Live Tracking (Student Phone APK → Management Admin Portal)
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Paste your free Firebase Realtime Database URL (example: <code className="text-amber-300">https://sunrise-college-default-rtdb.firebaseio.com</code>) to receive real-time GPS updates from every student's Android phone over the internet.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={cloudUrlInput}
                onChange={(e) => setCloudUrlInput(e.target.value)}
                placeholder="https://your-project-default-rtdb.firebaseio.com"
                className="flex-1 text-xs px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-5 py-2.5 rounded-xl shadow cursor-pointer"
              >
                Save & Connect Cloud Sync
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter('AT_COLLEGE')}
          className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer ${
            statusFilter === 'AT_COLLEGE'
              ? 'bg-cyan-50 border-cyan-500 shadow-md'
              : 'bg-white border-slate-200 hover:border-cyan-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-cyan-800">At College (≤20m)</span>
            <School className="w-5 h-5 text-cyan-600" />
          </div>
          <p className="text-3xl font-black text-cyan-900 mt-1">{atCollegeCount}</p>
          <p className="text-[11px] text-slate-500">Inside College Premises</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('IN_TRANSIT')}
          className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer ${
            statusFilter === 'IN_TRANSIT'
              ? 'bg-amber-50 border-amber-500 shadow-md'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-amber-800">In Transit</span>
            <Navigation className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-3xl font-black text-amber-700 mt-1">{inTransitCount}</p>
          <p className="text-[11px] text-slate-500">On the way (College ↔ Home)</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('AT_HOME')}
          className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer ${
            statusFilter === 'AT_HOME'
              ? 'bg-emerald-50 border-emerald-500 shadow-md'
              : 'bg-white border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-emerald-800">Reached Home ✓</span>
            <Home className="w-5 h-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-black text-emerald-700 mt-1">{atHomeCount}</p>
          <p className="text-[11px] text-slate-500">Safely at Home (ఇంటికి చేరారు)</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
              : 'bg-white border-slate-200 hover:border-slate-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase ${statusFilter === 'ALL' ? 'text-amber-300' : 'text-slate-600'}`}>
              All Students
            </span>
            <Clock className={`w-5 h-5 ${statusFilter === 'ALL' ? 'text-amber-400' : 'text-slate-400'}`} />
          </div>
          <p className={`text-3xl font-black mt-1 ${statusFilter === 'ALL' ? 'text-white' : 'text-slate-900'}`}>
            {mergedStudents.length}
          </p>
          <p className={`text-[11px] ${statusFilter === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
            GPS Pending: {pendingCount}
          </p>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL', label: 'All Students' },
            { id: 'AT_HOME', label: '🏠 Reached Home' },
            { id: 'IN_TRANSIT', label: '🚌 In Transit' },
            { id: 'AT_COLLEGE', label: '🏫 At College' },
            { id: 'PENDING', label: '📍 Pending GPS' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-slate-900 text-white shadow'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search student, hall ticket, father..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full text-xs pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-indigo-600"
          />
        </div>
      </div>

      {/* Live Student Location Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-white uppercase tracking-wider text-[11px] font-bold">
              <tr>
                <th className="py-3.5 px-4">Student & Roll</th>
                <th className="py-3.5 px-4">Father & Contact</th>
                <th className="py-3.5 px-4 text-center">Live Safety Status</th>
                <th className="py-3.5 px-4 text-center">Distance Info</th>
                <th className="py-3.5 px-4 text-center">Last Updated</th>
                <th className="py-3.5 px-4 text-center">Management Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 30).map((s) => {
                const t = s.track;
                const status = s.liveStatus;
                const waMsg = t
                  ? `*SUNRISE JUNIOR COLLEGE — STUDENT LIVE SAFETY UPDATE*\nDear ${s.fatherName || 'Parent'},\nStudent: *${s.name}* (${s.hallTicket})\nCurrent Status: *${t.statusLabel}*\nLast Updated: ${t.lastUpdatedTime}\nLive Location Map: ${getGoogleMapsPinUrl(t.lat, t.lng)}\nPrincipal Desk: 8143217785`
                  : `*SUNRISE JUNIOR COLLEGE — SAFETY CHECK*\nDear ${s.fatherName || 'Parent'},\nPlease confirm if *${s.name}* (${s.hallTicket}) has reached home safely. Ask student to open Sunrise Junior College App and tap "Reached Home Safely".`;

                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-950 block">{s.name}</span>
                      <span className="font-mono text-[10px] text-indigo-700 font-bold">
                        {s.hallTicket} • {s.group}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-slate-800 font-medium block">{s.fatherName || 'Parent'}</span>
                      <span className="font-mono text-[11px] text-slate-500">{s.fatherPhone || s.phone}</span>
                    </td>

                    <td className="py-3 px-4 text-center">
                      {status === 'AT_HOME' && (
                        <div>
                          <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-black px-2.5 py-1 rounded-full">
                            <Home className="w-3.5 h-3.5" />
                            <span>Reached Home Safely</span>
                          </span>
                          {t?.reachedHomeAt && (
                            <span className="block text-[10px] text-emerald-700 font-mono mt-0.5">
                              Arrived: {t.reachedHomeAt}
                            </span>
                          )}
                        </div>
                      )}
                      {status === 'AT_COLLEGE' && (
                        <span className="inline-flex items-center gap-1 bg-cyan-100 text-cyan-900 border border-cyan-300 text-[11px] font-black px-2.5 py-1 rounded-full">
                          <School className="w-3.5 h-3.5" />
                          <span>At College Campus</span>
                        </span>
                      )}
                      {status === 'IN_TRANSIT' && (
                        <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black px-2.5 py-1 rounded-full">
                          <Navigation className="w-3.5 h-3.5" />
                          <span>In Transit (On Way)</span>
                        </span>
                      )}
                      {status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-500 text-[11px] font-bold px-2.5 py-1 rounded-full">
                          <Clock className="w-3 h-3" />
                          <span>APK GPS Pending</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center font-mono text-[11px]">
                      {t ? (
                        <div className="space-y-0.5">
                          <span className="block text-slate-700">
                            College: <strong>{t.distanceFromCollege}m</strong>
                          </span>
                          <span className="block text-slate-500">
                            Home:{' '}
                            <strong>
                              {t.distanceFromHome !== null ? `${t.distanceFromHome}m` : 'Not Pinned'}
                            </strong>
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-600">
                      {t ? (
                        <>
                          <span className="block font-bold text-slate-800">{t.lastUpdatedTime}</span>
                          <span className="text-[10px] text-slate-400">{t.lastUpdatedDate}</span>
                        </>
                      ) : (
                        <span className="text-slate-400">No ping yet</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {t?.lat && t?.lng ? (
                          <a
                            href={getGoogleMapsPinUrl(t.lat, t.lng)}
                            target="_blank"
                            rel="noreferrer"
                            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 shadow-sm"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Live Map</span>
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-400 px-2">No Map Pin</span>
                        )}

                        <a
                          href={createWhatsAppLink(s.fatherPhone || s.phone, waMsg)}
                          target="_blank"
                          rel="noreferrer"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 shadow-sm"
                          title="Send Live Location Status to Parent on WhatsApp"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>WhatsApp Parent</span>
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
