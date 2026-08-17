import { useState, useCallback } from 'react';
import { loadTripConfig } from '../lib/tripConfig';
import { reverseGeocode } from '../lib/geocode';

export type GeolocationResult = {
  lat: number;
  lng: number;
  name?: string;
  source: 'gps' | 'ip';
};

export async function getIpLocation(): Promise<{ lat: number; lng: number; name?: string } | null> {
  try {
    const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        const name = data.city || data.region || data.country_name;
        return { lat: data.latitude, lng: data.longitude, name };
      }
    }
  } catch {
    try {
      const res2 = await fetch('https://freeipapi.com/api/json', { signal: AbortSignal.timeout(3000) });
      if (res2.ok) {
        const data2 = await res2.json();
        if (typeof data2.latitude === 'number' && typeof data2.longitude === 'number') {
          return { lat: data2.latitude, lng: data2.longitude, name: data2.cityName || data2.countryName };
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function getFallbackLocation(fetchName: boolean = false): Promise<GeolocationResult> {
  // Try approximate IP location first
  const ipLoc = await getIpLocation();
  if (ipLoc) {
    if (fetchName && !ipLoc.name) {
      const name = await reverseGeocode(ipLoc.lat, ipLoc.lng);
      return { ...ipLoc, name: name || 'Моя геопозиция', source: 'ip' };
    }
    return { ...ipLoc, source: 'ip' };
  }

  const config = await loadTripConfig();
  const fallback = config.defaultLocation || { lat: 55.7558, lng: 37.6173 };
  if (fetchName) {
    const name = await reverseGeocode(fallback.lat, fallback.lng);
    return { ...fallback, name: name || 'Моя геопозиция', source: 'ip' };
  }
  return { ...fallback, source: 'ip' };
}

/**
 * Check geolocation permission state using the Permissions API.
 * Returns 'granted', 'denied', 'prompt', or 'unsupported'.
 */
export async function checkGeolocationPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  if (!navigator.geolocation) return 'unsupported';
  try {
    if (navigator.permissions && navigator.permissions.query) {
      const result = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      return result.state as 'granted' | 'denied' | 'prompt';
    }
  } catch {
    // Permissions API not available for geolocation
  }
  return 'prompt';
}

/**
 * Request geolocation permission by calling getCurrentPosition.
 * This will trigger the browser permission prompt ONLY if the current
 * state is 'prompt' (never asked before). If already denied, the prompt
 * will NOT appear and the function returns 'denied'.
 * 
 * Returns the permission state after the attempt.
 */
export async function requestGeolocationPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
  if (!navigator.geolocation) return 'denied';

  return new Promise<'granted' | 'denied' | 'prompt' | 'unsupported'>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      (err) => {
        if (err.code === 1) {
          resolve('denied');
        } else {
          // Not a permission denial — could be timeout or unavailable
          // Check actual permission state
          checkGeolocationPermission().then(res => resolve(res as 'granted' | 'denied' | 'prompt' | 'unsupported'));
        }
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }
    );
  });
}

export function useGeolocation() {
  const [isLocating, setIsLocating] = useState(false);

  const locate = useCallback(
    (fetchName: boolean = false, silentFallback: boolean = false): Promise<GeolocationResult> => {
      return new Promise<GeolocationResult>((resolve, reject) => {
        if (!navigator.geolocation) {
          if (silentFallback) {
            getFallbackLocation(fetchName).then(resolve);
          } else {
            reject(new Error('Геолокация не поддерживается вашим браузером'));
          }
          return;
        }

        // Check permission state BEFORE calling getCurrentPosition
        // This lets us give better error messages for 'denied' state
        checkGeolocationPermission().then((permState) => {
          if (permState === 'denied') {
            // Permission already denied — skip the call (won't show prompt anyway)
            if (silentFallback) {
              getFallbackLocation(fetchName).then(resolve);
            } else {
              reject(new Error(
                'Доступ к геолокации запрещён. Откройте настройки устройства → Приложения → Путеводитель → Геолокация и выберите «Разрешить».'
              ));
            }
            return;
          }

          // Permission is 'granted' or 'prompt' — proceed with getCurrentPosition
          // First attempt: High accuracy
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              setIsLocating(false);
              const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
              if (fetchName) {
                const name = await reverseGeocode(coords.lat, coords.lng);
                resolve({ ...coords, name: name || 'Моя геопозиция', source: 'gps' });
              } else {
                resolve({ ...coords, source: 'gps' });
              }
            },
            (err) => {
              console.warn('Geolocation high accuracy notice:', err.message);

              if (err.code === 1) { // Permission Denied
                setIsLocating(false);
                if (silentFallback) {
                  getFallbackLocation(fetchName).then(resolve);
                } else {
                  reject(new Error(
                    'Нет доступа к геолокации. Откройте настройки устройства → Приложения → Путеводитель → Геолокация и выберите «Разрешить».'
                  ));
                }
                return;
              }

              // If timed out or position unavailable, attempt lower accuracy
              navigator.geolocation.getCurrentPosition(
                async (pos) => {
                  setIsLocating(false);
                  const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                  if (fetchName) {
                    const name = await reverseGeocode(coords.lat, coords.lng);
                    resolve({ ...coords, name: name || 'Моя геопозиция', source: 'gps' });
                  } else {
                    resolve({ ...coords, source: 'gps' });
                  }
                },
                () => {
                  setIsLocating(false);
                  if (silentFallback) {
                    getFallbackLocation(fetchName).then(resolve);
                  } else {
                    reject(new Error('Не удалось определить местоположение. Попробуйте снова.'));
                  }
                },
                { enableHighAccuracy: false, timeout: 5000, maximumAge: 120000 }
              );
            },
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
          );
        });

        // Update state AFTER initiating geolocation to not break gesture chain
        setIsLocating(true);
      });
    },
    [] // useCallback deps — locate is stable
  );

  /**
   * Try to get GPS location, but if denied, fall back to IP.
   * Returns both the location and whether GPS was actually used.
   * This is the recommended method for features that want GPS but
   * gracefully degrade to IP.
   */
  const locateWithFallback = useCallback(
    async (fetchName: boolean = false): Promise<GeolocationResult & { gpsDenied: boolean }> => {
      try {
        const result = await locate(fetchName, true);
        return { ...result, gpsDenied: result.source === 'ip' };
      } catch {
        const fallback = await getFallbackLocation(fetchName);
        return { ...fallback, gpsDenied: true };
      }
    },
    [locate]
  );

  return { locate, locateWithFallback, isLocating };
}
