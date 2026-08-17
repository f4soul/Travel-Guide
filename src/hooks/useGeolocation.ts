import { useState } from 'react';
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

export function useGeolocation() {
  const [isLocating, setIsLocating] = useState(false);

  const locate = (fetchName: boolean = false, silentFallback: boolean = false): Promise<GeolocationResult> => {
    return new Promise<GeolocationResult>((resolve, reject) => {
      if (!navigator.geolocation) {
        if (silentFallback) {
          getFallbackLocation(fetchName).then(resolve);
        } else {
          reject(new Error('Геолокация не поддерживается вашим браузером'));
        }
        return;
      }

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
              reject(new Error('Нет доступа к геолокации. Разрешите доступ в настройках PWA/устройства.'));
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
      
      // Update state AFTER initiating geolocation to not break gesture chain
      setIsLocating(true);
    });
  };

  return { locate, isLocating };
}
