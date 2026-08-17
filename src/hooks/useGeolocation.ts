import { useState } from 'react';
import { loadTripConfig } from '../lib/tripConfig';
import { reverseGeocode } from '../lib/geocode';

export type GeolocationResult = {
  lat: number;
  lng: number;
  name?: string;
};

export function useGeolocation() {
  const [isLocating, setIsLocating] = useState(false);

  const locate = async (fetchName: boolean = false): Promise<GeolocationResult> => {
    setIsLocating(true);
    
    return new Promise<GeolocationResult>((resolve) => {
      const getFallback = async () => {
        const config = await loadTripConfig();
        const fallback = config.defaultLocation || { lat: 48.8566, lng: 2.3522 };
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
          console.warn('Geolocation notice:', err.message);
          getFallback().finally(() => setIsLocating(false));
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  };

  return { locate, isLocating };
}
