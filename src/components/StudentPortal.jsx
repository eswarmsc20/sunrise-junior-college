import React, { useState, useEffect, useRef } from 'react';
import { User, Award, BookOpen, Calendar, CheckCircle2, Download, LogOut, ShieldCheck, Clock, FileText, MapPin, Navigation, Receipt, MessageSquare, AlertCircle, AlertTriangle, Home, Radio } from 'lucide-react';
import { COLLEGE_LOCATION, calculateDistanceMeters, createWhatsAppLink, getCurrentGpsPosition, watchGpsPosition, getCollegeDirectionsUrl } from '../utils/geoUtils';
import { getTodayBiometricRecord } from '../utils/biometricAttendanceService';
import {
  getStudentLocationRecord,
  updateStudentLiveLocation,
  saveStudentHomeLocation,
  getGoogleMapsPinUrl,
  HOME_RADIUS_METERS
} from '../utils/studentTrackingService';
import sunriseLogo from '../assets/sunrise_official_logo.png';

export default function StudentPortal({ 
  student, 
  onLogout, 
  onOpenReceipt, 
  onOpenMarks, 
  onSendAlert,
  onOpenPayment,
  onOpenExamPortal,
  onOpenBiometric
}) {
  const RADIUS = COLLEGE_LOCATION.allowedRadiusMeters; // 20 meters
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [currentDistance, setCurrentDistance] = useState(null);
  const [todayRecord, setTodayRecord] = useState(() =>
    getTodayBiometricRecord(student.id || student.hallTicket, 'student')
  );
  const [locationCaution, setLocationCaution] = useState(false);

  // Live Student Safety & Home-Arrival Tracking State
  const studentKey = student.id || student.hallTicket;
  const [liveTrack, setLiveTrack] = useState(() => getStudentLocationRecord(studentKey));
  const [trackingActive, setTrackingActive] = useState(false);
  const [savingHome, setSavingHome] = useState(false);
  const stopWatchRef = useRef(null);

  const s = student;
  const checkedIn = !!todayRecord;
  const checkInTime = todayRecord?.checkInTime || s.attendanceLog?.checkInTime || '—';

  useEffect(() => {
    const refreshAttendance = () => {
      setTodayRecord(getTodayBiometricRecord(student.id || student.hallTicket, 'student'));
    };
    const refreshTracking = () => {
      setLiveTrack(getStudentLocationRecord(studentKey));
    };
    refreshAttendance();
    refreshTracking();
    window.addEventListener('sunrise_biometric_updated', refreshAttendance);
    window.addEventListener('sunrise_tracking_updated', refreshTracking);
    return () => {
      window.removeEventListener('sunrise_biometric_updated', refreshAttendance);
      window.removeEventListener('sunrise_tracking_updated', refreshTracking);
    };
  }, [student.id, student.hallTicket, studentKey]);

  // Automatic Live GPS Safety Tracking when student opens APK / Student Portal
  useEffect(() => {
    let mounted = true;
    const pushPosition = async (pos) => {
      if (!mounted) return;
      const dist = calculateDistanceMeters(
        pos.lat,
        pos.lng,
        COLLEGE_LOCATION.lat,
        COLLEGE_LOCATION.lng
      );
      setCurrentDistance(dist);
      setTrackingActive(true);
      const updated = await updateStudentLiveLocation({
        studentId: studentKey,
        name: s.name,
        hallTicket: s.hallTicket,
        group: s.groupFull || s.group,
        phone: s.phone,
        fatherName: s.fatherName,
        fatherPhone: s.fatherPhone,
        lat: pos.lat,
        lng: pos.lng,
        accuracy: pos.accuracy,
        source: 'Student APK Live GPS'
      });
      if (mounted && updated) setLiveTrack(updated);
    };

    const startTracking = async () => {
      try {
        const initialPos = await getCurrentGpsPosition();
        await pushPosition(initialPos);
      } catch (e) {
        // Silent fallback until user grants location or clicks Scan GPS
      }
      try {
        const stopFn = await watchGpsPosition(
          (pos) => pushPosition(pos),
          () => {}
        );
        if (mounted) {
          stopWatchRef.current = stopFn;
        } else if (stopFn) {
          stopFn();
        }
      } catch (e) {}
    };

    startTracking();
    return () => {
      mounted = false;
      if (stopWatchRef.current) {
        try {
          stopWatchRef.current();
        } catch (e) {}
        stopWatchRef.current = null;
      }
    };
  }, [studentKey, s.name, s.hallTicket, s.group, s.groupFull, s.phone, s.fatherName, s.fatherPhone]);

  // One-tap Set Current Location as Home GPS
  const handleSetHomeLocation = async () => {
    setSavingHome(true);
    try {
      const pos = await getCurrentGpsPosition();
      const updated = await saveStudentHomeLocation({
        studentId: studentKey,
        name: s.name,
        hallTicket: s.hallTicket,
        group: s.groupFull || s.group,
        phone: s.phone,
        fatherName: s.fatherName,
        fatherPhone: s.fatherPhone,
        homeLat: pos.lat,
        homeLng: pos.lng,
        homeLabel: `${s.name}'s Home`
      });
      if (updated) setLiveTrack(updated);
      if (onSendAlert) {
        onSendAlert({
          title: '🏠 Home Location Pinned Successfully!',
          message: `Your Home GPS (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}) is saved. Management & parents will automatically know when you reach home safely.`
        });
      }
    } catch (err) {
      if (onSendAlert) {
        onSendAlert({
          title: 'GPS Required to Pin Home',
          message: err.message || 'Please turn on GPS / Location permission to set your Home location.'
        });
      }
    } finally {
      setSavingHome(false);
    }
  };

  // Manual "Reached Home Safely" Check-in with Live GPS
  const handleReachedHomeCheckIn = async () => {
    setSavingHome(true);
    try {
      const pos = await getCurrentGpsPosition();
      const updated = await saveStudentHomeLocation({
        studentId: studentKey,
        name: s.name,
        hallTicket: s.hallTicket,
        group: s.groupFull || s.group,
        phone: s.phone,
        fatherName: s.fatherName,
        fatherPhone: s.fatherPhone,
        homeLat: liveTrack?.homeLat ?? pos.lat,
        homeLng: liveTrack?.homeLng ?? pos.lng,
        homeLabel: liveTrack?.homeLabel || `${s.name}'s Home`
      });
      const finalRec = await updateStudentLiveLocation({
        studentId: studentKey,
        name: s.name,
        hallTicket: s.hallTicket,
        group: s.groupFull || s.group,
        phone: s.phone,
        fatherName: s.fatherName,
        fatherPhone: s.fatherPhone,
        lat: pos.lat,
        lng: pos.lng,
        accuracy: pos.accuracy,
        source: 'Home Arrival Check-In'
      });
      if (finalRec || updated) setLiveTrack(finalRec || updated);
      if (onSendAlert) {
        onSendAlert({
          title: '🏠 Reached Home Safely Recorded!',
          message: `Management & Admin Portal updated: ${s.name} reached home safely at ${finalRec?.lastUpdatedTime || 'now'}.`
        });
      }
    } catch (err) {
      if (onSendAlert) {
        onSendAlert({
          title: 'Enable GPS Location',
          message: err.message || 'Turn on phone GPS to verify Home arrival.'
        });
      }
    } finally {
      setSavingHome(false);
    }
  };

  const fee = s.feeDetails || {
    totalFee: 35000,
    paidFee: 25000,
    dueFee: 10000,
    status: 'Partial Due'
  };

  // Real Live GPS Check handler (never fakes inside-campus on error)
  const handleDetectGPS = async () => {
    setGpsLoading(true);
    setGpsError(null);
    setLocationCaution(false);
    try {
      const pos = await getCurrentGpsPosition();
      const dist = calculateDistanceMeters(
        pos.lat,
        pos.lng,
        COLLEGE_LOCATION.lat,
        COLLEGE_LOCATION.lng
      );
      setCurrentDistance(dist);
      if (dist > RADIUS) {
        setLocationCaution(true);
        if (onSendAlert) {
          onSendAlert({
            title: "⚠️ Go to location and use it",
            message: `You are ${dist}m away from Sunrise Junior College. Come within ${RADIUS} meters of college premises to mark biometric attendance.`
          });
        }
      }
    } catch (err) {
      setGpsError(err.message || 'Unable to detect live GPS. Please enable Location/GPS.');
      setCurrentDistance(null);
      setLocationCaution(true);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleStudentCheckIn = () => {
    if (currentDistance !== null && currentDistance <= RADIUS) {
      if (onOpenBiometric) {
        onOpenBiometric();
      }
    } else {
      setLocationCaution(true);
      if (onSendAlert) {
        onSendAlert({
          title: "⚠️ Go to location and use it!",
          message: currentDistance !== null
            ? `You are ${currentDistance}m away from Sunrise Junior College (Limit: ${RADIUS}m). Go to college location and use biometric attendance.`
            : `Please scan your live GPS location within ${RADIUS}m of Sunrise Junior College before using biometric attendance.`
        });
      }
    }
  };

  const attendanceWhatsAppMsg = `*SUNRISE JUNIOR COLLEGE, SRIKAKULAM*
(BIE AP Code: 01089)
Daily Biometric Attendance Notification:
------------------------------------
Dear Parent,
Your ward *${s.name}* (Adm No: ${s.admissionNo}, Group: ${s.groupFull || s.group}) has been marked *PRESENT* today at Sunrise Junior College premises (${RADIUS}m Geofence & Face Biometric verified).
Check-in Time: ${checkInTime}
Distance: ${todayRecord?.distanceMeters ?? currentDistance ?? 0}m (Inside ${RADIUS}m)
Campus: Day & Night Junction, Srikakulam.
Principal Desk: 8143217785`;

  const fatherAttendanceWhatsApp = createWhatsAppLink(s.fatherPhone || s.phone, attendanceWhatsAppMsg);

  return (
    <div className="min-h-screen bg-slate-100 py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        
        {/* Top Header / Profile Ribbon */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-transparent flex items-center justify-center flex-shrink-0">
              <img 
                src={sunriseLogo} 
                alt="Sunrise Junior College Crest" 
                className="w-full h-full object-contain filter drop-shadow-lg" 
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-amber-400 bg-amber-500/20 px-2.5 py-0.5 rounded-full">
                  Student Portal • BIE AP Code: 01089
                </span>
                <span className="text-xs text-emerald-300 font-mono bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800">
                  Adm No: {s.admissionNo}
                </span>
                <span className="text-xs text-slate-300">
                  {s.isHostel ? 'Residential Hostel' : 'Day Scholar'}
                </span>
              </div>
              <h2 className="text-2xl font-black text-white mt-1">{s.name}</h2>
              <p className="text-xs text-slate-300 font-mono">
                Hall Ticket: <strong className="text-white">{s.hallTicket}</strong> • Father: <strong className="text-amber-300">{s.fatherName}</strong> ({s.fatherPhone})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
            {onOpenPayment && (
              <button
                onClick={onOpenPayment}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-3.5 py-2.5 rounded-xl shadow transition flex items-center gap-1.5"
              >
                <span>Pay Fee Online (UPI)</span>
              </button>
            )}
            {onOpenExamPortal && (
              <button
                onClick={onOpenExamPortal}
                className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-black px-3.5 py-2.5 rounded-xl shadow transition flex items-center gap-1.5"
              >
                <span>CBT Exam & Hall Ticket</span>
              </button>
            )}
            <button
              onClick={() => onOpenReceipt(s)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black px-4 py-2.5 rounded-xl shadow transition flex items-center gap-1.5"
            >
              <Receipt className="w-4 h-4" />
              <span>Fee Receipt Only</span>
            </button>
            <button
              onClick={() => onOpenMarks(s)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-4 py-2.5 rounded-xl shadow transition flex items-center gap-1.5"
            >
              <Award className="w-4 h-4" />
              <span>Marks Memo Only</span>
            </button>
            <button
              onClick={onLogout}
              className="bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-slate-700 transition flex items-center gap-1.5 shadow"
            >
              <LogOut className="w-4 h-4" />
              <span>Exit Portal</span>
            </button>
          </div>
        </div>

        {/* 20-Meter Geofenced Daily Biometric Attendance Banner */}
        <div className="bg-white rounded-3xl p-6 border-2 border-indigo-100 shadow-md space-y-4">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-indigo-100 text-indigo-900 text-xs font-black px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <Navigation className="w-3.5 h-3.5 text-indigo-600" />
                  GPS {RADIUS}-Meter Geofence Biometric Attendance
                </span>
                <span className="text-xs text-slate-500">
                  College Radius: <strong>Within {RADIUS} Meters</strong>
                </span>
              </div>

              <h3 className="text-xl font-black text-slate-900">
                Daily Campus Biometric Attendance
              </h3>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-red-500" />
                  <span>College Coordinates: <strong>18.3069° N, 83.8936° E</strong> (Day & Night Jn)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Live Distance:</span>
                  {currentDistance !== null ? (
                    <span className={`font-mono font-black px-2 py-0.5 rounded ${
                      currentDistance <= RADIUS ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {currentDistance}m {currentDistance <= RADIUS ? `(Inside ${RADIUS}m Zone)` : `(Outside ${RADIUS}m)`}
                    </span>
                  ) : (
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      Tap "Scan GPS" or "Face Biometric"
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {onOpenBiometric && (
                <button
                  onClick={onOpenBiometric}
                  className="bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black px-4 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <span>📷 Face Biometric Attendance ({RADIUS}m)</span>
                </button>
              )}

              <button
                onClick={handleDetectGPS}
                disabled={gpsLoading}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-4 py-2.5 rounded-xl border border-slate-300 transition flex items-center gap-1.5 cursor-pointer"
              >
                <Navigation className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                <span>{gpsLoading ? 'Detecting GPS...' : 'Scan Live GPS'}</span>
              </button>

              {checkedIn ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>PRESENT • Biometric Verified ({checkInTime})</span>
                  </div>
                  <a
                    href={fatherAttendanceWhatsApp}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-2.5 rounded-xl flex items-center gap-1 shadow"
                    title="Send WhatsApp Alert to Father"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Send Father WhatsApp</span>
                  </a>
                </div>
              ) : (
                <button
                  onClick={handleStudentCheckIn}
                  className={`text-xs font-bold px-5 py-2.5 rounded-xl shadow transition flex items-center gap-2 cursor-pointer ${
                    currentDistance !== null && currentDistance <= RADIUS
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Mark Biometric Attendance</span>
                </button>
              )}
            </div>

          </div>

          {/* Caution Banner when outside 20m */}
          {locationCaution && !checkedIn && (
            <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-red-700 text-sm">⚠️ CAUTION: Go to location and use it</p>
                  <p className="text-red-900 font-semibold">
                    దయచేసి కాలేజీ లొకేషన్ ({RADIUS} మీటర్ల పరిధి) కి వచ్చి బయోమెట్రిక్ హాజరు వేయండి.
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    {gpsError || `You are ${currentDistance}m away from Sunrise Junior College. Attendance is allowed only within ${RADIUS}m.`}
                  </p>
                </div>
              </div>
              <a
                href={getCollegeDirectionsUrl()}
                target="_blank"
                rel="noreferrer"
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 flex-shrink-0 shadow"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Open Directions</span>
              </a>
            </div>
          )}
        </div>

        {/* Student Safety & Home-Arrival Live Location Card (Visible to Management) */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-indigo-800/60">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1.5 ${
                  trackingActive ? 'bg-emerald-400 text-slate-950' : 'bg-amber-400 text-slate-950'
                }`}>
                  <Radio className={`w-3 h-3 ${trackingActive ? 'animate-pulse' : ''}`} />
                  <span>{trackingActive ? 'Live Safety Tracking Active' : 'Safety GPS Ready'}</span>
                </span>
                <span className="text-xs text-slate-300">
                  Shared with Sunrise College Management for Student Safety
                </span>
              </div>

              <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <Home className="w-5 h-5 text-amber-400" />
                <span>
                  Current Location Status:{' '}
                  <span className={
                    liveTrack?.status === 'AT_HOME'
                      ? 'text-emerald-400'
                      : liveTrack?.status === 'AT_COLLEGE'
                      ? 'text-cyan-300'
                      : 'text-amber-300'
                  }>
                    {liveTrack?.statusLabel || 'Detecting Location...'}
                  </span>
                </span>
              </h3>

              <p className="text-xs text-slate-300">
                {liveTrack?.teluguStatus || 'మీ లైవ్ లొకేషన్ కాలేజీ మేనేజ్‌మెంట్ సేఫ్టీ ట్రాకర్‌కు సింక్ అవుతుంది.'}
                {liveTrack?.lastUpdatedTime && (
                  <span className="ml-2 font-mono text-amber-300">
                    (Updated: {liveTrack.lastUpdatedTime})
                  </span>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300 pt-1">
                <span>
                  Home GPS:{' '}
                  <strong className={liveTrack?.homeLat ? 'text-emerald-300' : 'text-amber-300'}>
                    {liveTrack?.homeLat
                      ? `Pinned ✓ (${liveTrack.distanceFromHome !== null ? `${liveTrack.distanceFromHome}m from Home` : 'Saved'})`
                      : 'Not Pinned Yet (Tap "Set My Home")'}
                  </strong>
                </span>
                {liveTrack?.lat && (
                  <a
                    href={getGoogleMapsPinUrl(liveTrack.lat, liveTrack.lng)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 hover:text-cyan-200 underline font-bold"
                  >
                    View My Live Pin on Maps →
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleSetHomeLocation}
                disabled={savingHome}
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{savingHome ? 'Saving...' : liveTrack?.homeLat ? 'Update Home Location' : 'Set Current Location as My Home'}</span>
              </button>

              <button
                type="button"
                onClick={handleReachedHomeCheckIn}
                disabled={savingHome}
                className="bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center gap-1.5 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>I Reached Home Safely (ఇంటికి చేరుకున్నాను)</span>
              </button>

              {liveTrack?.lat && (
                <a
                  href={createWhatsAppLink(
                    s.fatherPhone || s.phone,
                    `*SUNRISE JUNIOR COLLEGE — STUDENT SAFETY UPDATE*\nStudent: *${s.name}* (${s.hallTicket})\nStatus: *${liveTrack.statusLabel}*\nTime: ${liveTrack.lastUpdatedTime}\nLive Location: ${getGoogleMapsPinUrl(liveTrack.lat, liveTrack.lng)}`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Share Live Pin to Father</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* 4 Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-1">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attendance Rate</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-900">{s.attendance || 94}%</h3>
              <span className="text-xs text-emerald-600 font-semibold">Regular (Above 75%)</span>
            </div>
            <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
              <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${s.attendance || 94}%` }} />
            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-1">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Fee Status</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl font-extrabold text-slate-900">₹ {fee.paidFee.toLocaleString('en-IN')}</h3>
              <span className="text-xs text-slate-500">Paid of ₹ {fee.totalFee.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex items-center justify-between text-xs pt-2">
              <span className="text-amber-700 font-bold">Due: ₹ {fee.dueFee.toLocaleString('en-IN')}</span>
              <button onClick={() => onOpenReceipt(s)} className="text-indigo-600 font-bold hover:underline">
                Generate Receipt →
              </button>
            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-1">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Grade</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-900">A1</h3>
              <span className="text-xs text-emerald-600 font-semibold">Distinction</span>
            </div>
            <p className="text-xs text-slate-400 mt-2">All Unit Tests & Half-Yearly Passed</p>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-1">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Parent Alert Service</span>
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-bold pt-1">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>WhatsApp / SMS Active</span>
            </div>
            <p className="text-xs text-slate-500 mt-2">Linked to: {s.fatherPhone}</p>
          </div>
        </div>

        {/* Detailed Marks Cards & Fast Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left: Latest Marks Breakdown */}
          <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Half-Yearly Examination Report</h3>
                <p className="text-xs text-slate-500">Board Model Examination 2026-27</p>
              </div>
              <button
                onClick={() => onOpenMarks(s)}
                className="text-xs font-black text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 hover:bg-indigo-100 transition"
              >
                Print / View Marks Memo →
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider font-bold">
                    <th className="py-3 px-2">Subject Name</th>
                    <th className="py-3 px-2 text-center">Max Marks</th>
                    <th className="py-3 px-2 text-center">Scored</th>
                    <th className="py-3 px-2 text-right">Performance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(s.examReports?.['Half-Yearly Exam (100M)'] || s.marks || {}).map(([subject, marks], idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-3 px-2 font-bold text-slate-800">{subject}</td>
                      <td className="py-3 px-2 text-center text-slate-500">100</td>
                      <td className="py-3 px-2 text-center font-extrabold text-slate-900">{marks}</td>
                      <td className="py-3 px-2 text-right">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          marks >= 85 ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {marks >= 85 ? 'Distinction' : 'First Class'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl flex items-center justify-between text-xs text-slate-600">
              <span><strong>Principal Sudarshan Rao's Note:</strong> Excellent progress in Science subjects. Target State Top-10 in AP Intermediate Board.</span>
            </div>
          </div>

          {/* Right: Quick Receipt & Notification Panel */}
          <div className="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">Fee & Notification Central</h3>
              <p className="text-xs text-slate-500">Official receipts & automated messaging status</p>
            </div>

            {/* Fee summary card */}
            <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900">Official Receipt #REC-2026-0001</span>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                  Acknowledged
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Paid: <strong>₹ {fee.paidFee.toLocaleString('en-IN')}</strong> | Balance Due: <strong>₹ {fee.dueFee.toLocaleString('en-IN')}</strong>
              </p>
              <button
                onClick={() => onOpenReceipt(s)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2.5 rounded-xl shadow transition flex items-center justify-center gap-2"
              >
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>View & Print Official Receipt</span>
              </button>
            </div>

            {/* WhatsApp notification card */}
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                <MessageSquare className="w-4 h-4 text-emerald-700" />
                <span>Direct WhatsApp & SMS Integration</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                All fee receipts, test marks, and 20m geofence daily biometric attendance are synchronized directly with your father ({s.fatherName} - {s.fatherPhone}).
              </p>
            </div>

          </div>

        </div>

      </div>
    </div>
  );
}
