import type { UserCoordinates } from '../types/transit';

// Bounding box covering Greater Bengaluru Metropolitan area
const BLR_MIN_LAT = 12.73;
const BLR_MAX_LAT = 13.25;
const BLR_MIN_LNG = 77.38;
const BLR_MAX_LNG = 77.82;

export function isInsideBangaloreArea(lat: number, lng: number): boolean {
  return (
    lat >= BLR_MIN_LAT &&
    lat <= BLR_MAX_LAT &&
    lng >= BLR_MIN_LNG &&
    lng <= BLR_MAX_LNG
  );
}

/**
 * Computes great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceLabel(meters: number): string {
  if (meters < 1000) {
    return `${meters} m away`;
  }
  return `${(meters / 1000).toFixed(1)} km away`;
}

export type LocationRequestResult =
  | { ok: true; coordinates: UserCoordinates }
  | {
      ok: false;
      reason: 'PERMISSION_DENIED' | 'UNAVAILABLE' | 'TIMEOUT' | 'UNSUPPORTED';
      message: string;
    };

/**
 * Requests a single on-demand GPS reading ONLY when invoked by user action.
 * Never runs background tracking or automatic startup polling.
 */
export function requestCurrentDeviceLocation(): Promise<LocationRequestResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        ok: false,
        reason: 'UNSUPPORTED',
        message:
          'Location services are not supported in this browser. Please select your boarding stop manually.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        resolve({
          ok: true,
          coordinates: {
            lat: latitude,
            lng: longitude,
            accuracyMeters: Math.round(accuracy),
            timestamp: position.timestamp,
            isWithinBangaloreMetroArea: isInsideBangaloreArea(latitude, longitude),
          },
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          resolve({
            ok: false,
            reason: 'PERMISSION_DENIED',
            message:
              'Location permission was denied. You can enable location access in browser settings or select a boarding stop manually below.',
          });
        } else if (error.code === error.TIMEOUT) {
          resolve({
            ok: false,
            reason: 'TIMEOUT',
            message:
              'Location request timed out. Please try again or pick your boarding stop manually.',
          });
        } else {
          resolve({
            ok: false,
            reason: 'UNAVAILABLE',
            message:
              'Unable to determine your GPS position right now. Please select a boarding stop manually.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
