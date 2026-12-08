import initialStudents from '../data/studentsData.json';
import initialTeachers from '../data/teachersData.json';
import { COLLEGE_LOCATION } from './geoUtils';

const STORAGE_KEYS = {
  BIOMETRIC_LOGS: 'sunrise_biometric_attendance_logs',
  STUDENTS: 'sunrise_enrolled_students',
  TEACHERS: 'sunrise_enrolled_teachers'
};

export function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getBiometricAttendanceLogs() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.BIOMETRIC_LOGS);
    return saved ? JSON.parse(saved) : [];
  } catch (e) {
    console.error('Error reading biometric attendance logs:', e);
    return [];
  }
}

export function getTodayBiometricLogs(role = null) {
  const today = getTodayDateKey();
  const all = getBiometricAttendanceLogs();
  return all.filter(
    (log) => log.dateKey === today && (role ? log.role === role : true)
  );
}

export function getTodayBiometricRecord(identifierOrId, role) {
  if (!identifierOrId) return null;
  const todayLogs = getTodayBiometricLogs(role);
  const needle = String(identifierOrId).toLowerCase();
  return (
    todayLogs.find(
      (log) =>
        String(log.personId || '').toLowerCase() === needle ||
        String(log.identifier || '').toLowerCase() === needle ||
        String(log.name || '').toLowerCase() === needle
    ) || null
  );
}

/**
 * Persist verified 20m geofence biometric attendance for Student or Teacher
 */
export function recordBiometricAttendance({
  role = 'student', // 'student' | 'teacher'
  personId,
  name,
  identifier, // Hall Ticket for student, Faculty ID for teacher
  departmentOrGroup,
  phone,
  distanceMeters,
  coords,
  faceConfidence = 99.2,
  capturedImage = null
}) {
  const now = new Date();
  const dateKey = getTodayDateKey();
  const displayDate = now.toLocaleDateString('en-GB');
  const checkInTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  const record = {
    id: `BIO-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    role,
    personId: personId || identifier || name,
    name,
    identifier: identifier || personId || 'N/A',
    departmentOrGroup: departmentOrGroup || (role === 'teacher' ? 'Faculty' : 'Intermediate'),
    phone: phone || '8143217785',
    dateKey,
    date: displayDate,
    checkInTime,
    distanceMeters: Number(distanceMeters),
    allowedRadiusMeters: COLLEGE_LOCATION.allowedRadiusMeters,
    coords: coords || null,
    faceConfidence,
    capturedImage,
    geofenceVerified: Number(distanceMeters) <= COLLEGE_LOCATION.allowedRadiusMeters,
    biometricVerified: true,
    status: 'PRESENT'
  };

  // 1. Save to biometric logs list
  const existingLogs = getBiometricAttendanceLogs();
  const updatedLogs = [record, ...existingLogs].slice(0, 500);
  try {
    localStorage.setItem(STORAGE_KEYS.BIOMETRIC_LOGS, JSON.stringify(updatedLogs));
  } catch (e) {
    // Fallback without image if quota exceeded
    const lightRecord = { ...record, capturedImage: null };
    localStorage.setItem(
      STORAGE_KEYS.BIOMETRIC_LOGS,
      JSON.stringify([lightRecord, ...existingLogs].slice(0, 200))
    );
  }

  // 2. Sync to enrolled students or teachers list
  if (role === 'student') {
    try {
      const savedStudents = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      const studentsList = savedStudents ? JSON.parse(savedStudents) : initialStudents;
      let changed = false;
      const updatedStudents = studentsList.map((s) => {
        if (
          (personId && s.id === personId) ||
          (identifier && String(s.hallTicket) === String(identifier)) ||
          (name && s.name?.toLowerCase() === name.toLowerCase())
        ) {
          changed = true;
          return {
            ...s,
            attendanceLog: {
              ...(s.attendanceLog || {}),
              todayStatus: 'Present',
              checkInTime,
              gpsDistanceMeters: Number(distanceMeters),
              geofenceVerified: true,
              biometricVerified: true,
              adminApproved: true,
              lastBiometricDate: dateKey
            }
          };
        }
        return s;
      });
      if (changed) {
        localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(updatedStudents));
        window.dispatchEvent(new Event('sunrise_students_updated'));
      }
    } catch (e) {
      console.error('Error syncing student biometric attendance:', e);
    }
  } else if (role === 'teacher') {
    try {
      const savedTeachers = localStorage.getItem(STORAGE_KEYS.TEACHERS);
      const teachersList = savedTeachers ? JSON.parse(savedTeachers) : initialTeachers;
      let changed = false;
      const updatedTeachers = teachersList.map((t) => {
        if (
          (personId && t.id === personId) ||
          (identifier && String(t.id) === String(identifier)) ||
          (name && t.name?.toLowerCase() === name.toLowerCase())
        ) {
          changed = true;
          return {
            ...t,
            attendanceLog: {
              ...(t.attendanceLog || {}),
              todayStatus: 'Present',
              checkInTime,
              gpsDistanceMeters: Number(distanceMeters),
              geofenceVerified: true,
              biometricVerified: true,
              lastBiometricDate: dateKey
            }
          };
        }
        return t;
      });
      if (changed) {
        localStorage.setItem(STORAGE_KEYS.TEACHERS, JSON.stringify(updatedTeachers));
        window.dispatchEvent(new Event('sunrise_teachers_updated'));
      }
    } catch (e) {
      console.error('Error syncing teacher biometric attendance:', e);
    }
  }

  window.dispatchEvent(new Event('sunrise_biometric_updated'));
  return record;
}
