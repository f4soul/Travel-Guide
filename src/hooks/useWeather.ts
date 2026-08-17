import { useState, useEffect } from 'react';
import { useDataStore } from '../store/useDataStore';
import { loadTripConfig } from '../lib/tripConfig';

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

export function useWeather() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [locationName, setLocationName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { notes } = useDataStore();

  useEffect(() => {
    const fetchWeatherAndLocation = async (lat: number, lng: number) => {
      try {
        setLoading(true);
        // Fetch weather
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto`);
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();
        setWeather(data);
        setError(null);

        // Fetch location name (reverse geocoding)
        try {
          const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1`, {
            headers: { 'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7' }
          });
          if (geoRes.ok) {
            const geoData = await geoRes.json();
            const city = geoData.address?.city || geoData.address?.town || geoData.address?.village || geoData.address?.state || geoData.name;
            setLocationName(city || 'Текущее местоположение');
          }
        } catch (geoErr) {
          console.warn('Failed to fetch location name:', geoErr);
          setLocationName('Текущее местоположение');
        }
      } catch (err) {
        console.warn("Failed to fetch weather:", err);
        setError("Не удалось загрузить данные о погоде. Проверьте подключение к сети.");
      } finally {
        setLoading(false);
      }
    };

    const loadData = async () => {
      // Use last note with location, or trip config, or current position
      const notesWithLocation = notes.filter(n => n.location);
      if (notesWithLocation.length > 0) {
        const loc = notesWithLocation[notesWithLocation.length - 1].location!;
        fetchWeatherAndLocation(loc.lat, loc.lng);
      } else {
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => fetchWeatherAndLocation(pos.coords.latitude, pos.coords.longitude),
            async () => {
              const config = await loadTripConfig();
              if (config.defaultLocation) {
                 fetchWeatherAndLocation(config.defaultLocation.lat, config.defaultLocation.lng);
              } else {
                 fetchWeatherAndLocation(51.505, -0.09); // London fallback
              }
            }
          );
        } else {
          const config = await loadTripConfig();
          if (config.defaultLocation) {
             fetchWeatherAndLocation(config.defaultLocation.lat, config.defaultLocation.lng);
          } else {
             fetchWeatherAndLocation(51.505, -0.09); // London fallback
          }
        }
      }
    };
    loadData();
  }, [notes.length]);

  return { weather, locationName, loading, error };
}
