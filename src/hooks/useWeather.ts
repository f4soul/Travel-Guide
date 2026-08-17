import { useState, useEffect } from 'react';
import { useDataStore } from '../store/useDataStore';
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

async function getFastLocation(): Promise<{ lat: number; lng: number; name?: string; source: 'gps' | 'ip' }> {
  // 1. Try IP geolocation silently (without triggering permission prompts on mount)
  try {
    const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return { 
          lat: data.latitude, 
          lng: data.longitude, 
          name: data.city || data.region || data.country_name,
          source: 'ip'
        };
      }
    }
  } catch {
    // ignore
  }

  // 2. Try config default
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
  const { notes } = useDataStore();

  useEffect(() => {
    let isCancelled = false;

    const fetchWeatherAndLocation = async (lat: number, lng: number, initialName?: string) => {
      try {
        if (initialName && !isCancelled) {
          setLocationName(initialName);
        }

        // Fetch weather from Open-Meteo
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto`,
          { signal: AbortSignal.timeout(6000) }
        );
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
      // If there are notes with locations, use the latest note's location
      const notesWithLocation = notes.filter(n => n.location);
      if (notesWithLocation.length > 0) {
        const loc = notesWithLocation[notesWithLocation.length - 1].location!;
        setLocationSource('gps'); // Assuming if it's from notes, it's considered explicit (or we just don't show the warning)
        fetchWeatherAndLocation(loc.lat, loc.lng, loc.name);
      } else {
        const location = await getFastLocation();
        if (!isCancelled) {
          setLocationSource(location.source);
          fetchWeatherAndLocation(location.lat, location.lng, location.name);
        }
      }
    };

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [notes.length]);

  return { weather, locationName, locationSource, loading, error };
}
