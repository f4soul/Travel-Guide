// @ts-nocheck

import { useState, useEffect } from 'react';
import { Loader2, CloudRain, Sun, Cloud, CloudLightning, Snowflake, MapPin, Settings } from 'lucide-react';
import { useWeather } from '../../hooks/useWeather';
import { checkGeolocationPermission } from '../../hooks/useGeolocation';


// WeatherData moved to hook














export const getWeatherIcon = (code: number, className = "w-6 h-6") => {
  // WMO Weather interpretation codes
  if (code === 0) return <Sun className={`${className} text-yellow-500`} />;
  if (code >= 1 && code <= 3) return <Cloud className={`${className} text-gray-400`} />;
  if (code >= 51 && code <= 67) return <CloudRain className={`${className} text-blue-400`} />;
  if (code >= 71 && code <= 77) return <Snowflake className={`${className} text-blue-200`} />;
  if (code >= 80 && code <= 82) return <CloudRain className={`${className} text-blue-500`} />;
  if (code >= 95) return <CloudLightning className={`${className} text-purple-500`} />;
  return <Cloud className={`${className} text-gray-400`} />;
};

export const getWeatherText = (code: number) => {
  if (code === 0) return "Ясно";
  if (code === 1) return "Преимущественно ясно";
  if (code === 2) return "Переменная облачность";
  if (code === 3) return "Пасмурно";
  if (code >= 45 && code <= 48) return "Туман";
  if (code >= 51 && code <= 55) return "Морось";
  if (code >= 61 && code <= 65) return "Дождь";
  if (code >= 71 && code <= 77) return "Снег";
  if (code >= 80 && code <= 82) return "Ливень";
  if (code >= 95) return "Гроза";
  return "Неизвестно";
};

export const WeatherPanel = () => {
  const { weather, locationName, locationSource, loading, error } = useWeather();
  const [showIpWarning, setShowIpWarning] = useState(false);

  const [geoPermState, setGeoPermState] = useState<'granted' | 'denied' | 'prompt' | 'unsupported'>('prompt');

  useEffect(() => {
    if (locationSource === 'ip' && window.matchMedia('(display-mode: standalone)').matches) {
      if (!sessionStorage.getItem('ip_warning_shown_weather')) {
        // Also check if permission is denied vs just not asked
        checkGeolocationPermission().then((state) => {
          setGeoPermState(state);
          setShowIpWarning(true);
          sessionStorage.setItem('ip_warning_shown_weather', 'true');
        });
      }
    }
  }, [locationSource]);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-color)] p-4 sm:p-6 pb-[calc(16px+env(safe-area-inset-bottom,0px))] sm:pb-[calc(24px+env(safe-area-inset-bottom,0px))] overflow-y-auto panel-content-scroll">
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center text-[var(--text-muted)] gap-2">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-color)]" />
          <span className="text-sm">Загрузка прогноза...</span>
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center text-red-500 text-sm text-center px-4">
          {error}
        </div>
      ) : weather ? (
        <div className="flex flex-col gap-6 max-w-md mx-auto w-full">
          {/* Current Weather Card */}
          <div className="bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-6 flex flex-col items-center text-center relative overflow-hidden">
            {locationName && (
              <div className="absolute top-4 left-0 right-0 flex justify-center">
                <div className="bg-[var(--highlight-bg)] text-[var(--text-color)] text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider">
                  {locationName}
                </div>
              </div>
            )}
            
            <div className={`mb-4 ${locationName ? 'mt-6' : ''}`}>
              {getWeatherIcon(weather.current_weather.weathercode, "w-16 h-16")}
            </div>
            <div className="text-4xl font-bold text-[var(--text-color)] tracking-tight">
              {Math.round(weather.current_weather.temperature)}°C
            </div>
            <div className="text-lg font-medium text-[var(--text-muted)] mt-1">
              {getWeatherText(weather.current_weather.weathercode)}
            </div>
            <div className="text-sm text-[var(--text-muted)] mt-4 flex items-center justify-center gap-4">
              <span>Ветер: {weather.current_weather.windspeed} км/ч</span>
            </div>
          </div>
          
          {showIpWarning && (
            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3 text-xs text-yellow-600 dark:text-yellow-400 leading-relaxed">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium mb-1">Приблизительное местоположение</p>
                  {geoPermState === 'denied' ? (
                    <p>Доступ к GPS запрещён. Для точной погоды: <strong>Настройки → Приложения → Путеводитель</strong> → включите геолокацию, затем перезагрузите.</p>
                  ) : geoPermState === 'prompt' ? (
                    <p>Погода по IP. Для GPS-точности откройте карту и нажмите кнопку геолокации, чтобы разрешить доступ.</p>
                  ) : (
                    <p>Погода по IP-местоположению. Для более точного результата разрешите доступ к геолокации.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Forecast List */}
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-color)] uppercase tracking-wider mb-2 ml-1">
              Прогноз на неделю
            </h3>
            {weather.daily.time.slice(1, 6).map((time, idx) => {
              const code = weather.daily.weathercode[idx + 1];
              const max = weather.daily.temperature_2m_max[idx + 1];
              const min = weather.daily.temperature_2m_min[idx + 1];
              
              const date = new Date(time);
              const dayName = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
              const dateStr = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date);

              return (
                <div key={time} className="flex items-center justify-between bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl p-4">
                  <div className="flex flex-col w-16">
                    <span className="text-sm font-medium text-[var(--text-color)] capitalize">{dayName}</span>
                    <span className="text-xs text-[var(--text-muted)]">{dateStr}</span>
                  </div>
                  
                  <div className="flex items-center justify-center flex-1">
                    {getWeatherIcon(code, "w-6 h-6")}
                  </div>

                  <div className="flex items-center justify-end gap-3 w-20">
                    <span className="text-sm font-semibold text-[var(--text-color)]">{Math.round(max)}°</span>
                    <span className="text-sm text-[var(--text-muted)]">{Math.round(min)}°</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};
