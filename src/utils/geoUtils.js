import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

// Sunrise Junior College, Srikakulam GPS Coordinates
export const COLLEGE_LOCATION = {
  lat: 18.306922,
  lng: 83.893685,
  name: "Sunrise Junior College, Day & Night Junction, Srikakulam",
  allowedRadiusMeters: 20 // Strict 20 meters geofence radius for Student & Teacher biometric attendance
};

// Calculate distance between two coordinates in meters using Haversine formula
export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const toRad = (angle) => (angle * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance);
}

// Open Google Maps navigation directions to Sunrise Junior College
export function getCollegeDirectionsUrl() {
  return `https://www.google.com/maps/dir/?api=1&destination=${COLLEGE_LOCATION.lat},${COLLEGE_LOCATION.lng}`;
}

// Cross-platform high-accuracy GPS fetch (uses Capacitor native Geolocation on Android APK, Web API on browser)
export async function getCurrentGpsPosition() {
  if (Capacitor.isNativePlatform()) {
    const permStatus = await Geolocation.checkPermissions();
    if (permStatus.location !== 'granted' && permStatus.coarseLocation !== 'granted') {
      const requested = await Geolocation.requestPermissions();
      if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
        throw new Error('Location permission denied. Please enable GPS permission in app settings.');
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 3000
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy || 0)
    };
  }

  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0)
        });
      },
      (err) => {
        reject(new Error(err.message || 'Unable to fetch GPS location. Please enable Location/GPS.'));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
    );
  });
}

// Cross-platform live GPS watcher returning a cleanup function
export async function watchGpsPosition(onPosition, onError) {
  if (Capacitor.isNativePlatform()) {
    try {
      const permStatus = await Geolocation.checkPermissions();
      if (permStatus.location !== 'granted' && permStatus.coarseLocation !== 'granted') {
        const requested = await Geolocation.requestPermissions();
        if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
          if (onError) onError(new Error('Location permission denied. Please enable GPS permission.'));
          return () => {};
        }
      }

      const watchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 },
        (pos, err) => {
          if (err) {
            if (onError) onError(new Error(err.message || 'GPS signal error'));
            return;
          }
          if (pos && pos.coords) {
            onPosition({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: Math.round(pos.coords.accuracy || 0)
            });
          }
        }
      );

      return () => {
        Geolocation.clearWatch({ id: watchId }).catch(() => {});
      };
    } catch (err) {
      if (onError) onError(err);
      return () => {};
    }
  }

  if (!('geolocation' in navigator)) {
    if (onError) onError(new Error('Geolocation is not supported on this device.'));
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 0)
      });
    },
    (err) => {
      if (onError) onError(new Error(err.message || 'Unable to detect GPS location.'));
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

// Generate direct WhatsApp link safely
export function createWhatsAppLink(phoneNumber, message) {
  const safePhone = String(phoneNumber || '8143217785');
  const cleanPhone = safePhone.replace(/[^0-9]/g, '') || '8143217785';
  const internationalPhone = cleanPhone.startsWith('91') && cleanPhone.length > 10 ? cleanPhone : `91${cleanPhone}`;
  const encodedMsg = encodeURIComponent(message || '');
  return `https://wa.me/${internationalPhone}?text=${encodedMsg}`;
}
