import { COLLEGE_LOCATION, calculateDistanceMeters } from './geoUtils';

const STORAGE_KEYS = {
  TRACKING_MAP: 'sunrise_student_live_locations',
  CLOUD_SYNC_URL: 'sunrise_cloud_sync_url'
};

export const HOME_RADIUS_METERS = 50; // Within 50m of student's pinned Home = Reached Home Safely

/**
 * Optional Firebase Realtime Database URL for multi-device live sync
 * e.g. https://sunrise-college-default-rtdb.firebaseio.com
 */
export function getCloudSyncUrl() {
  try {
    return (localStorage.getItem(STORAGE_KEYS.CLOUD_SYNC_URL) || '').trim().replace(/\/+$/, '');
  } catch (e) {
    return '';
  }
}

export function setCloudSyncUrl(url) {
  try {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    localStorage.setItem(STORAGE_KEYS.CLOUD_SYNC_URL, clean);
    window.dispatchEvent(new Event('sunrise_tracking_updated'));
    return clean;
  } catch (e) {
    return '';
  }
}

/**
 * Get all locally stored student live location records (keyed by studentId / hallTicket)
 */
export function getAllStudentLocations() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.TRACKING_MAP);
    return saved ? JSON.parse(saved) : {};
  } catch (e) {
    console.error('Error reading student locations:', e);
    return {};
  }
}

export function getStudentLocationRecord(studentId) {
  if (!studentId) return null;
  const all = getAllStudentLocations();
  return all[studentId] || null;
}

/**
 * Determine smart safety status based on College (20m) and Home (50m) coordinates
 */
export function computeTrackingStatus({ lat, lng, homeLat, homeLng }) {
  const distanceFromCollege = calculateDistanceMeters(
    COLLEGE_LOCATION.lat,
    COLLEGE_LOCATION.lng,
    lat,
    lng
  );

  let distanceFromHome = null;
  if (homeLat !== null && homeLat !== undefined && homeLng !== null && homeLng !== undefined) {
    distanceFromHome = calculateDistanceMeters(homeLat, homeLng, lat, lng);
  }

  let status = 'IN_TRANSIT';
  let statusLabel = 'In Transit / On The Way';
  let teluguStatus = 'ప్రయాణంలో ఉన్నారు (కాలేజీ & ఇంటి మధ్య)';

  if (distanceFromCollege <= COLLEGE_LOCATION.allowedRadiusMeters) {
    status = 'AT_COLLEGE';
    statusLabel = 'At College Campus';
    teluguStatus = 'కాలేజీ ఆవరణలో ఉన్నారు (≤20m)';
  } else if (distanceFromHome !== null && distanceFromHome <= HOME_RADIUS_METERS) {
    status = 'AT_HOME';
    statusLabel = 'Reached Home Safely';
    teluguStatus = 'ఇంటికి క్షేమంగా చేరుకున్నారు';
  }

  return {
    status,
    statusLabel,
    teluguStatus,
    distanceFromCollege,
    distanceFromHome
  };
}

/**
 * Update a student's live GPS location (saves locally AND pushes to Cloud Sync if configured)
 */
export async function updateStudentLiveLocation({
  studentId,
  name,
  hallTicket,
  group,
  phone,
  fatherName,
  fatherPhone,
  lat,
  lng,
  accuracy = null,
  source = 'APK Live GPS'
}) {
  if (!studentId || lat === undefined || lng === undefined) return null;

  const all = getAllStudentLocations();
  const existing = all[studentId] || {};

  const homeLat = existing.homeLat ?? null;
  const homeLng = existing.homeLng ?? null;
  const homeLabel = existing.homeLabel || 'Student Home';

  const computed = computeTrackingStatus({ lat, lng, homeLat, homeLng });
  const now = new Date();
  const timestamp = now.toISOString();
  const displayTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
  const displayDate = now.toLocaleDateString('en-GB');

  const reachedHomeAt =
    computed.status === 'AT_HOME'
      ? existing.status === 'AT_HOME' && existing.reachedHomeAt
        ? existing.reachedHomeAt
        : displayTime
      : existing.reachedHomeAt || null;

  const record = {
    ...existing,
    studentId,
    name: name || existing.name || 'Student',
    hallTicket: hallTicket || existing.hallTicket || '',
    group: group || existing.group || '',
    phone: phone || existing.phone || '',
    fatherName: fatherName || existing.fatherName || '',
    fatherPhone: fatherPhone || existing.fatherPhone || '',
    lat,
    lng,
    accuracy,
    homeLat,
    homeLng,
    homeLabel,
    ...computed,
    reachedHomeAt,
    lastUpdatedIso: timestamp,
    lastUpdatedTime: displayTime,
    lastUpdatedDate: displayDate,
    source
  };

  all[studentId] = record;
  try {
    localStorage.setItem(STORAGE_KEYS.TRACKING_MAP, JSON.stringify(all));
    window.dispatchEvent(new Event('sunrise_tracking_updated'));
  } catch (e) {
    console.error('Error saving student location locally:', e);
  }

  // Push to Cloud Sync (Firebase RTDB REST API) if configured by Management
  const cloudUrl = getCloudSyncUrl();
  if (cloudUrl) {
    try {
      const safeKey = String(studentId).replace(/[.#$[\]/]/g, '_');
      await fetch(`${cloudUrl}/student_locations/${safeKey}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
    } catch (e) {
      console.warn('Cloud location sync skipped (offline or invalid URL):', e.message);
    }
  }

  return record;
}

/**
 * Pin/Save a student's Home GPS location so Management knows when they reach home
 */
export async function saveStudentHomeLocation({
  studentId,
  name,
  hallTicket,
  group,
  phone,
  fatherName,
  fatherPhone,
  homeLat,
  homeLng,
  homeLabel = 'Home Location'
}) {
  if (!studentId || homeLat === undefined || homeLng === undefined) return null;

  const all = getAllStudentLocations();
  const existing = all[studentId] || {};
  const lat = existing.lat ?? homeLat;
  const lng = existing.lng ?? homeLng;

  const computed = computeTrackingStatus({ lat, lng, homeLat, homeLng });
  const now = new Date();
  const displayTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  const record = {
    ...existing,
    studentId,
    name: name || existing.name || 'Student',
    hallTicket: hallTicket || existing.hallTicket || '',
    group: group || existing.group || '',
    phone: phone || existing.phone || '',
    fatherName: fatherName || existing.fatherName || '',
    fatherPhone: fatherPhone || existing.fatherPhone || '',
    lat,
    lng,
    homeLat,
    homeLng,
    homeLabel,
    ...computed,
    reachedHomeAt: computed.status === 'AT_HOME' ? displayTime : existing.reachedHomeAt || null,
    lastUpdatedIso: now.toISOString(),
    lastUpdatedTime: displayTime,
    lastUpdatedDate: now.toLocaleDateString('en-GB'),
    source: existing.source || 'Home Pinned'
  };

  all[studentId] = record;
  try {
    localStorage.setItem(STORAGE_KEYS.TRACKING_MAP, JSON.stringify(all));
    window.dispatchEvent(new Event('sunrise_tracking_updated'));
  } catch (e) {
    console.error('Error saving home location:', e);
  }

  const cloudUrl = getCloudSyncUrl();
  if (cloudUrl) {
    try {
      const safeKey = String(studentId).replace(/[.#$[\]/]/g, '_');
      await fetch(`${cloudUrl}/student_locations/${safeKey}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
    } catch (e) {}
  }

  return record;
}

/**
 * Pull all live student locations from Cloud Sync (Firebase RTDB REST API)
 * and merge with local tracking map for Management Dashboard
 */
export async function fetchCloudStudentLocations() {
  const localMap = getAllStudentLocations();
  const cloudUrl = getCloudSyncUrl();
  if (!cloudUrl) {
    return { locations: localMap, syncedFromCloud: false };
  }

  try {
    const res = await fetch(`${cloudUrl}/student_locations.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cloudData = await res.json();
    if (cloudData && typeof cloudData === 'object') {
      const merged = { ...localMap, ...cloudData };
      localStorage.setItem(STORAGE_KEYS.TRACKING_MAP, JSON.stringify(merged));
      window.dispatchEvent(new Event('sunrise_tracking_updated'));
      return { locations: merged, syncedFromCloud: true };
    }
    return { locations: localMap, syncedFromCloud: true };
  } catch (e) {
    console.warn('Cloud fetch failed:', e.message);
    return { locations: localMap, syncedFromCloud: false, error: e.message };
  }
}

export function getGoogleMapsPinUrl(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
