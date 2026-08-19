import { useState, useEffect } from 'react';
import { useDataStore } from '../store/useDataStore';
import { useAppStore } from '../store/useAppStore';
import { loadTripConfig } from '../lib/tripConfig';
import { reverseGeocode } from '../lib/geocode';

export interface WeatherData {
  current_weather: {
    temperature: number;
    weathercode: number;
    windspeed: number;
    is_day: number;
    time: string;
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    weathercode: number[];
  };
}

/**
 * Attempt GPS geolocation first (if permission is already granted or prompt),
 * then fall back to IP-based location.
 * 
 * Unlike the old getFastLocation() which only used IP,
 * this tries GPS when permission allows it — without triggering
 * an intrusive permission prompt (only uses granted state).
 */
async function getBestLocation(): Promise<{ lat: number; lng: number; name?: string; source: 'gps' | 'ip' }> {
  // 1. Try GPS if permission is already granted (no prompt shown)
  try {
    if (navigator.geolocation) {
      // Check permission state first
      let permState: PermissionState | undefined;
      try {
        if (navigator.permissions && navigator.permissions.query) {
          const result = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          permState = result.state;
        }
      } catch {
        // Permissions API not available
      }

      // Only try GPS if permission is already granted (won't trigger prompt)
      if (permState === 'granted') {
        const gpsPos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 4000,
            maximumAge: 300000, // 5 min cache
          });
        });
        return {
          lat: gpsPos.coords.latitude,
          lng: gpsPos.coords.longitude,
          source: 'gps',
        };
      }
    }
  } catch {
    // GPS failed or not available, fall through to IP
  }

  // 2. Try IP geolocation
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return {
          lat: data.latitude,
          lng: data.longitude,
          name: data.city || data.region || data.country_name,
          source: 'ip',
        };
      }
    }
  } catch {
    // ignore
  }

  // 3. Try config default
  const config = await loadTripConfig();
  if (config.defaultLocation) {
    return { ...config.defaultLocation, source: 'ip' };
  }

  return { lat: 55.7558, lng: 37.6173, name: 'Москва', source: 'ip' };
}

export function useWeather() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [locationName, setLocationName] = useState<string | null>(null);
  const [locationSource, setLocationSource] = useState<'gps' | 'ip' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const globalLocation = useAppStore(state => state.globalLocation);
  const setGlobalLocation = useAppStore(state => state.setGlobalLocation);

  const lastLocationStr = useDataStore(state => {
    const notesWithLoc = state.notes.filter(n => n.location);
    if (notesWithLoc.length > 0) {
      const loc = notesWithLoc[notesWithLoc.length - 1].location!;
      return `${loc.lat},${loc.lng},${loc.name || ''}`;
    }
    return null;
  });

  useEffect(() => {
    let isCancelled = false;

    const fetchWeatherAndLocation = async (lat: number, lng: number, initialName?: string) => {
      try {
        if (initialName && !isCancelled) {
          setLocationName(initialName);
        }

        // Fetch weather from Open-Meteo
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto`,
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();

        if (!isCancelled) {
          setWeather(data);
          setError(null);
          setLoading(false);
        }

        // Reverse geocoding in background if name not yet set
        if (!initialName && !isCancelled) {
          reverseGeocode(lat, lng).then((name) => {
            if (!isCancelled && name) {
              setLocationName(name);
            }
          });
        }
      } catch (err) {
        console.warn("Failed to fetch weather:", err);
        if (!isCancelled) {
          setError("Не удалось загрузить данные о погоде.");
          setLoading(false);
        }
      }
    };

    const loadData = async () => {
      if (globalLocation) {
        setLocationSource(globalLocation.source as any || 'gps');
        fetchWeatherAndLocation(globalLocation.lat, globalLocation.lng, globalLocation.name);
      } else if (lastLocationStr) {
        // Fallback to last note location
        const [latStr, lngStr, name] = lastLocationStr.split(',');
        setLocationSource('gps');
        fetchWeatherAndLocation(parseFloat(latStr), parseFloat(lngStr), name || undefined);
      } else {
        // Use GPS if permission granted, otherwise IP
        const location = await getBestLocation();
        if (!isCancelled) {
          setLocationSource(location.source);
          fetchWeatherAndLocation(location.lat, location.lng, location.name);
          setGlobalLocation(location);
        }
      }
    };

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [globalLocation, lastLocationStr, setGlobalLocation]);

  return { weather, locationName, locationSource, loading, error };
}
