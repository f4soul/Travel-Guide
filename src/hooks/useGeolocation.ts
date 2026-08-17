import { useState } from 'react';
import { loadTripConfig } from '../lib/tripConfig';
import { reverseGeocode } from '../lib/geocode';

export type GeolocationResult = {
  lat: number;
  lng: number;
  name?: string;
};

async function getIpLocation(): Promise<{ lat: number; lng: number; name?: string } | null> {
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

export function useGeolocation() {
  const [isLocating, setIsLocating] = useState(false);

  const locate = async (fetchName: boolean = false): Promise<GeolocationResult> => {
    setIsLocating(true);
    
    return new Promise<GeolocationResult>((resolve) => {
      const getFallback = async () => {
        // Try approximate IP location first
        const ipLoc = await getIpLocation();
        if (ipLoc) {
          if (fetchName && !ipLoc.name) {
            const name = await reverseGeocode(ipLoc.lat, ipLoc.lng);
            resolve({ ...ipLoc, name: name || 'Моя геопозиция' });
          } else {
            resolve(ipLoc);
          }
          return;
        }

        const config = await loadTripConfig();
        const fallback = config.defaultLocation || { lat: 55.7558, lng: 37.6173 };
        if (fetchName) {
          const name = await reverseGeocode(fallback.lat, fallback.lng);
          resolve({ ...fallback, name: name || 'Моя геопозиция' });
        } else {
          resolve(fallback);
        }
      };

      if (!navigator.geolocation) {
        getFallback().finally(() => setIsLocating(false));
        return;
      }

      // First attempt: High accuracy
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (fetchName) {
            const name = await reverseGeocode(coords.lat, coords.lng);
            resolve({ ...coords, name: name || 'Моя геопозиция' });
          } else {
            resolve(coords);
          }
          setIsLocating(false);
        },
        (err) => {
          console.warn('Geolocation high accuracy notice:', err.message);
          // If timed out or position unavailable, attempt lower accuracy
          if (err.code !== 1) {
            navigator.geolocation.getCurrentPosition(
              async (pos) => {
                const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                if (fetchName) {
                  const name = await reverseGeocode(coords.lat, coords.lng);
                  resolve({ ...coords, name: name || 'Моя геопозиция' });
                } else {
                  resolve(coords);
                }
                setIsLocating(false);
              },
              () => {
                getFallback().finally(() => setIsLocating(false));
              },
              { enableHighAccuracy: false, timeout: 5000, maximumAge: 120000 }
            );
          } else {
            getFallback().finally(() => setIsLocating(false));
          }
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
      );
    });
  };

  return { locate, isLocating };
}
